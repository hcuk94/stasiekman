const config = require('../../config')
jest.mock('../../lib/Staticman', () => jest.fn(() => Promise.reject(new Error('synthetic private failure detail'))))
const StaticmanAPI = require('../../server')
const process = require('../../controllers/process')
const helpers = require('../helpers')

const apiPath = '/v2/entry/example/repo/staging/comments'
let instance
let base

async function start (origins) {
  config.set('allowedOrigins', origins)
  const api = new StaticmanAPI()
  instance = api.server.listen(0, '127.0.0.1')
  await new Promise(resolve => instance.once('listening', resolve))
  base = 'http://127.0.0.1:' + instance.address().port
}

afterEach(async () => {
  await new Promise(resolve => instance.close(resolve))
  config.set('allowedOrigins', '*')
})

test('restricted browser origins reject other origins but accept native clients', async () => {
  await start('https://staging.example.invalid,https://example.invalid')
  const allowed = await fetch(base + apiPath, {
    method: 'OPTIONS', headers: { Origin: 'https://staging.example.invalid', 'Access-Control-Request-Method': 'POST' }
  })
  expect(allowed.status).toBe(204)
  expect(allowed.headers.get('access-control-allow-origin')).toBe('https://staging.example.invalid')
  const denied = await fetch(base + apiPath, {
    method: 'POST', headers: { Origin: 'https://other.invalid', 'Content-Type': 'application/json' }, body: '{}'
  })
  expect(denied.status).toBe(403)
  expect(denied.headers.get('access-control-allow-origin')).toBe(null)
  expect(await denied.json()).toEqual({ success: false, errorCode: 'ORIGIN_NOT_ALLOWED' })
  expect((await fetch(base + '/')).status).toBe(200)
})

test('constructor/provider failures are handled without leaking data and service remains responsive', async () => {
  await start('*')
  const failed = await fetch(base + apiPath, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { name: 'test' } })
  })
  expect(failed.status).toBe(500)
  expect(await failed.json()).toEqual({ success: false, errorCode: 'REQUEST_FAILED' })
  expect((await fetch(base + '/')).status).toBe(200)
})

test('rejects non-object form data and preserves default CORS behavior', async () => {
  await start('*')
  const failed = await fetch(base + apiPath, {
    method: 'POST', headers: { Origin: 'https://example.invalid', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: 'not-an-object' })
  })
  expect(failed.status).toBe(400)
  expect(failed.headers.get('access-control-allow-origin')).toBe('*')
  expect(await failed.json()).toEqual({ success: false, errorCode: 'INVALID_REQUEST' })
})

test('controller errors retain safe code but omit raw provider details', async () => {
  await start('*')
  const res = helpers.getMockResponse()
  const err = Object.assign(new Error('private failure detail'), { _smErrorCode: 'IS_SPAM', secret: 'private' })
  process.sendResponse(res, { err })
  expect(res.send.mock.calls[0][0]).toEqual({ success: false, rawError: { errorCode: 'IS_SPAM' }, errorCode: 'IS_SPAM' })
})
