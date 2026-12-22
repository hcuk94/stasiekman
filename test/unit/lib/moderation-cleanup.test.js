const nock = require('nock')
const GitHub = require('../../../lib/GitHub')
const GitLab = require('../../../lib/GitLab')

const branch = 'staticman_test123'
const base = 'main'
const sha = 'synthetic-sha'
const file = 'comment.yml'

beforeAll(() => nock.disableNetConnect())
afterEach(() => nock.cleanAll())
afterAll(() => nock.enableNetConnect())

const cases = [
  {
    name: 'GitHub',
    provider: () => new GitHub({ username: 'example', repository: 'blog', branch: base, oauthToken: 'synthetic-token' }),
    scope: () => nock('https://api.github.com'),
    base: s => s.get('/repos/example/blog/branches/main').reply(200, { commit: { sha } }),
    branch: (s, status) => s.post('/repos/example/blog/git/refs', { ref: 'refs/heads/' + branch, sha }).reply(status, {}),
    write: (s, status) => s.put('/repos/example/blog/contents/' + file).reply(status, {}),
    review: (s, errorStatus) => s.post('/repos/example/blog/pulls').reply(errorStatus, { id: 7 }),
    timeout: s => s.post('/repos/example/blog/pulls').replyWithError({ code: 'ECONNRESET', message: 'provider interrupted' }),
    lookup: (s, reviews) => s.get('/repos/example/blog/pulls').query({ head: 'example:' + branch, state: 'all', per_page: 1 }).reply(200, reviews),
    cleanup: (s, status) => s.delete('/repos/example/blog/git/refs/heads/' + branch).reply(status)
  },
  {
    name: 'GitLab',
    provider: () => new GitLab({ username: 'example', repository: 'blog', branch: base, oauthToken: 'synthetic-token' }),
    scope: () => nock('https://gitlab.com'),
    base: s => s.get('/api/v4/projects/example%2Fblog/repository/branches/main').reply(200, { commit: { id: sha } }),
    branch: (s, status) => s.post('/api/v4/projects/example%2Fblog/repository/branches', { branch, ref: sha }).reply(status, {}),
    write: (s, status) => s.post('/api/v4/projects/example%2Fblog/repository/files/' + file).reply(status, {}),
    review: (s, status) => s.post('/api/v4/projects/example%2Fblog/merge_requests').reply(status, { id: 7 }),
    timeout: s => s.post('/api/v4/projects/example%2Fblog/merge_requests').replyWithError({ code: 'ECONNRESET', message: 'provider interrupted' }),
    lookup: (s, reviews) => s.get('/api/v4/projects/example%2Fblog/merge_requests').query({ source_branch: branch, scope: 'all', state: 'all', per_page: 1 }).reply(200, reviews),
    cleanup: (s, status) => s.delete('/api/v4/projects/example%2Fblog/repository/branches/' + branch).reply(status)
  }
]

describe.each(cases)('$name moderation branch ownership', provider => {
  const setup = (status = 201) => provider.branch(provider.base(provider.scope()), status)
  const submit = async () => (await provider.provider()).writeFileAndSendReview(file, 'synthetic', branch)

  test('cleans the branch on definite file rejection with no review', async () => {
    const scope = provider.cleanup(provider.lookup(provider.write(setup(), 422), []), 204)
    await expect(submit()).rejects.toMatchObject({ statusCode: 422 })
    expect(scope.isDone()).toBe(true)
  })

  test('cleans the branch on definite review rejection with no review', async () => {
    const scope = provider.cleanup(provider.lookup(provider.review(provider.write(setup(), 201), 422), []), 204)
    await expect(submit()).rejects.toMatchObject({ statusCode: 422 })
    expect(scope.isDone()).toBe(true)
  })

  test('preserves original submission error if cleanup fails', async () => {
    const scope = provider.cleanup(provider.lookup(provider.review(provider.write(setup(), 201), 422), []), 503)
    await expect(submit()).rejects.toMatchObject({ statusCode: 422 })
    expect(scope.isDone()).toBe(true)
  })

  test('never reconciles or deletes a branch if its creation failed', async () => {
    const scope = setup(422)
    await expect(submit()).rejects.toMatchObject({ statusCode: 422 })
    expect(scope.isDone()).toBe(true)
  })

  test('preserves source branch of a remotely created review after an ambiguous failure', async () => {
    const scope = provider.lookup(provider.timeout(provider.write(setup(), 201)), [{ id: 7 }])
    await expect(submit()).rejects.toBeDefined()
    expect(scope.isDone()).toBe(true)
  })

  test('does not delete on an ambiguous failure with no review yet visible', async () => {
    const scope = provider.lookup(provider.timeout(provider.write(setup(), 201)), [])
    await expect(submit()).rejects.toBeDefined()
    expect(scope.isDone()).toBe(true)
  })

  test('does not reconcile or clean up a successful submission', async () => {
    const scope = provider.review(provider.write(setup(), 201), 201)
    await expect(submit()).resolves.toEqual({ id: 7 })
    expect(scope.isDone()).toBe(true)
  })
})
