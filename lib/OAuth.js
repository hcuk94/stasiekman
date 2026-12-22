'use strict'

const config = require('../config')
const postForm = require('./HttpForm')
const errorHandler = require('./ErrorHandler')

async function getToken (uri, fields, errorCode) {
  try {
    const response = JSON.parse(await postForm(uri, fields))
    if (typeof response.access_token !== 'string' || !response.access_token) throw new Error('Missing access token')
    return response.access_token
  } catch (err) {
    // Do not expose upstream response bodies or client credentials.
    throw errorHandler(errorCode, { err: new Error('OAuth token request failed') })
  }
}
const requestGitHubAccessToken = (code, clientId, clientSecret, redirectUri) => getToken(config.get('githubAccessTokenUri'), {
  code,
  client_id: clientId,
  client_secret: clientSecret,
  redirect_uri: redirectUri
}, 'GITHUB_AUTH_FAILED')

const requestGitLabAccessToken = (code, clientId, clientSecret, redirectUri) => getToken(config.get('gitlabAccessTokenUri'), {
  code,
  client_id: clientId,
  client_secret: clientSecret,
  grant_type: 'authorization_code',
  redirect_uri: redirectUri
}, 'GITLAB_AUTH_FAILED')

module.exports = { requestGitHubAccessToken, requestGitLabAccessToken }
