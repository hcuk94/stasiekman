const md5 = require('md5')
const nock = require('nock')
const createMailgun = require('../../../lib/Mailgun')
const SubscriptionsManager = require('../../../lib/SubscriptionsManager')

const domain = 'example.invalid'
const email = 'reader@example.invalid'
const address = md5('example-blog-entry') + '@' + domain
const list = '/v3/lists/' + address
const paths = {
  list: new RegExp('^' + list.replace('@', '(@|%40)') + '$'),
  members: new RegExp('^' + list.replace('@', '(@|%40)') + '/members$'),
  member: new RegExp('^' + list.replace('@', '(@|%40)') + '/members/' + email.replace('@', '(@|%40)') + '$')
}

beforeAll(() => nock.disableNetConnect())
afterEach(() => nock.cleanAll())
afterAll(() => nock.enableNetConnect())

function manager () {
  return new SubscriptionsManager({ username: 'example', repository: 'blog' }, {}, createMailgun({ apiKey: 'synthetic-key', domain }))
}

function mockCreation (status, message) {
  return nock('https://api.mailgun.net')
    .get(paths.list).reply(200, { list: { address } })
    .post(paths.members).reply(status, { message })
}

test('a duplicate 400 is idempotent only after the SDK confirms an opted-in member', async () => {
  const scope = mockCreation(400, 'Duplicate member')
    .get(paths.member).reply(200, { member: { address: email, subscribed: true } })
  await expect(manager().set('entry', email)).resolves.toMatchObject({ address: email, subscribed: true })
  expect(scope.isDone()).toBe(true)
})

test.each(['Invalid email address', 'Unexpected bad request'])('rejects an unverified 400 from the SDK (%s)', async message => {
  const scope = mockCreation(400, message)
    .get(paths.member).reply(404, { message: 'Not found' })
  await expect(manager().set('entry', email)).rejects.toMatchObject({ statusCode: 400, message: 'Mailgun request failed' })
  expect(scope.isDone()).toBe(true)
})

test('does not silently treat an unsubscribed member as renewed consent', async () => {
  const scope = mockCreation(400, 'Duplicate member')
    .get(paths.member).reply(200, { member: { address: email, subscribed: false } })
  await expect(manager().set('entry', email)).rejects.toMatchObject({ statusCode: 400, message: 'Mailgun request failed' })
  expect(scope.isDone()).toBe(true)
})

test('ordinary provider failure remains a sanitized rejection', async () => {
  const scope = mockCreation(503, 'Sensitive provider details')
  await expect(manager().set('entry', email)).rejects.toMatchObject({ statusCode: 503, message: 'Mailgun request failed' })
  expect(scope.isDone()).toBe(true)
})
