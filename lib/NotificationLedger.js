'use strict'

const fs = require('fs')
const fsp = fs.promises
const path = require('path')
const { createHash } = require('crypto')

// Keep the directory private to the service UID. It must exist on a local
// POSIX filesystem; no default directory in a potentially ephemeral image.
function validateLedgerPath (directory) {
  if (!path.isAbsolute(directory) || typeof process.getuid !== 'function') {
    throw new Error('Invalid notification ledger directory')
  }
  const stat = fs.lstatSync(directory)
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) {
    throw new Error('Notification ledger must be an owner-only directory')
  }
  fs.accessSync(directory, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK)
}

function deliveryId (repository, number) {
  // A GitHub PR merges at most once. The stable repository ID survives
  // renames and avoids mixing a deleted/recreated repository's history.
  // Signed legacy/synthetic payloads without an ID fall back to name.
  const identity = Number.isSafeInteger(repository.id) && repository.id > 0
    ? ['id', repository.id]
    : ['name', repository.owner.login.toLowerCase(), repository.name.toLowerCase()]
  return createHash('sha256').update(JSON.stringify(['github-merge-v1', identity, number])).digest('hex')
}

async function syncDirectory (directory) {
  const handle = await fsp.open(directory, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

// The Mailgun send API documents explicit request rejection for these
// response codes. A transport failure or 5xx cannot establish that a mail
// was never queued. Do not retry those failures automatically.
function definitivelyRejected (err) {
  return !!err && [400, 401, 403, 404, 420, 429].includes(err.statusCode)
}

class NotificationLedger {
  constructor (directory, repository, number) {
    validateLedgerPath(directory)
    this.directory = directory
    this.id = deliveryId(repository, number)
    this.claim = path.join(directory, this.id)
    this.marker = path.join(this.claim, 'accepted')
  }

  async accepted () {
    try {
      const claim = await fsp.lstat(this.claim)
      if (!claim.isDirectory()) throw new Error('Invalid notification ledger claim')
      const marker = await fsp.lstat(this.marker)
      if (!marker.isFile()) throw new Error('Invalid notification ledger marker')
      return true
    } catch (err) {
      if (err.code === 'ENOENT') return false
      throw err
    }
  }

  uncertain () {
    // The hash is sufficient to reconcile the corresponding Mailgun event;
    // do not persist or log message content, addresses, or credentials.
    console.warn('Notification ledger requires reconciliation: ' + this.id)
    return new Error('Notification delivery pending or uncertain')
  }

  async markAccepted () {
    const marker = await fsp.open(this.marker, 'wx', 0o600)
    try {
      await marker.sync()
    } finally {
      await marker.close()
    }
    await syncDirectory(this.claim)
  }

  async run (work) {
    // Atomic mkdir is the claim; no check-then-create race across processes.
    // Retain claims after crashes or uncertain provider outcomes, rather than
    // expiring a lease and risking a second email.
    try {
      await fsp.mkdir(this.claim, { mode: 0o700 })
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
      if (await this.accepted()) return
      throw this.uncertain()
    }

    let started = false
    let rejected = false
    let accepted = false
    try {
      // Persist the claim BEFORE making any provider send request.
      await syncDirectory(this.directory)
      const deliver = async send => {
        if (started) throw new Error('Duplicate notification operation')
        started = true
        let result
        try {
          result = await send(this.id)
        } catch (err) {
          rejected = definitivelyRejected(err)
          throw err
        }
        await this.markAccepted()
        accepted = true
        return result
      }
      const result = await work(deliver)
      // Also remember a normal no-notification result (e.g. no subscription
      // list). A later edit/redelivery is not a new merged PR.
      if (!started) {
        await this.markAccepted()
        accepted = true
      }
      if (!accepted) throw new Error('Notification delivery did not finish')
      return result
    } catch (err) {
      if (!started || rejected) {
        // Release only an operation proven not to have sent mail. If a
        // marker already exists, retain it rather than removing success.
        if (!(await this.accepted())) {
          await fsp.rmdir(this.claim)
          await syncDirectory(this.directory)
        }
      } else if (!accepted) {
        throw this.uncertain()
      }
      throw err
    }
  }
}

module.exports = { NotificationLedger, validateLedgerPath }
