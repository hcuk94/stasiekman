const axios = require('axios')
const { createHmac, generateKeyPairSync } = require('crypto')
const nock = require('nock')
const yaml = require('js-yaml')
const config = require('../../config')

const github = 'https://api.github.com'
const gitlab = 'https://gitlab.com'
const repoPath = '/repos/demo/blog'
const projectPath = '/api/v4/projects/demo%2Fblog'
const appKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })
const webhookSecret = 'synthetic-webhook-test-secret'
const oauthToken = 'synthetic-oauth-test-token'
const installationToken = 'synthetic-installation-test-token'
const legacyToken = 'synthetic-legacy-test-token'
const gitlabToken = 'synthetic-gitlab-test-token'

let RSA
let server
let endpoint
const saved = {}

beforeAll(() => {
  const values = {
    githubToken: legacyToken,
    githubAppID: '12345',
    githubPrivateKey: appKey,
    githubWebhookSecret: webhookSecret,
    gitlabToken,
    githubBaseUrl: github,
    gitlabBaseUrl: gitlab,
    githubAccessTokenUri: 'https://github.com/login/oauth/access_token',
    gitlabAccessTokenUri: gitlab + '/oauth/token',
    rsaPrivateKey: appKey,
    allowedOrigins: '*'
  }
  for (const [key, value] of Object.entries(values)) {
    saved[key] = config.get(key)
    config.set(key, value)
  }
  RSA = require('../../lib/RSA')
})

beforeEach(async () => {
  nock.disableNetConnect()
  nock.enableNetConnect('127.0.0.1')
  config.set('githubToken', legacyToken)
  const StaticmanAPI = require('../../server')
  const api = new StaticmanAPI()
  server = api.server.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  endpoint = 'http://127.0.0.1:' + server.address().port
})

afterEach(async () => {
  await new Promise(resolve => server.close(resolve))
  nock.cleanAll()
  nock.enableNetConnect()
  jest.restoreAllMocks()
})

afterAll(() => Object.entries(saved).forEach(([key, value]) => config.set(key, value)))

const get = path => axios.get(endpoint + path, { proxy: false, validateStatus: () => true })
const post = (path, body, headers = {}) => axios.post(endpoint + path, body, { proxy: false, validateStatus: () => true, headers })

function replyAppToken () {
  nock(github, { reqheaders: { authorization: value => value.startsWith('Bearer ') } })
    .get(repoPath + '/installation').reply(200, { id: 321 })
    .post('/app/installations/321/access_tokens', { repositories: ['blog'] }).reply(201, { token: installationToken })
}

// #17: provider bodies can be null; webhook state and branch checks stay intact.
test.each([
  ['feature', false, false, 11],
  ['staticman_test', false, true, 12],
  ['staticman_test', true, true, 13]
])('signed webhook accepts nullable review body for %s (merged: %s)', async (branch, merged, deletes, number) => {
  const scope = nock(github, { reqheaders: { authorization: 'token ' + legacyToken } })
    .get(repoPath + '/pulls/' + number)
    .reply(200, { title: 'Test review', body: null, state: 'closed', merged, head: { ref: branch }, base: { ref: 'main' } })
  if (deletes) scope.delete(repoPath + '/git/refs/heads/' + branch).reply(204)
  const payload = JSON.stringify({
    number,
    action: 'closed',
    repository: { name: 'blog', owner: { login: 'demo' } },
    pull_request: { closed_at: '2026-01-01T00:00:00Z', merged, head: { repo: { full_name: 'demo/blog' } } }
  })
  const signature = 'sha256=' + createHmac('sha256', webhookSecret).update(payload).digest('hex')
  const response = await post('/v1/webhook', payload, {
    'content-type': 'application/json',
    'x-github-event': 'pull_request',
    'x-hub-signature-256': signature
  })
  expect(response.status).toBe(204)
  expect(scope.isDone()).toBe(true)
})

test('GitLab nullable description is normalised without weakening required review fields', async () => {
  const GitLab = require('../../lib/GitLab')
  const adapter = new GitLab({ username: 'demo', repository: 'blog', branch: 'main' })
  nock(gitlab, { reqheaders: { 'private-token': gitlabToken } })
    .get(projectPath + '/merge_requests/12').reply(200, {
      title: 'Review', description: null, state: 'closed', source_branch: 'staticman_test', target_branch: 'main'
    })
  await expect(adapter.getReview(12)).resolves.toMatchObject({ body: '', sourceBranch: 'staticman_test', state: 'closed' })
  nock(gitlab).get(projectPath + '/merge_requests/13').reply(200, {
    title: 'Review', description: '', state: 'closed', source_branch: null, target_branch: 'main'
  })
  await expect(adapter.getReview(13)).rejects.toThrow(TypeError)
})

