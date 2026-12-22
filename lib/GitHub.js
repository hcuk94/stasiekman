'use strict'

const config = require('../config')
const errorHandler = require('./ErrorHandler')
const GithubApi = require('./GitHubApi')
const GitService = require('./GitService')
const Review = require('./models/Review')
const User = require('./models/User')

const normalizeResponse = ({ data }) => data

class GitHub extends GitService {
  constructor (options = {}) {
    super(options.username, options.repository, options.branch)

    return (async () => {
      const isAppAuth = config.get('githubAppID') &&
        config.get('githubPrivateKey')
      const isLegacyAuth = config.get('githubToken') &&
        ['1', '2'].includes(options.version)

      let authToken

      if (options.oauthToken) {
        this.authMode = 'oauth'
        authToken = options.oauthToken
      } else if (isLegacyAuth) {
        this.authMode = 'legacy'
        authToken = config.get('githubToken')
      } else if (isAppAuth) {
        this.authMode = 'app'
        authToken = await this._authenticate(options.username, options.repository)
      } else {
        throw new Error('Require an `oauthToken` or `token` option')
      }

      this.api = GithubApi({
        auth: `token ${authToken}`,
        userAgent: 'Staticman',
        baseUrl: config.get('githubBaseUrl'),
        request: {
          timeout: 5000
        }
      })

      return this
    })()
  }

  async _authenticate (username, repository) {
    return GithubApi.installationToken({
      appId: config.get('githubAppID'),
      privateKey: config.get('githubPrivateKey'),
      baseUrl: config.get('githubBaseUrl'),
      owner: username,
      repository
    })
  }

  _pullFile (filePath, branch) {
    return this.api.repos.getContents({
      owner: this.username,
      repo: this.repository,
      path: filePath,
      ref: branch
    })
      .then(normalizeResponse)
      .catch(err => Promise.reject(errorHandler('GITHUB_READING_FILE', { err })))
  }

  _commitFile (filePath, content, commitMessage, branch) {
    return this.api.repos.createOrUpdateFile({
      owner: this.username,
      repo: this.repository,
      path: filePath,
      message: commitMessage,
      content,
      branch
    })
      .then(normalizeResponse)
  }

  writeFile (filePath, data, targetBranch, commitTitle) {
    return super.writeFile(filePath, data, targetBranch, commitTitle)
      .catch(err => {
        const status = err && err.statusCode
        const validStatus = Number.isInteger(status) && status >= 400 && status <= 599
        if (err && err.fileAlreadyExists === true && status === 422) {
          const collision = errorHandler('GITHUB_FILE_ALREADY_EXISTS')
          collision.statusCode = status
          return Promise.reject(collision)
        }

        // Log only a bounded numeric HTTP status, never an upstream body,
        // request configuration, token, or arbitrary exception message.
        if (validStatus) console.log(`GitHub write failed (HTTP ${status})`)
        const failure = errorHandler('GITHUB_WRITING_FILE')
        if (validStatus) failure.statusCode = status
        return Promise.reject(failure)
      })
  }

  getBranchHeadCommit (branch) {
    return this.api.repos.getBranch({
      owner: this.username,
      repo: this.repository,
      branch
    })
      .then(res => res.data.commit.sha)
  }

  createBranch (branch, sha) {
    return this.api.git.createRef({
      owner: this.username,
      repo: this.repository,
      ref: `refs/heads/${branch}`,
      sha
    })
      .then(normalizeResponse)
  }

  deleteBranch (branch) {
    return this.api.git.deleteRef({
      owner: this.username,
      repo: this.repository,
      ref: `heads/${branch}`
    })
  }

  createReview (reviewTitle, branch, reviewBody) {
    return this.api.pullRequests.create({
      owner: this.username,
      repo: this.repository,
      title: reviewTitle,
      head: branch,
      base: this.branch,
      body: reviewBody
    })
      .then(normalizeResponse)
  }

  findReviewsForBranch (branch) {
    return this.api.pullRequests.listForHead({
      owner: this.username,
      repo: this.repository,
      head: this.username + ':' + branch
    }).then(normalizeResponse)
  }

  getReview (reviewId) {
    return this.api.pulls.get({
      owner: this.username,
      repo: this.repository,
      pull_number: reviewId
    })
      .then(normalizeResponse)
      .then(({ base, body, head, merged, state, title }) =>
        new Review(
          title,
          body,
          (merged && state === 'closed') ? 'merged' : state,
          head.ref,
          base.ref
        )
      )
  }

  async readFile (filePath, getFullResponse) {
    try {
      return await super.readFile(filePath, getFullResponse)
    } catch (err) {
      throw errorHandler('GITHUB_READING_FILE', { err })
    }
  }

  writeFileAndSendReview (filePath, data, branch, commitTitle, reviewBody) {
    return super.writeFileAndSendReview(filePath, data, branch, commitTitle, reviewBody)
      .catch(err => Promise.reject(errorHandler('GITHUB_CREATING_PR', { err })))
  }

  getCurrentUser () {
    return this.api.users.getAuthenticated({})
      .then(normalizeResponse)
      .then(({ login, email, avatar_url: avatarUrl, name, bio, company, blog }) =>
        new User('github', login, email, name, avatarUrl, bio, blog, company)
      )
      .catch(err => Promise.reject(errorHandler('GITHUB_GET_USER', { err })))
  }
}

module.exports = GitHub
