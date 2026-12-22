const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFile } = require('child_process')
const { promisify } = require('util')
const { NotificationLedger, validateLedgerPath } = require('../../../lib/NotificationLedger')

const run = promisify(execFile)
const repo = { id: 17, owner: { login: 'example' }, name: 'blog' }
let temp
let directory
let sends

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'stasiekman-ledger-'))
  directory = path.join(temp, 'claims')
  fs.mkdirSync(directory, { mode: 0o700 })
  sends = path.join(temp, 'provider-count')
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
  fs.rmSync(temp, { recursive: true, force: true })
})

function ledger (repository = repo, number = 5) {
  return new NotificationLedger(directory, repository, number)
}

const modulePath = require.resolve('../../../lib/NotificationLedger')
const child = `
  const fs = require('fs')
  const { NotificationLedger } = require(process.argv[1])
  const ledger = new NotificationLedger(process.argv[2], {
    id: 17, owner: { login: 'example' }, name: 'blog'
  }, 5)
  ledger.run(deliver => deliver(async id => {
    fs.appendFileSync(process.argv[3], id + '\\n')
    if (process.argv[4] === 'crash') process.exit(0)
  })).then(() => console.log('ok'), err => console.log(err.message))
`

async function separateProcess (mode) {
  const result = await run(process.execPath, ['-e', child, modulePath, directory, sends, mode])
  return result.stdout.trim()
}

test('an atomic durable claim prevents two independent processes sending the same event', async () => {
  const results = await Promise.all([separateProcess('send'), separateProcess('send')])
  expect(results).toContain('ok')
  expect(results.every(result => ['ok', 'Notification delivery pending or uncertain'].includes(result))).toBe(true)
  await expect(separateProcess('send')).resolves.toBe('ok')
  expect(fs.readFileSync(sends, 'utf8').trim().split('\n')).toEqual([ledger().id])
  expect(fs.readdirSync(directory)).toEqual([ledger().id])
  expect(fs.readFileSync(ledger().marker)).toHaveLength(0)
})

test('a process dying after possible provider acceptance does not automatically resend', async () => {
  await expect(separateProcess('crash')).resolves.toBe('')
  await expect(separateProcess('send')).resolves.toBe('Notification delivery pending or uncertain')
  expect(fs.readFileSync(sends, 'utf8').trim().split('\n')).toEqual([ledger().id])
  expect(fs.readdirSync(ledger().claim)).toEqual([])
})

test('a definitive rejection or preflight failure releases its claim for safe retry', async () => {
  const rejected = new Error('Rate limited')
  rejected.statusCode = 429
  await expect(ledger().run(async () => { throw new Error('Config unavailable') })).rejects.toThrow('Config unavailable')
  await expect(ledger().run(deliver => deliver(async () => { throw rejected }))).rejects.toBe(rejected)
  expect(fs.readdirSync(directory)).toEqual([])
  const send = jest.fn().mockResolvedValue('Queued')
  await expect(ledger().run(deliver => deliver(send))).resolves.toBe('Queued')
  await expect(ledger().run(deliver => deliver(send))).resolves.toBeUndefined()
  expect(send).toHaveBeenCalledTimes(1)
  expect(send).toHaveBeenCalledWith(ledger().id)
})

test.each([undefined, 500, 503, 408])('ambiguous provider failure (status %s) retains claim for reconciliation', async statusCode => {
  const failed = new Error('Sensitive provider detail')
  failed.statusCode = statusCode
  const send = jest.fn().mockRejectedValue(failed)
  await expect(ledger().run(deliver => deliver(send))).rejects.toThrow('Notification delivery pending or uncertain')
  await expect(ledger().run(deliver => deliver(send))).rejects.toThrow('Notification delivery pending or uncertain')
  expect(send).toHaveBeenCalledTimes(1)
  expect(console.warn).toHaveBeenCalledWith('Notification ledger requires reconciliation: ' + ledger().id)
  expect(JSON.stringify(console.warn.mock.calls)).not.toContain('Sensitive provider detail')
})

test('normal no-notification outcome is durable; same repo ID/PR survives rename', async () => {
  const work = jest.fn().mockResolvedValue(null)
  await expect(ledger().run(work)).resolves.toBeNull()
  const renamed = { ...repo, owner: { login: 'renamed' }, name: 'new-name' }
  await expect(ledger(renamed).run(work)).resolves.toBeUndefined()
  expect(work).toHaveBeenCalledTimes(1)
  expect(ledger(renamed).id).toBe(ledger().id)
  expect(ledger({ ...repo, id: 18 }).id).not.toBe(ledger().id)
  expect(ledger(repo, 6).id).not.toBe(ledger().id)
})

test('the ledger requires an existing private directory rather than a symlink or broad permissions', () => {
  expect(() => validateLedgerPath(directory)).not.toThrow()
  expect(() => validateLedgerPath('relative-path')).toThrow()
  expect(() => validateLedgerPath(path.join(temp, 'missing'))).toThrow()
  const alias = path.join(temp, 'symlink')
  fs.symlinkSync(directory, alias)
  expect(() => validateLedgerPath(alias)).toThrow()
  fs.chmodSync(directory, 0o755)
  expect(() => validateLedgerPath(directory)).toThrow()
})
