const mockGetReview = jest.fn()
const mockDeleteBranch = jest.fn()
const mockGetBranchHeadCommit = jest.fn()
const mockProcessMerge = jest.fn()
jest.mock('../../../lib/GitHub', () => jest.fn(() => ({
  getReview: mockGetReview,
  deleteBranch: mockDeleteBranch,
  getBranchHeadCommit: mockGetBranchHeadCommit
})))
jest.mock('../../../lib/Staticman', () => jest.fn(() => ({
  setConfigPath: jest.fn(),
  processMerge: mockProcessMerge
})))

const body = '<!--staticman_notification:' + JSON.stringify({
  parameters: { username: 'example', repository: 'blog', branch: 'main', property: 'comments' },
  fields: { name: 'Reader' },
  options: { parent: 'entry' }
}) + '-->'
const review = {
  body, sourceBranch: 'staticman_123', targetBranch: 'main', state: 'merged'
}
let handlePR
let data

beforeEach(() => {
  jest.resetModules()
  handlePR = require('../../../controllers/handlePR')
  mockGetReview.mockReset().mockResolvedValue(review)
  mockDeleteBranch.mockReset().mockResolvedValue(undefined)
  mockGetBranchHeadCommit.mockReset().mockRejectedValue({ statusCode: 404 })
  mockProcessMerge.mockReset().mockResolvedValue(undefined)
  data = {
    action: 'closed',
    number: 123,
    repository: { owner: { login: 'example' }, name: 'blog' },
    pull_request: { head: { repo: { full_name: 'example/blog' } } }
  }
})

test('irrelevant actions never fetch the pull request', async () => {
  await expect(handlePR('blog', { ...data, action: 'edited' })).resolves.toBeNull()
  expect(mockGetReview).not.toHaveBeenCalled()
})

test('merged pull request notifies and cleans up once on concurrent and later redeliveries', async () => {
  let sendStarted
  let resolveMail
  const started = new Promise(resolve => { sendStarted = resolve })
  mockProcessMerge.mockImplementationOnce(() => new Promise(resolve => {
    resolveMail = resolve
    sendStarted()
  }))
  const first = handlePR('blog', data)
  const second = handlePR('blog', data)
  await started
  resolveMail()
  await Promise.all([first, second])
  await handlePR('blog', data)
  expect(mockProcessMerge).toHaveBeenCalledTimes(1)
  expect(mockDeleteBranch).toHaveBeenCalledTimes(1)
})

test('failed mail is retried before cleanup', async () => {
  mockProcessMerge.mockRejectedValueOnce(new Error('Mailgun request failed'))
  await expect(handlePR('blog', data)).rejects.toThrow('Mailgun request failed')
  expect(mockDeleteBranch).not.toHaveBeenCalled()
  await handlePR('blog', data)
  expect(mockProcessMerge).toHaveBeenCalledTimes(2)
  expect(mockDeleteBranch).toHaveBeenCalledTimes(1)
})

test('cleanup failures can retry without repeating successful mail', async () => {
  mockDeleteBranch.mockRejectedValueOnce({ statusCode: 503 })
  await expect(handlePR('blog', data)).rejects.toMatchObject({ statusCode: 503 })
  await handlePR('blog', data)
  expect(mockProcessMerge).toHaveBeenCalledTimes(1)
  expect(mockDeleteBranch).toHaveBeenCalledTimes(2)
})

test('closed unmerged reviews do not notify and acknowledge a confirmed absent branch', async () => {
  mockGetReview.mockResolvedValue({ ...review, state: 'closed' })
  mockDeleteBranch.mockRejectedValue({ statusCode: 422 })
  await expect(handlePR('blog', data)).resolves.toBeNull()
  expect(mockGetBranchHeadCommit).toHaveBeenCalledWith('staticman_123')
  expect(mockProcessMerge).not.toHaveBeenCalled()
})

test('unrelated deletion failures are not hidden by a successful branch lookup', async () => {
  mockDeleteBranch.mockRejectedValue({ statusCode: 422 })
  mockGetBranchHeadCommit.mockResolvedValue('synthetic-sha')
  await expect(handlePR('blog', data)).rejects.toMatchObject({ statusCode: 422 })
})

