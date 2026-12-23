'use strict'

const md5 = require('md5')
const Notification = require('./Notification')

const SubscriptionsManager = function (parameters, dataStore, mailAgent) {
  this.parameters = parameters
  this.dataStore = dataStore
  this.mailAgent = mailAgent
}

SubscriptionsManager.prototype._getListAddress = function (entryId) {
  const compoundId = md5(`${this.parameters.username}-${this.parameters.repository}-${entryId}`)

  return `${compoundId}@${this.mailAgent.domain}`
}

SubscriptionsManager.prototype._get = function (entryId) {
  const listAddress = this._getListAddress(entryId)

  return new Promise((resolve, reject) => {
    this.mailAgent.lists(listAddress).info((err, value) => {
      if (err && (err.statusCode !== 404)) {
        return reject(err)
      }

      if (err || !value || !value.list) {
        return resolve(null)
      }

      return resolve(listAddress)
    })
  })
}

SubscriptionsManager.prototype.send = function (entryId, fields, options, siteConfig, deliver) {
  return this._get(entryId).then(list => {
    if (list) {
      const notifications = new Notification(this.mailAgent)

      const send = deliveryId => notifications.send(list, fields, options, {
        siteName: siteConfig.get('name'),
        fromAddress: siteConfig.get('notifications.fromAddress'),
        allowedOrigins: siteConfig.get('allowedOrigins'),
        deliveryId
      })
      return deliver ? deliver(send) : send()
    }
  })
}

SubscriptionsManager.prototype.set = async function (entryId, email) {
  const listAddress = this._getListAddress(entryId)
  const list = await this._get(entryId)
  if (!list) {
    await new Promise((resolve, reject) => {
      this.mailAgent.lists().create({ address: listAddress }, (err, result) => {
        if (err) return reject(err)
        resolve(result)
      })
    })
  }
  return new Promise((resolve, reject) => {
    this.mailAgent.lists(listAddress).members().create({ address: email }, (err, result) => {
      if (!err) return resolve(result)
      if (err.statusCode !== 400) return reject(err)
      // A 400 can mean a duplicate, but also invalid input or another error.
      // Only accept a duplicate when its membership and opt-in are verified.
      this.mailAgent.lists(listAddress).members().get(email, (lookupError, member) => {
        if (!lookupError && member && typeof member.address === 'string' &&
          member.address === email && member.subscribed === true) return resolve(member)
        reject(err)
      })
    })
  })
}

module.exports = SubscriptionsManager
