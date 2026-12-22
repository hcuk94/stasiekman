'use strict'

const axios = require('axios')
const errorHandler = require('./ErrorHandler')

const endpoint = 'https://www.google.com/recaptcha/api/siteverify'
const allowedErrors = new Set([
  'missing-input-secret', 'invalid-input-secret',
  'missing-input-response', 'invalid-input-response'
])

module.exports = async function verifyRecaptcha (secret, response) {
  if (typeof response !== 'string' || !response.trim()) {
    throw errorHandler('missing-input-response')
  }

  let verdict
  try {
    const result = await axios.post(endpoint, new URLSearchParams({ secret, response }).toString(), {
      timeout: 5000,
      signal: AbortSignal.timeout(5000),
      maxRedirects: 0,
      maxContentLength: 64 * 1024,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      responseType: 'json',
      transitional: { silentJSONParsing: false }
    })
    verdict = result.data
  } catch (err) {
    // Axios errors may contain the verification secret or upstream response.
    throw errorHandler('RECAPTCHA_VERIFY_UNAVAILABLE')
  }
  if (!verdict || typeof verdict.success !== 'boolean') throw errorHandler('RECAPTCHA_VERIFY_UNAVAILABLE')
  if (!verdict.success) {
    const code = Array.isArray(verdict['error-codes']) && verdict['error-codes'].find(code => allowedErrors.has(code))
    throw errorHandler(code || 'RECAPTCHA_VERIFICATION_FAILED')
  }
  return true
}
