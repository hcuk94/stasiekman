const mockMessages = { create: jest.fn() }
const mockLists = { get: jest.fn(), create: jest.fn(), members: { createMember: jest.fn() } }
const mockClient = jest.fn(() => ({ messages: mockMessages, lists: mockLists }))
jest.mock('mailgun.js', () => jest.fn().mockImplementation(() => ({ client: mockClient })))
const createMailgun = require('../../../lib/Mailgun')

const mailgun = createMailgun({ apiKey: 'test', domain: 'example.invalid' })
const call = fn => new Promise((resolve, reject) => fn((err, result) => err ? reject(err) : resolve(result)))
const address = 'list@example.invalid'

test('sends messages and maps subscription callbacks to maintained Mailgun API', async () => {
  mockMessages.create.mockResolvedValue({ id: 1 })
  mockLists.get.mockResolvedValue({ address })
  mockLists.create.mockResolvedValue({ address })
  mockLists.members.createMember.mockResolvedValue({ address: 'reader@example.invalid' })
  await expect(call(fn => mailgun.messages().send({ subject: 'Test' }, fn))).resolves.toEqual({ id: 1 })
  await expect(call(fn => mailgun.lists(address).info(fn))).resolves.toEqual({ list: { address } })
  await expect(call(fn => mailgun.lists().create({ address }, fn))).resolves.toEqual({ address })
  await expect(call(fn => mailgun.lists(address).members().create({ address: 'reader@example.invalid' }, fn))).resolves.toEqual({ address: 'reader@example.invalid' })
  expect(mockMessages.create).toHaveBeenCalledWith('example.invalid', { subject: 'Test' })
  expect(mockLists.members.createMember).toHaveBeenCalledWith(address, { address: 'reader@example.invalid' })
})

test('normalizes status errors without exposing upstream response content', async () => {
  mockLists.get.mockRejectedValue({ status: 404, details: 'private' })
  await expect(call(fn => mailgun.lists(address).info(fn))).rejects.toMatchObject({ statusCode: 404, message: 'Mailgun request failed' })
})

test.each([[undefined, 'https://api.mailgun.net'], ['us', 'https://api.mailgun.net'], ['eu', 'https://api.eu.mailgun.net']])('selects the fixed provider endpoint for %s', (region, url) => {
  createMailgun({ apiKey: 'synthetic', domain: 'example.invalid', region })
  expect(mockClient).toHaveBeenLastCalledWith({ username: 'api', key: 'synthetic', url })
})

test.each(['https://untrusted.example.invalid', 'EU', 'constructor'])('rejects unsupported region %s without constructing a client', region => {
  mockClient.mockClear()
  expect(() => createMailgun({ apiKey: 'synthetic', domain: 'example.invalid', region })).toThrow('Invalid Mailgun region')
  expect(mockClient).not.toHaveBeenCalled()
})