// #23: error classification and diagnostics do not parse arbitrary strings.
test.each([403, 409, 429, 503])('ordinary write refusal %s preserves safe status without exposing upstream content', async status => {
  const GitHub = require('../../lib/GitHub')
  const adapter = await new GitHub({ username: 'demo', repository: 'blog', branch: 'main', version: '2' })
  const logger = jest.spyOn(console, 'log').mockImplementation(() => {})
  nock(github).put(repoPath + '/contents/comment.yml').reply(status, {
    message: 'sensitive-provider-body'
  })
  await expect(adapter.writeFile('comment.yml', 'comment')).rejects.toEqual({
    _smErrorCode: 'GITHUB_WRITING_FILE', statusCode: status
  })
  expect(logger.mock.calls).toEqual([['GitHub write failed (HTTP ' + status + ')']])
})

test('GitHub file collision still has its distinct error code', async () => {
  const GitHub = require('../../lib/GitHub')
  const adapter = await new GitHub({ username: 'demo', repository: 'blog', branch: 'main', version: '2' })
  nock(github).put(repoPath + '/contents/comment.yml').reply(422, { message: '"sha" wasn\'t supplied' })
  await expect(adapter.writeFile('comment.yml', 'comment')).rejects.toEqual({ _smErrorCode: 'GITHUB_FILE_ALREADY_EXISTS', statusCode: 422 })
})

// #21: connect uses the chosen credential mode and safe numeric pagination.
test('mixed credentials use legacy invitation search; the later matching page is accepted', async () => {
  const scope = nock(github, { reqheaders: { authorization: 'token ' + legacyToken } })
    .get('/user/repository_invitations')
    .reply(200, Array.from({ length: 30 }, (_, i) => ({ id: i + 1, repository: { full_name: 'demo/other' + i } })), {
      link: '<https://api.github.com/user/repository_invitations?page=2>; rel="next"'
    })
    .get('/user/repository_invitations').query({ page: 2 })
    .reply(200, [{ id: 999, repository: { full_name: 'demo/blog' } }])
    .patch('/user/repository_invitations/999').reply(204)
  const response = await get('/v2/connect/demo/blog')
  expect(response.status).toBe(200)
  expect(response.data).toBe('OK!')
  expect(scope.isDone()).toBe(true)
})

test('connect ignores a next-page URL host and stops at exhausted invitations', async () => {
  const scope = nock(github)
    .get('/user/repository_invitations')
    .reply(200, [{ id: 1, repository: { full_name: 'demo/other' } }], {
      link: '<https://elsewhere.invalid/leak>; rel="next"'
    })
    .get('/user/repository_invitations').query({ page: 2 }).reply(200, [])
  const response = await get('/v2/connect/demo/blog')
  expect(response.status).toBe(404)
  expect(scope.isDone()).toBe(true)
})

test('connect does not report success when accepting an invitation fails', async () => {
  const scope = nock(github)
    .get('/user/repository_invitations').reply(200, [{ id: 999, repository: { full_name: 'demo/blog' } }])
    .patch('/user/repository_invitations/999').reply(403)
  const response = await get('/v2/connect/demo/blog')
  expect(response.status).toBe(500)
  expect(scope.isDone()).toBe(true)
})

test('App-only connect verifies the repository installation and skips invitation search', async () => {
  config.set('githubToken', null)
  replyAppToken()
  const response = await get('/v2/connect/demo/blog')
  expect(response.status).toBe(200)
  expect(response.data).toBe('OK!')
  expect(nock.isDone()).toBe(true)
})

// #11: valid v3 identities with absent profile fields survive the actual
// OAuth callback and authenticated write; no upstream network is permitted.
const nullProfile = {
  email: null, name: null, avatar_url: null, bio: null,
  blog: null, company: null, website_url: null, organisation: null
}
const expectedUser = service => ({
  type: service, username: 'demo', email: '', name: '', avatarUrl: '', bio: '', siteUrl: '', organisation: ''
})

function siteConfig () {
  return yaml.dump({
    comments: {
      allowedFields: ['message'], requiredFields: ['message'], branch: 'main',
      format: 'yaml', filename: 'comment', path: 'comments', moderation: false,
      auth: { required: true },
      generatedFields: {
        author: { type: 'user', options: { property: 'username' } },
        profile: { type: 'user', options: { property: 'bio' } },
        email: { type: 'user', options: { property: 'email' } }
      },
      githubAuth: { clientId: RSA.encrypt('fake-client-id'), clientSecret: RSA.encrypt('fake-client-secret'), redirectUri: 'https://site.example.invalid' },
      gitlabAuth: { clientId: RSA.encrypt('fake-client-id'), clientSecret: RSA.encrypt('fake-client-secret'), redirectUri: 'https://site.example.invalid' }
    }
  })
}

