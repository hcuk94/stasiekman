const mockMessages = { create: jest.fn() }
const mockLists = { get: jest.fn(), create: jest.fn(), members: { createMember: jest.fn() } }
jest.mock('mailgun.js', () => jest.fn().mockImplementation(() => ({ client: jest.fn(() => ({ messages: mockMessages, lists: mockLists })) })))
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
