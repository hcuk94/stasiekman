const config = require('./../../../config')
const mockHelpers = require('./../../helpers')
const Notification = require('./../../../lib/Notification')

const mockSendFn = jest.fn()
const mockMessagesFn = jest.fn(() => ({
  send: mockSendFn
}))
const mockMailAgent = {
  messages: mockMessagesFn
}

beforeEach(() => {
  mockSendFn.mockClear()
  mockMessagesFn.mockClear()
})

describe('Notification interface', () => {
  const mockData = {
    data: {
      siteName: 'Eduardo\'s blog',
      allowedOrigins: ['eduardoboucas.com']
    },
    fields: {
      name: 'Eduardo Bouças',
      email: 'mail@eduardoboucas.com'
    },
    options: {
      origin: 'https://eduardoboucas.com'
    } 
  }

  test('builds an email message from the template, replacing the placeholders with the data provided', () => {
    const notification = new Notification(mockMailAgent)
    const message = notification._buildMessage(mockData.fields, mockData.options, mockData.data)

    expect(message.includes('Eduardo&#39;s blog')).toBe(true)
    expect(message.includes(mockData.options.origin)).toBe(true)
  })

  test('sends an email through the mail agent', () => {
    const notification = new Notification(mockMailAgent)
    const message = notification._buildMessage(mockData.fields, mockData.options, mockData.data)
    const recipient = 'john.doe@foobar.com'
    
    notification.send(
      recipient,
      mockData.fields,
      mockData.options,
      mockData.data
    )

    expect(mockSendFn.mock.calls.length).toBe(1)
    expect(mockSendFn.mock.calls[0][0]).toEqual({
      from: `Staticman <${config.get('email.fromAddress')}>`,
      to: recipient,
      subject: `New reply on "${mockData.data.siteName}"`,
      html: message
    })
  })
})


test.each([
  'https://unlisted.example.invalid/article',
  'https://eduardoboucas.com.invalid/article',
  'https://eduardoboucas.com/"quoted',
  '//eduardoboucas.com/article',
  'javascript:invalid'
])('omits a notification link outside the approved destination policy', origin => {
  const html = new Notification(mockMailAgent)._buildMessage({}, { origin }, {
    siteName: 'Blog & <News>', allowedOrigins: ['eduardoboucas.com']
  })
  expect(html).not.toContain('Click here</a> to see it')
  expect(html).toContain('Blog &amp; &lt;News&gt;')
  expect(html).toContain('%mailing_list_unsubscribe_url%')
})

test('escapes ampersands in safe links and omits links without configured destinations', () => {
  const notification = new Notification(mockMailAgent)
  const options = { origin: 'https://eduardoboucas.com/article?x=1&y=2' }
  expect(notification._buildMessage({}, options, { allowedOrigins: ['eduardoboucas.com'] })).toContain('href="https://eduardoboucas.com/article?x=1&amp;y=2"')
  expect(notification._buildMessage({}, options, {})).not.toContain('Click here</a> to see it')
})

test('uses only a trusted opaque delivery ID as Mailgun reconciliation metadata', () => {
  const notification = new Notification(mockMailAgent)
  const deliveryId = 'a'.repeat(64)
  notification.send('thread@example.invalid', {}, {}, {deliveryId})
  expect(mockSendFn.mock.calls[0][0]['v:stasiekman_delivery_id']).toBe(deliveryId)
  notification.send('thread@example.invalid', {}, {}, {deliveryId: 'not-a-digest'})
  expect(mockSendFn.mock.calls[1][0]['v:stasiekman_delivery_id']).toBeUndefined()
})

test('selects only the operator-controlled site sender, with the instance fallback', async () => {
  mockSendFn.mockImplementation((data, callback) => callback(null, {}))
  const notification = new Notification(mockMailAgent)
  await notification.send('thread@example.invalid', {}, { fromAddress: 'request@example.invalid' }, { fromAddress: 'authorised@example.invalid' })
  expect(mockSendFn.mock.calls[0][0].from).toBe('Staticman <authorised@example.invalid>')
  await notification.send('thread@example.invalid', {}, { fromAddress: 'request@example.invalid' }, { fromAddress: null })
  expect(mockSendFn.mock.calls[1][0].from).toBe(`Staticman <${config.get('email.fromAddress')}>`)
})

test.each(['a@example.invalid\r\nX-Test: value', 'Display Name <a@example.invalid>', 'a@example.invalid,b@example.invalid', 'bad@@example.invalid'])('rejects invalid sender before calling the SDK', async fromAddress => {
  await expect(new Notification(mockMailAgent).send('thread@example.invalid', {}, {}, { fromAddress })).rejects.toThrow('Invalid notification sender address')
  expect(mockSendFn).not.toHaveBeenCalled()
})