function replySite (service, content) {
  const file = { content: Buffer.from(content).toString('base64') }
  if (service === 'github') {
    replyAppToken()
    nock(github, { reqheaders: { authorization: 'token ' + installationToken } })
      .get(repoPath + '/contents/staticman.yml').query({ ref: 'main' }).reply(200, file)
  } else {
    nock(gitlab, { reqheaders: { 'private-token': gitlabToken } })
      .get(projectPath + '/repository/files/staticman.yml').query({ ref: 'main' }).reply(200, file)
  }
}

function replyUser (service, profile) {
  if (service === 'github') {
    nock(github, { reqheaders: { authorization: 'token ' + oauthToken } }).get('/user').reply(200, profile)
  } else {
    nock(gitlab, { reqheaders: { authorization: 'Bearer ' + oauthToken } }).get('/api/v4/user').reply(200, profile)
  }
}

test.each(['github', 'gitlab'])('v3 %s OAuth returns normalized profile and authenticated write generates user fields', async service => {
  const profile = Object.assign({}, nullProfile, service === 'github' ? { login: 'demo' } : { username: 'demo' })
  const content = siteConfig()
  replySite(service, content)
  nock(service === 'github' ? 'https://github.com' : gitlab)
    .post(service === 'github' ? '/login/oauth/access_token' : '/oauth/token').reply(200, { access_token: oauthToken })
  replyUser(service, profile)
  const callback = await get('/v3/auth/' + service + '/demo/blog/main/comments?code=fake-code')
  expect(callback.status).toBe(200)
  expect(callback.data.user).toEqual(expectedUser(service))
  expect(RSA.decrypt(callback.data.accessToken)).toBe(oauthToken)

  replySite(service, content)
  replyUser(service, profile)
  const validateWrite = body => {
    const entry = yaml.load(Buffer.from(body.content, 'base64').toString())
    expect(entry).toMatchObject({ message: 'hello', author: 'demo', profile: '', email: '' })
    expect(body.branch).toBe('main')
    return true
  }
  if (service === 'github') {
    nock(github, { reqheaders: { authorization: 'token ' + installationToken } })
      .put(repoPath + '/contents/comments%2Fcomment.yml', validateWrite).reply(201, {})
  } else {
    nock(gitlab, { reqheaders: { 'private-token': gitlabToken } })
      .post(projectPath + '/repository/files/comments%2Fcomment.yml', validateWrite).reply(201, {})
  }
  const entry = await post('/v3/entry/' + service + '/demo/blog/main/comments', {
    fields: { message: 'hello' },
    options: { 'auth-token': callback.data.accessToken, 'auth-type': service }
  })
  expect(entry.status).toBe(200)
  expect(entry.data.success).toBe(true)
  expect(nock.isDone()).toBe(true)
})

test.each(['github', 'gitlab'])('v3 %s callback still rejects missing identity', async service => {
  replySite(service, siteConfig())
  nock(service === 'github' ? 'https://github.com' : gitlab)
    .post(service === 'github' ? '/login/oauth/access_token' : '/oauth/token').reply(200, { access_token: oauthToken })
  replyUser(service, nullProfile)
  const callback = await get('/v3/auth/' + service + '/demo/blog/main/comments?code=fake-code')
  expect(callback.status).toBe(401)
  expect(callback.data).toEqual({ statusCode: 401, message: 'Authentication failed' })
  expect(nock.isDone()).toBe(true)
})


// Outbound destinations are authorized by the site's configuration, for both
// successful writes and structured errors. All provider I/O is mocked.
test.each([
  ['https://site.example.invalid/thanks', true],
  ['https://unlisted.example.invalid/thanks', false],
  ['https://site.example.invalid.other/thanks', false],
  ['https://site.example.invalid:8443/thanks', false],
  ['//site.example.invalid/thanks', false],
  ['javascript:invalid', false]
])('entry redirect is scoped to the approved destination', async (destination, allowed) => {
  const site = yaml.dump({ comments: {
    allowedFields: ['message'], requiredFields: ['message'], branch: 'main',
    format: 'yaml', filename: 'comment', path: 'comments', moderation: false,
    allowedOrigins: ['site.example.invalid']
  } })
  const url = endpoint + '/v3/entry/github/demo/blog/main/comments'
  const request = async body => axios.post(url, body, {
    proxy: false, validateStatus: () => true, maxRedirects: 0
  })
  replySite('github', site)
  nock(github, { reqheaders: { authorization: 'token ' + installationToken } })
    .put(repoPath + '/contents/comments%2Fcomment.yml').reply(201, {})
  const success = await request({ fields: { message: 'hello' }, options: { redirect: destination } })
  expect(success.status).toBe(allowed ? 302 : 200)
  if (allowed) expect(success.headers.location).toBe(destination)
  else expect(success.data.success).toBe(true)

  replySite('github', site)
  const failure = await request({ fields: {}, options: { redirectError: destination } })
  expect(failure.status).toBe(allowed ? 302 : 400)
  if (allowed) expect(failure.headers.location).toBe(destination)
  else expect(failure.data.success).toBe(false)
  expect(nock.isDone()).toBe(true)
})