test('a reopened PR closed as merged later represents a new delivery', async () => {
  mockGetReview.mockResolvedValueOnce({ ...review, state: 'closed' })
  const first = {
    ...data,
    pull_request: { ...data.pull_request, closed_at: '2026-01-01T00:00:00Z', merged: false }
  }
  await handlePR('blog', first)
  expect(mockProcessMerge).not.toHaveBeenCalled()
  const later = {
    ...data,
    pull_request: { ...data.pull_request, closed_at: '2026-01-01T00:01:00Z', merged: true }
  }
  await handlePR('blog', later)
  await handlePR('blog', later)
  expect(mockProcessMerge).toHaveBeenCalledTimes(1)
  expect(mockDeleteBranch).toHaveBeenCalledTimes(2)
})

test('an old unmerged close delivered after a later merge does not notify', async () => {
  const stale = {
    ...data,
    pull_request: { ...data.pull_request, closed_at: '2026-01-01T00:00:00Z', merged: false }
  }
  await expect(handlePR('blog', stale)).resolves.toBeNull()
  expect(mockProcessMerge).not.toHaveBeenCalled()
  expect(mockDeleteBranch).not.toHaveBeenCalled()
  const later = {
    ...data,
    pull_request: { ...data.pull_request, closed_at: '2026-01-01T00:01:00Z', merged: true }
  }
  await handlePR('blog', later)
  expect(mockProcessMerge).toHaveBeenCalledTimes(1)
  expect(mockDeleteBranch).toHaveBeenCalledTimes(1)
})

describe('opt-in persistent ledger', () => {
  const fs = require('fs')
  const os = require('os')
  const path = require('path')
  let directory
  function resetHandler () {
    jest.resetModules()
    require('../../../config').set('notificationLedgerPath', directory)
    return require('../../../controllers/handlePR')
  }
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stasiekman-webhook-ledger-'))
    handlePR = resetHandler()
    data.repository.id = 12345
    data.pull_request.merged = true
    data.pull_request.closed_at = '2026-01-01T00:01:00Z'
  })
  afterEach(() => {
    require('../../../config').set('notificationLedgerPath', null)
    fs.rmSync(directory, { recursive: true, force: true })
  })

  test('cleanup can retry after restart without re-sending acknowledged notification or reading edited metadata', async () => {
    const send = jest.fn().mockResolvedValue('Queued')
    mockProcessMerge.mockImplementation((fields, options, deliver) => deliver(send))
    mockDeleteBranch.mockRejectedValueOnce({ statusCode: 503 })
    await expect(handlePR('blog', data)).rejects.toMatchObject({ statusCode: 503 })
    const restarted = resetHandler()
    mockGetReview.mockResolvedValue({ ...review, body: 'Edited description after merge' })
    await expect(restarted('blog', data)).resolves.toBeUndefined()
    expect(send).toHaveBeenCalledTimes(1)
    expect(mockProcessMerge).toHaveBeenCalledTimes(1)
    expect(mockDeleteBranch).toHaveBeenCalledTimes(2)
  })

  test('a definitive mail rejection retries after a restart, but loss of acknowledgement does not', async () => {
    const send = jest.fn().mockRejectedValueOnce({ statusCode: 429 }).mockResolvedValueOnce('Queued')
    mockProcessMerge.mockImplementation((fields, options, deliver) => deliver(send))
    await expect(handlePR('blog', data)).rejects.toMatchObject({ statusCode: 429 })
    expect(mockDeleteBranch).not.toHaveBeenCalled()
    await resetHandler()('blog', data)
    expect(send).toHaveBeenCalledTimes(2)
    expect(mockDeleteBranch).toHaveBeenCalledTimes(1)
    const newEvent = { ...data, number: 124 }
    send.mockRejectedValueOnce(new Error('Transport timed out'))
    await expect(resetHandler()('blog', newEvent)).rejects.toThrow('Notification delivery pending or uncertain')
    await expect(resetHandler()('blog', newEvent)).rejects.toThrow('Notification delivery pending or uncertain')
    expect(send).toHaveBeenCalledTimes(3)
    expect(mockDeleteBranch).toHaveBeenCalledTimes(1)
  })

  test('unmerged and stale closure events never claim a merged notification', async () => {
    mockGetReview.mockResolvedValueOnce({ ...review, state: 'closed' })
    const stale = { ...data, pull_request: { ...data.pull_request, merged: false } }
    await handlePR('blog', stale)
    expect(fs.readdirSync(directory)).toEqual([])
    await resetHandler()('blog', stale)
    expect(fs.readdirSync(directory)).toEqual([])
    const send = jest.fn().mockResolvedValue('Queued')
    mockProcessMerge.mockImplementation((fields, options, deliver) => deliver(send))
    await resetHandler()('blog', data)
    expect(send).toHaveBeenCalledTimes(1)
    expect(fs.readdirSync(directory)).toHaveLength(1)
  })
})
