const SubscriptionsManager = require('../../../lib/SubscriptionsManager')

function create (lookupError) {
  const createList = jest.fn((data, callback) => callback(null, { address: data.address }))
  const createMember = jest.fn((data, callback) => callback(null, data))
  const mail = {
    domain: 'example.invalid',
    lists: () => ({
      info: callback => callback(lookupError, lookupError ? null : { list: {} }),
      create: createList,
      members: () => ({ create: createMember })
    })
  }
  return { manager: new SubscriptionsManager({ username: 'example', repository: 'test' }, {}, mail), createList, createMember }
}

test('subscription settles when creating a missing list and adding the member', async () => {
  const { manager, createList, createMember } = create({ statusCode: 404 })
  await expect(manager.set('entry', 'test@example.invalid')).resolves.toEqual({ address: 'test@example.invalid' })
  expect(createList).toHaveBeenCalledTimes(1)
  expect(createMember).toHaveBeenCalledTimes(1)
})

test('subscription rejects rather than hanging when list lookup fails', async () => {
  const error = { statusCode: 503 }
  const { manager, createList, createMember } = create(error)
  await expect(manager.set('entry', 'test@example.invalid')).rejects.toBe(error)
  expect(createList).not.toHaveBeenCalled()
  expect(createMember).not.toHaveBeenCalled()
})

test('passes a durable delivery claim only around the actual send, not the lookup', async () => {
  const send = jest.fn((data, callback) => callback(null, { message: 'Queued' }))
  const mail = {
    domain: 'example.invalid',
    lists: () => ({
      info: callback => callback(null, { list: {} })
    }),
    messages: () => ({ send })
  }
  const manager = new SubscriptionsManager({ username: 'example', repository: 'test' }, {}, mail)
  const deliveryId = 'b'.repeat(64)
  const deliver = jest.fn(operation => operation(deliveryId))
  await expect(manager.send('entry', {}, {}, {get: () => undefined}, deliver)).resolves.toEqual({ message: 'Queued' })
  expect(deliver).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0][0]['v:stasiekman_delivery_id']).toEqual(deliveryId)
})

test('resolves site sender through the actual subscription notification path', async () => {
  const send = jest.fn((data, callback) => callback(null, { message: 'Queued' }))
  const mail = {
    domain: 'example.invalid',
    lists: () => ({ info: callback => callback(null, { list: {} }) }),
    messages: () => ({ send })
  }
  const manager = new SubscriptionsManager({ username: 'example', repository: 'test' }, {}, mail)
  const site = { get: key => ({ 'notifications.fromAddress': 'site@example.invalid', name: 'Test site', allowedOrigins: [] })[key] }
  await manager.send('entry', {}, { fromAddress: 'untrusted@example.invalid' }, site)
  expect(send.mock.calls[0][0].from).toBe('Staticman <site@example.invalid>')
})
