'use strict'

const https = require('https')
const { URL, URLSearchParams } = require('url')

// No redirects, no logging of supplied fields, bounded timeout and response.
module.exports = function postForm (endpoint, fields, accept = 'application/json') {
  return new Promise((resolve, reject) => {
    let url
    try {
      url = new URL(endpoint)
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error()
    } catch (err) {
      reject(new Error('Invalid HTTPS API endpoint'))
      return
    }
    const body = new URLSearchParams()
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== null) body.set(key, String(value))
    }
    const encoded = body.toString()
    let timeout
    const finish = (fn, value) => {
      clearTimeout(timeout)
      fn(value)
    }
    const req = https.request(url, {
      method: 'POST',
      headers: {
        Accept: accept,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(encoded),
        'User-Agent': 'Stasiekman'
      }
    }, res => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume()
        finish(reject, new Error('API request rejected (status ' + res.statusCode + ')'))
        return
      }
      let size = 0
      const chunks = []
      res.on('data', chunk => {
        size += chunk.length
        if (size > 1024 * 1024) {
          req.destroy(new Error('API response exceeded size limit'))
          return
        }
        chunks.push(chunk)
      })
      res.on('error', () => finish(reject, new Error('API response failed')))
      res.on('end', () => finish(resolve, Buffer.concat(chunks).toString('utf8')))
    })
    timeout = setTimeout(() => req.destroy(new Error('API request timed out')), 10000)
    req.on('close', () => clearTimeout(timeout))
    req.on('error', () => finish(reject, new Error('API request failed')))
    req.end(encoded)
  })
}
