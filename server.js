const bodyParser = require('body-parser')
const config = require('./config')
const express = require('express')
const { rateLimit } = require('express-rate-limit')
const { createHmac, timingSafeEqual } = require('crypto')
const objectPath = require('object-path')

const asyncRoute = handler => (req, res, next) => {
  Promise.resolve().then(() => handler(req, res, next)).catch(next)
}

class StaticmanAPI {
  constructor () {
    this.controllers = {
      connect: require('./controllers/connect'),
      encrypt: require('./controllers/encrypt'),
      auth: require('./controllers/auth'),
      handlePR: require('./controllers/handlePR'),
      home: require('./controllers/home'),
      process: require('./controllers/process')
    }

    this.server = express()
    const trustProxy = config.get('trustProxy')
    if (trustProxy) this.server.set('trust proxy', trustProxy.split(',').map(value => value.trim()))
    this.initialiseWebhookHandler()
    this.server.use(bodyParser.json())
    this.server.use(bodyParser.urlencoded({
      extended: true
      // type: '*'
    }))

    this.initialiseCORS()
    this.initialiseBruteforceProtection()
    this.initialiseRoutes()
    this.server.use((err, req, res, next) => {
      if (res.headersSent) return next(err)
      const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500
      res.status(status).send({ success: false, errorCode: status === 500 ? 'REQUEST_FAILED' : 'INVALID_REQUEST' })
    })
  }

  initialiseBruteforceProtection () {
    this.bruteforce = {
      prevent: rateLimit({
        windowMs: 60 * 1000,
        limit: 10,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { success: false, errorCode: 'RATE_LIMITED' }
      })
    }
  }

  initialiseCORS () {
    const origins = config.get('allowedOrigins').split(',').map(value => value.trim())
    this.server.use((req, res, next) => {
      const origin = req.get('Origin')
      if (origins.includes('*')) {
        res.header('Access-Control-Allow-Origin', '*')
      } else {
        res.vary('Origin')
        if (origin && !origins.includes(origin)) {
          return res.status(403).send({ success: false, errorCode: 'ORIGIN_NOT_ALLOWED' })
        }
        if (origin) res.header('Access-Control-Allow-Origin', origin)
      }
      res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept')
      res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      if (req.method === 'OPTIONS' && req.get('Access-Control-Request-Method')) return res.sendStatus(204)
      next()
    })
  }

  initialiseRoutes () {
    // Route: connect
    this.server.get(
      '/v:version/connect/:username/:repository',
      this.bruteforce.prevent,
      this.requireApiVersion([1, 2]),
      asyncRoute(this.controllers.connect)
    )

    // Route: process
    this.server.post(
      '/v:version/entry/:username/:repository/:branch',
      this.bruteforce.prevent,
      this.requireApiVersion([1, 2]),
      this.requireParams(['fields']),
      asyncRoute(this.controllers.process)
    )

    this.server.post(
      '/v:version/entry/:username/:repository/:branch/:property',
      this.bruteforce.prevent,
      this.requireApiVersion([2]),
      this.requireParams(['fields']),
      asyncRoute(this.controllers.process)
    )

    this.server.post(
      '/v:version/entry/:service/:username/:repository/:branch/:property',
      this.bruteforce.prevent,
      this.requireApiVersion([3]),
      this.requireService(['github', 'gitlab']),
      this.requireParams(['fields']),
      asyncRoute(this.controllers.process)
    )

    // Route: encrypt
    this.server.get(
      '/v:version/encrypt/:text',
      this.bruteforce.prevent,
      this.requireApiVersion([2, 3]),
      asyncRoute(this.controllers.encrypt)
    )

    // Route: oauth
    this.server.get(
      '/v:version/auth/:service/:username/:repository/:branch/:property',
      this.bruteforce.prevent,
      this.requireApiVersion([2, 3]),
      this.requireService(['github', 'gitlab']),
      asyncRoute(this.controllers.auth)
    )

    // Route: root
    this.server.get(
      '/',
      asyncRoute(this.controllers.home)
    )
  }

  initialiseWebhookHandler () {
    this.server.post('/v1/webhook', express.raw({ type: 'application/json', limit: '100kb' }), async (req, res) => {
      const secret = config.get('githubWebhookSecret')
      if (!secret) return res.status(503).send({ success: false })
      const signature = req.get('x-hub-signature-256') || ''
      if (!Buffer.isBuffer(req.body) || !/^sha256=[a-f0-9]{64}$/.test(signature)) return res.status(401).send({ success: false })
      const expected = 'sha256=' + createHmac('sha256', secret).update(req.body).digest('hex')
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return res.status(401).send({ success: false })
      if (req.get('x-github-event') !== 'pull_request') return res.sendStatus(204)
      let data
      try {
        data = JSON.parse(req.body.toString('utf8'))
      } catch (err) {
        return res.status(400).send({ success: false })
      }
      if (!data || !data.repository || !data.repository.owner || !data.repository.owner.login || !data.repository.name) return res.status(400).send({ success: false })
      try {
        await this.controllers.handlePR(data.repository.name, data)
        return res.sendStatus(204)
      } catch (err) {
        return res.status(500).send({ success: false })
      }
    })
  }

  requireApiVersion (versions) {
    return (req, res, next) => {
      const versionMatch = versions.some(version => {
        return version.toString() === req.params.version
      })

      if (!versionMatch) {
        return res.status(400).send({
          success: false,
          errorCode: 'INVALID_VERSION'
        })
      }

      return next()
    }
  }

  requireService (services) {
    return (req, res, next) => {
      const serviceMatch = services.some(service => service === req.params.service)

      if (!serviceMatch) {
        return res.status(400).send({
          success: false,
          errorCode: 'INVALID_SERVICE'
        })
      }

      return next()
    }
  }

  requireParams (params) {
    return function (req, res, next) {
      const missingParams = []

      params.forEach(param => {
        if (
          objectPath.get(req.query, param) === undefined &&
          objectPath.get(req.body, param) === undefined
        ) {
          missingParams.push(param)
        }
      })

      if (missingParams.length) {
        return res.status(500).send({
          success: false,
          errorCode: 'MISSING_PARAMS',
          data: missingParams
        })
      }

      return next()
    }
  }

  start (callback) {
    this.instance = this.server.listen(config.get('port'), () => {
      if (typeof callback === 'function') {
        callback(config.get('port'))
      }
    })
  }

  close () {
    this.instance.close()
  }
}

module.exports = StaticmanAPI
