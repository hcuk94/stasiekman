'use strict'

const axios = require('axios')
const { URL } = require('url')
const { STATUS_CODES } = require('http')

const segment = value => {
  const text = String(value)
  if (!text || text === '.' || text === '..') throw new Error('Invalid GitLab API path')
  return encodeURIComponent(text)
}

class GitLabApi {
  constructor ({ url, token, oauthToken }) {
    const base = new URL(url)
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid GitLab HTTPS API URL')
    this.client = axios.create({
      baseURL: base.href.replace(/\/$/, '') + '/api/v4',
      timeout: 10000,
      maxRedirects: 0,
      maxContentLength: 2 * 1024 * 1024,
      maxBodyLength: 2 * 1024 * 1024,
      headers: Object.assign({ Accept: 'application/json', 'User-Agent': 'Stasiekman' }, oauthToken ? { Authorization: 'Bearer ' + oauthToken } : { 'PRIVATE-TOKEN': token })
    })
    const project = id => '/projects/' + segment(id)
    const files = (id, path) => project(id) + '/repository/files/' + segment(path)
    const branches = id => project(id) + '/repository/branches'
    const merges = id => project(id) + '/merge_requests'
    this.RepositoryFiles = {
      show: (id, path, ref) => this.request('GET', files(id, path), { ref }),
      create: (id, path, branch, data) => this.request('POST', files(id, path), null, Object.assign({}, data, { branch }))
    }
    this.Branches = {
      show: (id, branch) => this.request('GET', branches(id) + '/' + segment(branch)),
      create: (id, branch, ref) => this.request('POST', branches(id), null, { branch, ref }),
      remove: (id, branch) => this.request('DELETE', branches(id) + '/' + segment(branch))
    }
    this.MergeRequests = {
      listForSource: (id, branch) => this.request('GET', merges(id), { source_branch: branch, scope: 'all', state: 'all', per_page: 1 }),
      create: (id, source, target, title, data) => this.request('POST', merges(id), null, Object.assign({}, data, { source_branch: source, target_branch: target, title })),
      show: (id, reviewId) => this.request('GET', merges(id) + '/' + segment(reviewId))
    }
    this.Users = { current: () => this.request('GET', '/user') }
  }

  async request (method, url, params, data) {
    try {
      return (await this.client.request({ method, url, params, data })).data
    } catch (err) {
      const status = err.response && err.response.status
      const error = new Error(status ? `GitLab API failed (${status} ${STATUS_CODES[status] || ''})` : 'GitLab API request failed')
      if (status) error.statusCode = status
      // Preserve only the expected collision signal; never forward credentials or arbitrary response bodies.
      if (status === 400 && err.response.data && err.response.data.message === 'A file with this name already exists') error.error = { message: 'A file with this name already exists' }
      throw error
    }
  }
}

module.exports = { default: GitLabApi }
