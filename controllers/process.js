'use strict'

const errorHandler = require('../lib/ErrorHandler')
const verifyRecaptcha = require('../lib/Recaptcha')
const Staticman = require('../lib/Staticman')
const { safeSiteUrl } = require('../lib/SafeSiteUrl')

// The server-wide origin policy is applied first. A site allowlist further
// restricts browser-origin submissions; origin-less native clients stay compatible.
function isSiteOriginAllowed (allowlist, origin) {
  if (!origin || !allowlist.length) return true
  let url
  try {
    url = new URL(origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) return false
  } catch (err) {
    return false
  }
  return allowlist.some(item => {
    if (typeof item !== 'string') return false
    const value = item.trim().toLowerCase()
    return value === url.origin.toLowerCase() || value === url.host.toLowerCase() || value === url.hostname.toLowerCase()
  })
}

function checkRecaptcha (staticman, req, loadedSiteConfig) {
  return new Promise((resolve, reject) => {
    Promise.resolve(loadedSiteConfig || staticman.getSiteConfig()).then(siteConfig => {
      if (!isSiteOriginAllowed(siteConfig.get('allowedOrigins'), req.headers && req.headers.origin)) {
        return reject(errorHandler('ORIGIN_NOT_ALLOWED'))
      }

      if (!siteConfig.get('reCaptcha.enabled')) {
        return resolve(false)
      }

      const reCaptchaOptions = req.body.options && req.body.options.reCaptcha

      if (!reCaptchaOptions || !reCaptchaOptions.siteKey || !reCaptchaOptions.secret) {
        return reject(errorHandler('RECAPTCHA_MISSING_CREDENTIALS'))
      }

      let decryptedSecret

      try {
        decryptedSecret = staticman.decrypt(reCaptchaOptions.secret)
      } catch (err) {
        return reject(errorHandler('RECAPTCHA_CONFIG_MISMATCH'))
      }

      if (
        reCaptchaOptions.siteKey !== siteConfig.get('reCaptcha.siteKey') ||
        decryptedSecret !== siteConfig.get('reCaptcha.secret')
      ) {
        return reject(errorHandler('RECAPTCHA_CONFIG_MISMATCH'))
      }

      const token = [req.body, req.query, req.params]
        .map(source => source && source['g-recaptcha-response'])
        .find(value => value !== undefined)
      return verifyRecaptcha(decryptedSecret, token)
        .then(resolve, reject)
    }).catch(err => reject(err))
  })
}

function createConfigObject (apiVersion, property) {
  const remoteConfig = {}

  if (apiVersion === '1') {
    remoteConfig.file = '_config.yml'
    remoteConfig.path = 'staticman'
  } else {
    remoteConfig.file = 'staticman.yml'
    remoteConfig.path = property || ''
  }

  return remoteConfig
}

function process (staticman, req, res, allowedOrigins = []) {
  const fields = req.query.fields || req.body.fields
  const options = req.query.options || req.body.options || {}

  return staticman.processEntry(fields, options).then(data => {
    sendResponse(res, {
      redirect: data.redirect,
      fields: data.fields
    }, allowedOrigins)
  })
}

// Classify only deterministic entry-request error codes. In particular, never
// forward raw provider status codes or mistake operator/upstream failures for
// a malformed submission. Preserve the historic IS_SPAM status and JSON code.
const clientErrorStatuses = new Map([
  ['MISSING_REQUIRED_FIELDS', 400],
  ['INVALID_FIELDS', 400],
  ['INVALID_ENTRY_PATH', 400],
  ['MISSING_CONFIG_BLOCK', 400],
  ['BRANCH_MISMATCH', 400],
  ['AUTH_TOKEN_MISSING', 401],
  ['AUTH_TOKEN_INVALID', 401],
  ['GITHUB_AUTH_TOKEN_MISSING', 401],
  ['GITHUB_AUTH_TOKEN_INVALID', 401],
  ['RECAPTCHA_MISSING_CREDENTIALS', 400],
  ['RECAPTCHA_FAILED_DECRYPT', 400],
  ['RECAPTCHA_CONFIG_MISMATCH', 400],
  ['missing-input-response', 400],
  ['invalid-input-response', 400],
  ['RECAPTCHA_VERIFICATION_FAILED', 403],
  ['ORIGIN_NOT_ALLOWED', 403]
])

function sendResponse (res, data, allowedOrigins = []) {
  const error = data && data.err
  const statusCode = error ? (clientErrorStatuses.get(error._smErrorCode) || 500) : 200

  const redirect = error
    ? (error._smErrorCode === 'ORIGIN_NOT_ALLOWED' ? null : safeSiteUrl(data.redirectError, allowedOrigins))
    : safeSiteUrl(data.redirect, allowedOrigins)

  if (redirect) return res.redirect(redirect)

  const payload = {
    success: !error
  }

  if (error && error._smErrorCode) {
    const errorCode = errorHandler.getInstance().getErrorCode(error._smErrorCode)
    const errorMessage = errorHandler.getInstance().getMessage(error._smErrorCode)

    if (errorMessage) {
      payload.message = errorMessage
    }

    if (error.data) {
      payload.data = error.data
    }

    payload.rawError = { errorCode }

    payload.errorCode = errorCode
  } else if (error) {
    payload.errorCode = 'REQUEST_FAILED'
    payload.rawError = 'Request failed'
  } else {
    payload.fields = data.fields
  }

  res.status(statusCode).send(payload)
}

module.exports = async (req, res, next) => {
  const fields = req.query.fields || req.body.fields
  const options = req.query.options || req.body.options || {}
  const isObject = value => value && typeof value === 'object' && !Array.isArray(value)
  if (!isObject(fields) || !isObject(options)) {
    return res.status(400).send({ success: false, errorCode: 'INVALID_REQUEST' })
  }
  const staticman = await new Staticman(req.params)

  staticman.setConfigPath()
  staticman.setIp(req.ip || req.connection.remoteAddress)
  staticman.setUserAgent(req.headers['user-agent'])

  let allowedOrigins = []
  try {
    const siteConfig = await staticman.getSiteConfig()
    allowedOrigins = siteConfig.get('allowedOrigins')
    await checkRecaptcha(staticman, req, siteConfig)
    return await process(staticman, req, res, allowedOrigins)
  } catch (err) {
    return sendResponse(res, {
      err,
      redirectError: options.redirectError
    }, allowedOrigins)
  }
}

module.exports.isSiteOriginAllowed = isSiteOriginAllowed
module.exports.checkRecaptcha = checkRecaptcha
module.exports.createConfigObject = createConfigObject
module.exports.process = process
module.exports.sendResponse = sendResponse