test('signed webhook persists real adapter acknowledgement and retries only cleanup on another closure delivery', async () => {
  const fs = require('fs')
  const path = require('path')
  const os = require('os')
  const md5 = require('md5')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stasiekman-signed-ledger-'))
  const settings = {
    notificationLedgerPath: directory,
    'email.apiKey': 'synthetic-key',
    'email.domain': 'example.invalid'
  }
  const previous = {}
  Object.entries(settings).forEach(([key, value]) => {
    previous[key] = config.get(key)
    config.set(key, value)
  })

  const number = 987
  const branch = 'staticman_durable'
  const description = '<!--staticman_notification:' + JSON.stringify({
    parameters: {
      username: 'demo', repository: 'blog', branch: 'main',
      property: 'comments', version: '2', service: 'github'
    },
    fields: { message: 'A reply' },
    options: { parent: 'entry' }
  }) + '-->'
  const review = { title: 'Moderated entry', body: description, state: 'closed', merged: true, head: { ref: branch }, base: { ref: 'main' } }
  function deliver (closedAt) {
    const payload = JSON.stringify({
      number,
      action: 'closed',
      repository: { id: 6789, name: 'blog', owner: { login: 'demo' } },
      pull_request: { closed_at: closedAt, merged: true, head: { repo: { full_name: 'demo/blog' } } }
    })
    return post('/v1/webhook', payload, {
      'content-type': 'application/json',
      'x-github-event': 'pull_request',
      'x-hub-signature-256': 'sha256=' + createHmac('sha256', webhookSecret).update(payload).digest('hex')
    })
  }

  try {
    nock(github, {reqheaders: { authorization: 'token ' + legacyToken }})
      .get(repoPath + '/pulls/' + number).reply(200, review)
      .delete(repoPath + '/git/refs/heads/' + branch).reply(503)
    const content = yaml.dump({
      comments: {
        allowedFields: ['message'], requiredFields: ['message'], branch: 'main',
        format: 'yaml', filename: 'comment', path: 'comments', moderation: true,
        notifications: { enabled: true }
      }
    })
    nock(github, {reqheaders: { authorization: 'token ' + legacyToken }})
      .get(repoPath + '/contents/staticman.yml').query({ref: 'main'})
      .reply(200, {content: Buffer.from(content).toString('base64')})
    const list = md5('demo-blog-entry') + '@example.invalid'
    nock('https://api.mailgun.net')
      .get(new RegExp('^/v3/lists/' + list.replace('@', '(@|%40)') + '$'))
      .reply(200, { list: {address: list} })
      .post('/v3/example.invalid/messages').reply(200, {id: 'synthetic-id', message: 'Queued'})
    expect((await deliver('2026-01-01T00:00:00Z')).status).toBe(500)
    expect(nock.pendingMocks()).toEqual([])
    const [digest] = fs.readdirSync(directory)
    expect(digest).toMatch(/^[a-f0-9]{64}$/)
    expect(fs.readdirSync(path.join(directory, digest))).toEqual(['accepted'])

    // Distinct cache key, same repository ID and merge. Later body edits
    // cannot trigger mail again; neither site config nor Mailgun is mocked.
    nock(github, {reqheaders: { authorization: 'token ' + legacyToken }})
      .get(repoPath + '/pulls/' + number).reply(200, { ...review, body: 'Description edited' })
      .delete(repoPath + '/git/refs/heads/' + branch).reply(204)
    expect((await deliver('2026-01-01T00:00:01Z')).status).toBe(204)
    expect(nock.pendingMocks()).toEqual([])
  } finally {
    Object.entries(previous).forEach(([key, value]) => config.set(key, value))
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test.each([
  ['v2', {}, 'MISSING_REQUIRED_FIELDS'],
  ['v3', { message: 'hello', unexpected: 'value' }, 'INVALID_FIELDS']
])('entry %s reports deterministic request validation errors without writing', async (version, fields, code) => {
  config.set('githubToken', null)
  const site = yaml.dump({ comments: {
    branch: 'main', allowedFields: ['message'], requiredFields: ['message'],
    format: 'yaml', path: 'comments', moderation: false
  } })
  replySite('github', site)
  const route = version === 'v2' ? '/v2/entry/demo/blog/main/comments' : '/v3/entry/github/demo/blog/main/comments'
  const response = await post(route, { fields })
  expect(response.status).toBe(400)
  expect(response.data).toMatchObject({ success: false, errorCode: code })
  expect(nock.isDone()).toBe(true)
})
