'use strict'

const errorHandler = require('./ErrorHandler')
const yaml = require('js-yaml')

class GitService {
  constructor (username, repository, branch) {
    this.username = username
    this.repository = repository
    this.branch = branch
  }

  _pullFile (filePath, branch) {
    throw new Error('Abstract method `_pullFile` should be implemented')
  }

  _commitFile (filePath, contents, commitTitle, branch) {
    throw new Error('Abstract method `_commitFile` should be implemented')
  }

  getBranchHeadCommit (branch) {
    throw new Error('Abstract method `getBranchHeadCommit` should be implemented')
  }

  createBranch (branch, sha) {
    throw new Error('Abstract method `createBranch` should be implemented')
  }

  deleteBranch (branch) {
    throw new Error('Abstract method `deleteBranch` should be implemented')
  }

  createReview (commitTitle, branch, reviewBody) {
    throw new Error('Abstract method `createReview` should be implemented')
  }

  getReview (reviewId) {
    throw new Error('Abstract method `getReview` should be implemented')
  }

  findReviewsForBranch (branch) {
    throw new Error('Abstract method `findReviewsForBranch` should be implemented')
  }

  getCurrentUser () {
    throw new Error('Abstract method `getCurrentUser` should be implemented')
  }

  async readFile (path, getFullResponse) {
    const extension = path.split('.').pop()

    const res = await this._pullFile(path, this.branch)

    let content
    try {
      content = Buffer.from(res.content, 'base64').toString()
    } catch (err) {
      throw errorHandler('GITHUB_READING_FILE', { err })
    }

    try {
      switch (extension) {
        case 'yml':
        case 'yaml':
          content = yaml.load(content)

          break

        case 'json':
          content = JSON.parse(content)

          break
      }

      if (getFullResponse) {
        return {
          content,
          file: {
            content: res.content
          }
        }
      }

      return content
    } catch (err) {
      const errorData = { err }

      if (err.message) {
        errorData.data = err.message
      }

      throw errorHandler('PARSING_ERROR', errorData)
    }
  }

  writeFile (filePath, data, branch = this.branch, commitTitle = 'Add Staticman file') {
    return this._commitFile(filePath, Buffer.from(data).toString('base64'), commitTitle, branch)
  }

  async writeFileAndSendReview (filePath, data, branch, commitTitle = 'Add Staticman file', reviewBody = '') {
    const sha = await this.getBranchHeadCommit(this.branch)
    // A rejected branch creation does not establish ownership.
    await this.createBranch(branch, sha)
    try {
      await this.writeFile(filePath, data, branch, commitTitle)
      return await this.createReview(commitTitle, branch, reviewBody)
    } catch (err) {
      if (branch !== this.branch && /^staticman_[A-Za-z0-9-]+$/.test(branch)) {
        try {
          // Even a definite review rejection may mean a review already exists
          // for the head. Never delete a branch referenced by any such review.
          const reviews = await this.findReviewsForBranch(branch)
          const status = err && err.statusCode
          const definiteRejection = Number.isInteger(status) && status >= 400 && status < 500 &&
            ![408, 425, 429].includes(status)
          if (Array.isArray(reviews) && reviews.length === 0 && definiteRejection) {
            await this.deleteBranch(branch)
          } else {
            // A timed-out or server-error response may have completed remotely;
            // a review lookup alone cannot prove that no operation is in flight.
            console.warn('Moderation branch retained for reconciliation:', branch)
          }
        } catch (cleanupError) {
          console.warn('Moderation branch cleanup could not be verified:', branch)
        }
      }
      throw err
    }
  }
}

module.exports = GitService
