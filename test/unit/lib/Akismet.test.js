const nock = require('nock')
const Akismet = require('../../../lib/Akismet')

const client = () => Akismet.client({ apiKey: 'test-key', blog: 'https://example.invalid' })
const check = () => new Promise((resolve, reject) => client().checkSpam({ user_ip: '192.0.2.1', comment_content: 'Test' }, (err, spam) => err ? reject(err) : resolve(spam)))

beforeEach(() => { nock.disableNetConnect() })
afterEach(() => { nock.cleanAll(); nock.enableNetConnect() })

test.each([['true', true], ['false', false]])('Akismet verdict %s maps to %s', async (response, expected) => {
  const scope = nock('https://rest.akismet.com').post('/1.1/comment-check', {user_ip: '192.0.2.1', comment_content: 'Test', api_key: 'test-key', blog: 'https://example.invalid'}).reply(200, response)
  await expect(check()).resolves.toBe(expected)
  expect(scope.isDone()).toBe(true)
})

test('invalid and failed Akismet responses fail closed', async () => {
  nock('https://rest.akismet.com').post('/1.1/comment-check').reply(200, 'invalid')
  await expect(check()).rejects.toThrow('Invalid Akismet response')
  nock('https://rest.akismet.com').post('/1.1/comment-check').reply(503, 'unavailable')
  await expect(check()).rejects.toThrow('API request rejected')
})
