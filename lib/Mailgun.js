'use strict'

const Mailgun = require('mailgun.js')

// Bridge the legacy subscriptions/notification interfaces to the maintained SDK.
const callback = (promise, fn) => promise.then(value => fn(null, value), err => {
  const error = new Error('Mailgun request failed')
  error.statusCode = err.status || err.statusCode
  fn(error)
})

module.exports = ({ apiKey, domain, region = 'us' }) => {
  // Do not permit configurable arbitrary origins to receive Mailgun credentials.
  if (region !== 'us' && region !== 'eu') throw new Error('Invalid Mailgun region')
  const url = region === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net'
  const sdk = new Mailgun(global.FormData).client({ username: 'api', key: apiKey, url })
  return {
    domain,
    messages: () => ({ send: (data, fn) => callback(sdk.messages.create(domain, data), fn) }),
    lists: address => ({
      info: fn => callback(sdk.lists.get(address).then(list => ({ list })), fn),
      create: (data, fn) => callback(sdk.lists.create(data), fn),
      members: () => ({
        create: (data, fn) => callback(sdk.lists.members.createMember(address, data), fn),
        get: (memberAddress, fn) => callback(sdk.lists.members.getMember(address, memberAddress), fn)
      })
    })
  }
}
