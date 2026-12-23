const nock = require('nock')
const mockProcessEntry = jest.fn().mockResolvedValue({ fields: { name: 'synthetic' } })
jest.mock('../../../lib/Staticman', () => jest.fn().mockImplementation(() => ({
  setConfigPath: jest.fn(),
  setIp: jest.fn(),
  setUserAgent: jest.fn(),
  decrypt: () => 'synthetic-secret',
  getSiteConfig: async () => ({
    get: key => ({
      allowedOrigins: [],
      'reCaptcha.enabled': true,
      'reCaptcha.siteKey': 'synthetic-site',
      'reCaptcha.secret': 'synthetic-secret'
    })[key]
  }),
  processEntry: mockProcessEntry
})))

const processRequest = require('../../../controllers/process')
const endpoint = '/recaptcha/api/siteverify'
const scope = () => nock('https://www.google.com')
  .post(endpoint, body => new URLSearchParams(typeof body === 'string' ? body : Object.entries(body)).get('secret') === 'synthetic-secret')
const request = () => {
  const req = {
    query: {},
    params: {},
    ip: '192.0.2.1',
    headers: {},
    body: {
      'g-recaptcha-response': 'synthetic-token',
      fields: { name: 'synthetic' },
      options: { reCaptcha: { siteKey: 'synthetic-site', secret: 'synthetic-encrypted' } }
    }
  }
  const res = {
    status: jest.fn().mockReturnThis(),
    send: jest.fn()
  }
  return { req, res }
}

beforeAll(() => nock.disableNetConnect())
beforeEach(() => mockProcessEntry.mockClear())
afterEach(() => nock.cleanAll())
afterAll(() => nock.enableNetConnect())

const outages = [
  ['non-success status', () => scope().reply(503, 'provider outage')],
  ['invalid JSON', () => scope().reply(200, '<html>error</html>')],
  ['invalid shape', () => scope().reply(200, { success: 'true' })],
  ['connection reset', () => scope().replyWithError({ code: 'ECONNRESET', message: 'private detail' })],
  ['timeout', () => scope().delayConnection(10000).reply(200, { success: true })]
]

test.each(outages)('rejects %s without writing and the next request succeeds', async (label, fixture) => {
  const failedScope = fixture()
  const failed = request()
  await processRequest(failed.req, failed.res)
  expect(failed.res.status).toHaveBeenCalledWith(500)
  expect(failed.res.send).toHaveBeenCalledWith(expect.objectContaining({ success: false, errorCode: 'RECAPTCHA_VERIFY_UNAVAILABLE' }))
  expect(mockProcessEntry).not.toHaveBeenCalled()
  expect(failedScope.isDone()).toBe(true)

  const nextScope = scope().reply(200, { success: true })
  const next = request()
  await processRequest(next.req, next.res)
  expect(next.res.status).toHaveBeenCalledWith(200)
  expect(next.res.send).toHaveBeenCalledWith(expect.objectContaining({ success: true }))
  expect(mockProcessEntry).toHaveBeenCalledTimes(1)
  expect(nextScope.isDone()).toBe(true)
}, 15000)

test('a genuine negative verdict fails without writing', async () => {
  const failedScope = scope().reply(200, { success: false, 'error-codes': ['invalid-input-response'] })
  const { req, res } = request()
  await processRequest(req, res)
  expect(res.status).toHaveBeenCalledWith(400)
  expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ success: false, errorCode: 'RECAPTCHA_INVALID_INPUT_RESPONSE' }))
  expect(mockProcessEntry).not.toHaveBeenCalled()
  expect(failedScope.isDone()).toBe(true)
})
