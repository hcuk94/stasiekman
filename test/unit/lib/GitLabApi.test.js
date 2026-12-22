const nock = require('nock')
const GitLabApi = require('../../../lib/GitLabApi').default

beforeEach(() => nock.disableNetConnect())
afterEach(() => { nock.cleanAll(); nock.enableNetConnect() })

const endpoint = 'https://gitlab.example.invalid'
const project = '/api/v4/projects/team%2Frepo'
const path = project + '/repository/files/comments%2Fdata.yml'

test('uses authenticated GitLab file reads and creates with encoded project/file paths', async () => {
  const api = new GitLabApi({ url: endpoint, token: 'fake-token' })
  const scope = nock(endpoint, { reqheaders: {'private-token': 'fake-token'} })
    .get(path).query({ ref: 'main' }).reply(200, { content: 'YQ==' })
    .post(path, { branch: 'main', content: 'YQ==', encoding: 'base64', commit_message: 'New comment' }).reply(201, { branch: 'main' })
  await expect(api.RepositoryFiles.show('team/repo', 'comments/data.yml', 'main')).resolves.toEqual({ content: 'YQ==' })
  await expect(api.RepositoryFiles.create('team/repo', 'comments/data.yml', 'main', { content: 'YQ==', encoding: 'base64', commit_message: 'New comment' })).resolves.toEqual({ branch: 'main' })
  expect(scope.isDone()).toBe(true)
})

test('uses authenticated branch and moderation merge request APIs', async () => {
  const api = new GitLabApi({ url: endpoint, oauthToken: 'fake-oauth' })
  const scope = nock(endpoint, { reqheaders: {authorization: 'Bearer fake-oauth'} })
    .get(project + '/repository/branches/main').reply(200, { commit: { id: 'abc' } })
    .post(project + '/repository/branches', { branch: 'comment_branch', ref: 'abc' }).reply(201, {})
    .post(project + '/merge_requests', { source_branch: 'comment_branch', target_branch: 'main', title: 'New comment', description: 'Submitted', remove_source_branch: true }).reply(201, { iid: 1 })
  await api.Branches.show('team/repo', 'main')
  await api.Branches.create('team/repo', 'comment_branch', 'abc')
  await expect(api.MergeRequests.create('team/repo', 'comment_branch', 'main', 'New comment', { description: 'Submitted', remove_source_branch: true })).resolves.toEqual({ iid: 1 })
  expect(scope.isDone()).toBe(true)
})

test('rejects redirects and sanitizes provider errors', async () => {
  const api = new GitLabApi({ url: endpoint, token: 'fake-token' })
  nock(endpoint).get('/api/v4/user').reply(302, '', {location: 'https://other.invalid'})
  await expect(api.Users.current()).rejects.toMatchObject({ statusCode: 302 })
  nock(endpoint).get('/api/v4/user').reply(401, { secret: 'private' })
  await expect(api.Users.current()).rejects.toMatchObject({ statusCode: 401, message: 'GitLab API failed (401 Unauthorized)' })
})
