'use strict'

const GitHub = require('../lib/GitHub')
const Staticman = require('../lib/Staticman')

// Retain recent successes and pending notification state in this process. This
// is intentionally bounded, not a distributed or durable delivery ledger.
const deliveries = new Map()
const maxEntries = 10000
const retention = 24 * 60 * 60 * 1000

function pruneDeliveries () {
  const now = Date.now()
  for (const [key, entry] of deliveries) {
    if (!entry.promise && now - entry.updatedAt >= retention) deliveries.delete(key)
  }
  if (deliveries.size < maxEntries) return
  for (const [key, entry] of deliveries) {
    if (!entry.promise) {
      deliveries.delete(key)
      if (deliveries.size < maxEntries) return
    }
  }
}

async function cleanupBranch (github, branch) {
  try {
    return await github.deleteBranch(branch)
  } catch (err) {
    // GitHub may report 404 or 422 for a missing branch. Neither is proof
    // by itself: confirm the branch is absent without suppressing other errors.
    if (err.statusCode !== 404 && err.statusCode !== 422) throw err
    try {
      await github.getBranchHeadCommit(branch)
    } catch (lookupError) {
      if (lookupError.statusCode === 404) return null
    }
    throw err
  }
}

async function processDelivery (data, entry) {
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

    // An unmerged-close event can arrive after a later reopening and merge.
    // Do not send or clean up for that obsolete closure: its real merged
    // event has its own delivery identity.
    if (review.state === 'merged' && data.pull_request && data.pull_request.merged === false) return null

    if (review.state === 'merged' && !entry.notified) {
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
          entry.notified = true
        } catch (err) {
          return Promise.reject(err)
        }
      }
    }
    return cleanupBranch(github, review.sourceBranch)
  } catch (e) {
    return Promise.reject(e)
  }
}

module.exports = async (repo, data) => {
  if (data.action !== 'closed' || !Number.isSafeInteger(data.number) || data.number < 1) return null

  // A fork-origin PR must never delete a branch on the target repository.
  const headRepo = data.pull_request && data.pull_request.head && data.pull_request.head.repo
  if (data.pull_request && (!headRepo || headRepo.full_name !== data.repository.owner.login + '/' + data.repository.name)) return null

  // A reopened PR may be closed again or merged later. Real GitHub closed
  // payloads contain a closure timestamp and merged state; distinguish these
  // events while retaining compatibility with legacy synthetic payloads.
  const pr = data.pull_request || {}
  const closedAt = typeof pr.closed_at === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(pr.closed_at) &&
    Number.isFinite(Date.parse(pr.closed_at))
    ? pr.closed_at
    : null
  const merged = typeof pr.merged === 'boolean' ? pr.merged : null
  const key = JSON.stringify([data.repository.owner.login, data.repository.name, data.number, closedAt, merged])
  const current = deliveries.get(key)
  if (current && current.promise) return current.promise
  if (current && current.done && Date.now() - current.updatedAt < retention) return null

  pruneDeliveries()
  let entry = deliveries.get(key)
  if (!entry) {
    if (deliveries.size >= maxEntries) throw new Error('Webhook delivery capacity exceeded')
    entry = { notified: false, done: false, updatedAt: Date.now() }
    deliveries.set(key, entry)
  }
  entry.promise = processDelivery(data, entry).then(result => {
    entry.done = true
    return result
  }).catch(err => {
    // Retry failed mail, but if it succeeded, retry branch cleanup only.
    if (!entry.notified) deliveries.delete(key)
    throw err
  }).finally(() => {
    entry.promise = null
    entry.updatedAt = Date.now()
  })
  return entry.promise
}
