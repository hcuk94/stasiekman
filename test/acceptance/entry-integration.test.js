const config = require('../../config')
const nock = require('nock')
const axios = require('axios')
const yaml = require('js-yaml')
const md5 = require('md5')
const { generateKeyPairSync } = require('crypto')
const StaticmanAPI = require('../../server')

const upstream = 'https://api.github.com'
const owner = 'example'
const repository = 'test'
const branch = 'staging'
const site = 'https://staging.example.invalid'
const form = { fields: { name: 'Synthetic user', email: 'user@example.invalid', message: 'Integration test' }, options: { slug: 'test-post' } }
const siteConfig = yaml.dump({
  'comments-staging': {
    branch, allowedOrigins: [site], allowedFields: ['name', 'email', 'message'], requiredFields: ['name', 'email', 'message'],
    format: 'yaml', path: '_data/comments-staging/{options.slug}', filename: 'entry{@timestamp}', moderation: false,
    akismet: { enabled: true, author: 'name', authorEmail: 'email', content: 'message', type: 'comment' },
    transforms: { email: 'md5' }, generatedFields: { date: { type: 'date', options: { format: 'timestamp-seconds' } } }
  }
})
let listener
let endpoint
const saved = {}
const values = {
  githubToken: null, githubAppID: '12345',
  githubPrivateKey: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' }),
  'akismet.apiKey': 'synthetic-api-key', 'akismet.site': site, allowedOrigins: site + ',https://other.invalid'
}

beforeAll(async () => {
  for (const [key, value] of Object.entries(values)) {
    saved[key] = config.get(key)
    config.set(key, value)
  }
  nock.disableNetConnect()
  nock.enableNetConnect('127.0.0.1')
  const api = new StaticmanAPI()
  listener = api.server.listen(0, '127.0.0.1')
  await new Promise(resolve => listener.once('listening', resolve))
  endpoint = 'http://127.0.0.1:' + listener.address().port + '/v2/entry/example/test/staging/comments-staging'
})

afterEach(() => nock.cleanAll())
afterAll(async () => {
  await new Promise(resolve => listener.close(resolve))
  nock.enableNetConnect()
  for (const [key, value] of Object.entries(saved)) config.set(key, value)
})

function mockProvider () {
  return nock(upstream, { reqheaders: { authorization: value => /^Bearer /.test(value) } })
    .get('/repos/' + owner + '/' + repository + '/installation').reply(200, { id: 123 })
    .post('/app/installations/123/access_tokens', { repositories: [repository] }).reply(201, { token: 'synthetic-installation-token' })
}

function mockConfig () {
  return nock(upstream, { reqheaders: { authorization: 'token synthetic-installation-token' } })
    .get('/repos/example/test/contents/staticman.yml').query({ ref: branch })
    .reply(200, { content: Buffer.from(siteConfig).toString('base64') })
}

function mockSpam (verdict, status = 200) {
  return nock('https://rest.akismet.com').post('/1.1/comment-check', body =>
    body.api_key === 'synthetic-api-key' && body.comment_author_email === form.fields.email).reply(status, verdict)
}

const submit = () => axios.post(endpoint, form, { headers: { Origin: site }, validateStatus: () => true, proxy: false })

test('real API route obtains scoped app token, validates spam and commits hashed YAML to staging', async () => {
  const app = mockProvider()
  const read = mockConfig()
  const spam = mockSpam('false')
  const write = nock(upstream, { reqheaders: { authorization: 'token synthetic-installation-token' } })
    .put(/\/repos\/example\/test\/contents\/_data%2Fcomments-staging%2Ftest-post%2Fentry\d+\.yml/, body => {
      const data = yaml.load(Buffer.from(body.content, 'base64').toString())
      expect(body.branch).toBe(branch)
      expect(data).toMatchObject({ name: form.fields.name, email: md5(form.fields.email), message: form.fields.message })
      expect(Number.isInteger(data.date)).toBe(true)
      expect(typeof data._id).toBe('string')
      return true
    }).reply(201, {})
  const response = await submit()
  expect(response.status).toBe(200)
  expect(response.data.success).toBe(true)
  expect(response.headers['access-control-allow-origin']).toBe(site)
  for (const scope of [app, read, spam, write]) expect(scope.isDone()).toBe(true)
})

test.each([['true', 200, 'IS_SPAM'], ['unavailable', 503, 'ERROR_PROCESSING_ENTRY']])('rejects unsafe spam verdict without a provider write (%s)', async (verdict, status, code) => {
  const app = mockProvider()
  const read = mockConfig()
  const spam = mockSpam(verdict, status)
  const response = await submit()
  expect(response.status).toBe(500)
  expect(response.data).toMatchObject({ success: false, errorCode: code })
  for (const scope of [app, read, spam]) expect(scope.isDone()).toBe(true)
})

test.each(['v2', 'v3'])('site origin policy further restricts %s even when server allows the origin', async version => {
  const app = mockProvider()
  const read = mockConfig()
  const url = version === 'v2' ? endpoint : endpoint.replace('/v2/entry/', '/v3/entry/github/')
  const response = await axios.post(url, form, { headers: { Origin: 'https://other.invalid' }, validateStatus: () => true, proxy: false })
  expect(response.status).toBe(403)
  expect(response.data).toMatchObject({ success: false, errorCode: 'ORIGIN_NOT_ALLOWED' })
  expect(app.isDone()).toBe(true)
  expect(read.isDone()).toBe(true)
})
