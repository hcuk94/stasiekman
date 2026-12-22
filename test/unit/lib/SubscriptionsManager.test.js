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
