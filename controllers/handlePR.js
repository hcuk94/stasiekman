'use strict'

const GitHub = require('../lib/GitHub')
const Staticman = require('../lib/Staticman')

module.exports = async (repo, data) => {
  if (!data.number) {
    return
  }

  // A fork-origin PR must never delete a branch on the target repository.
  const headRepo = data.pull_request && data.pull_request.head && data.pull_request.head.repo
  if (data.pull_request && (!headRepo || headRepo.full_name !== data.repository.owner.login + '/' + data.repository.name)) return null

  const github = await new GitHub({
    username: data.repository.owner.login,
    repository: data.repository.name,
    version: '1'
  })

  try {
    const review = await github.getReview(data.number)
    if (!review.sourceBranch.startsWith('staticman_')) {
      return null
    }

    if (review.state !== 'merged' && review.state !== 'closed') {
      return null
    }

    if (review.state === 'merged') {
      const bodyMatch = review.body.match(/(?:.*?)<!--staticman_notification:(.+?)-->(?:.*?)/i)

      if (bodyMatch && (bodyMatch.length === 2)) {
        try {
          const parsedBody = JSON.parse(bodyMatch[1])
          const parameters = parsedBody.parameters || {}
          if (parameters.username !== data.repository.owner.login ||
            parameters.repository !== data.repository.name ||
            parameters.branch !== review.targetBranch ||
            (parameters.service && parameters.service !== 'github')) {
            return null
          }
          const version = parameters.version || (parameters.property ? '2' : '1')
          if (!['1', '2', '3'].includes(version)) return null
          const staticman = await new Staticman({
            username: parameters.username,
            repository: parameters.repository,
            branch: review.targetBranch,
            property: parameters.property,
            version,
            service: 'github'
          })

          staticman.setConfigPath()
          await staticman.processMerge(parsedBody.fields, parsedBody.options)
        } catch (err) {
          return Promise.reject(err)
        }
      }
    }
    return github.deleteBranch(review.sourceBranch)
  } catch (e) {
    return Promise.reject(e)
  }
}
