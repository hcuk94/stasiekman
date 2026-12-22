const { generateKeyPairSync } = require('crypto')
const jwt = require('jsonwebtoken')
const nock = require('nock')
const Api = require('../../../lib/GitHubApi')

beforeEach(() => nock.disableNetConnect())
afterEach(() => { nock.cleanAll(); nock.enableNetConnect() })

test('GitHub App signs short-lived RS256 JWT and restricts token to requested repository', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  let matched = 0
  const scope = nock('https://git.example.invalid', {reqheaders: {authorization: value => {
    const decoded = jwt.verify(value.slice(7), publicKey, { algorithms: ['RS256'], issuer: '123' })
    expect(decoded.exp - decoded.iat).toBe(600)
    matched++
    return value.startsWith('Bearer ')
  }}}).get('/api/v3/repos/user/site/installation').reply(200, { id: 321 }).post('/api/v3/app/installations/321/access_tokens', {repositories: ['site']}).reply(201, {token: 'fake-installation-token'})
  await expect(Api.installationToken({ baseUrl: 'https://git.example.invalid/api/v3', appId: 123, privateKey, owner: 'user', repository: 'site' })).resolves.toBe('fake-installation-token')
  expect(matched).toBe(2)
  expect(scope.isDone()).toBe(true)
})

test('refuses redirects rather than forwarding credentials to another origin', async () => {
  const client = Api({baseUrl: 'https://git.example.invalid', auth: 'token test'})
  nock('https://git.example.invalid').get('/user').reply(302, '', {location: 'https://other.invalid'})
  await expect(client.users.getAuthenticated()).rejects.toMatchObject({ statusCode: 302, message: expect.stringContaining('302') })
})
