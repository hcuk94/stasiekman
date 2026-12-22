'use strict'

const axios = require('axios')
const jwt = require('jsonwebtoken')
const { URL } = require('url')
const { STATUS_CODES } = require('http')

const segment = value => {
  const text = String(value)
  if (!text || text === '.' || text === '..') throw new Error('Invalid GitHub API path')
  return encodeURIComponent(text)
}
const repo = ({ owner, repo }) => '/repos/' + segment(owner) + '/' + segment(repo)
const contents = p => repo(p) + '/contents/' + segment(p.path)

function client (baseUrl, authorization) {
  const base = new URL(baseUrl)
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid GitHub HTTPS API URL')
  const api = axios.create({
    baseURL: base.href.replace(/\/$/, ''),
    timeout: 10000,
    maxRedirects: 0,
    maxContentLength: 2 * 1024 * 1024,
    maxBodyLength: 2 * 1024 * 1024,
    headers: { Accept: 'application/vnd.github+json', Authorization: authorization, 'User-Agent': 'Stasiekman' }
  })
  return async (method, url, params, data, paginated = false) => {
    try {
      const response = await api.request({ method, url, params, data })
      if (paginated) {
        // Only inspect the relation; never follow a provider-supplied URL
        // with our credentials. The caller increments a numeric page on
        // the fixed, configured HTTPS endpoint instead.
        const link = response.headers.link
        const hasNextPage = typeof link === 'string' && /(?:^|,)\s*<[^>]+>\s*;\s*rel="next"/i.test(link)
        return { data: response.data, hasNextPage }
      }
      return { data: response.data }
    } catch (err) {
      const status = err.response && err.response.status
      const message = status ? `GitHub API failed (${status} ${STATUS_CODES[status] || ''})` : 'GitHub API request failed'
      const collision = status === 422 && err.response.data && typeof err.response.data.message === 'string' && err.response.data.message.includes('"sha" wasn\'t supplied')
      const error = new Error(message)
      if (collision) error.fileAlreadyExists = true
      if (status) error.statusCode = status
      throw error
    }
  }
}

function GitHubApi ({ baseUrl, auth }) {
  const request = client(baseUrl, auth)
  return {
    repos: {
      getContents: p => request('GET', contents(p), { ref: p.ref }),
      createOrUpdateFile: p => request('PUT', contents(p), null, { message: p.message, content: p.content, branch: p.branch }),
      getBranch: p => request('GET', repo(p) + '/branches/' + segment(p.branch)),
      listInvitationsForAuthenticatedUser: (p = {}) => request('GET', '/user/repository_invitations', p.page > 1 ? { page: p.page } : undefined, undefined, true),
      acceptInvitation: p => request('PATCH', '/user/repository_invitations/' + segment(p.invitation_id))
    },
    git: {
      createRef: p => request('POST', repo(p) + '/git/refs', null, { ref: p.ref, sha: p.sha }),
      deleteRef: p => request('DELETE', repo(p) + '/git/refs/' + p.ref.split('/').map(segment).join('/'))
    },
    pullRequests: {
      listForHead: p => request('GET', repo(p) + '/pulls', { head: p.head, state: 'all', per_page: 1 }),
      create: p => request('POST', repo(p) + '/pulls', null, { title: p.title, head: p.head, base: p.base, body: p.body })
    },
    pulls: { get: p => request('GET', repo(p) + '/pulls/' + segment(p.pull_number)) },
    users: { getAuthenticated: () => request('GET', '/user') }
  }
}

GitHubApi.installationToken = async ({ baseUrl, appId, privateKey, owner, repository }) => {
  const now = Math.floor(Date.now() / 1000)
  // GitHub requires RS256, a short-lived JWT, and an issue time slightly in the past.
  const signed = jwt.sign({ iat: now - 60, exp: now + 540, iss: String(appId) }, privateKey, { algorithm: 'RS256' })
  const request = client(baseUrl, 'Bearer ' + signed)
  const installation = (await request('GET', repo({ owner, repo: repository }) + '/installation')).data
  if (!installation || !Number.isSafeInteger(installation.id) || installation.id < 1) throw new Error('Invalid GitHub installation')
  // Restrict the token to the current repository rather than all installed repositories.
  const result = (await request('POST', '/app/installations/' + segment(installation.id) + '/access_tokens', null, { repositories: [repository] })).data
  if (!result || typeof result.token !== 'string' || !result.token) throw new Error('Missing installation token')
  return result.token
}

module.exports = GitHubApi
