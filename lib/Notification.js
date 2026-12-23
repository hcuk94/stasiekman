'use strict'

const path = require('path')
const config = require(path.join(__dirname, '/../config'))
const { safeSiteUrl, escapeHtml } = require('./SafeSiteUrl')
const { validateFromAddress } = require('./NotificationSettings')

const Notification = function (mailAgent) {
  this.mailAgent = mailAgent
}

Notification.prototype._buildMessage = function (fields, options, data) {
  const origin = safeSiteUrl(options && options.origin, data.allowedOrigins)
  return `
  <html>
    <body>
      Dear human,<br>
      <br>
      Someone replied to a comment you subscribed to${data.siteName ? ` on <strong>${escapeHtml(data.siteName)}</strong>` : ''}.<br>
      <br>
      ${origin ? `<a href="${escapeHtml(origin)}">Click here</a> to see it.` : ''} If you do not wish to receive any further notifications for this thread, <a href="%mailing_list_unsubscribe_url%">click here</a>.<br>
      <br>
      #ftw,<br>
      -- <a href="https://staticman.net">Staticman</a>
    </body>
  </html>
  `
}

Notification.prototype.send = function (to, fields, options, data) {
  const subject = data.siteName ? `New reply on "${data.siteName}"` : 'New reply'

  const fromAddress = data.fromAddress ?? config.get('email.fromAddress')
  // Only the operator-controlled site/instance setting is accepted.
  try {
    validateFromAddress(fromAddress)
  } catch (err) {
    return Promise.reject(err)
  }

  const message = {
    from: `Staticman <${fromAddress}>`,
    to,
    subject,
    html: this._buildMessage(fields, options, data)
  }
  // Opaque operation ID for operator reconciliation in Mailgun events.
  // This is correlation metadata, not a provider idempotency key.
  if (typeof data.deliveryId === 'string' && /^[a-f0-9]{64}$/.test(data.deliveryId)) {
    message['v:stasiekman_delivery_id'] = data.deliveryId
  }

  return new Promise((resolve, reject) => {
    this.mailAgent.messages().send(message, (err, res) => {
      if (err) {
        return reject(err)
      }

      return resolve(res)
    })
  })
}

module.exports = Notification
