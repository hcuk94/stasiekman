'use strict'

// Accept a single bare mailbox, not a display name or recipient list.
// Restrict header delimiters/control characters even in trusted site config.
function validateFromAddress (value) {
  if (typeof value !== 'string' || value.length > 254 || Array.from(value).some(char => char.charCodeAt(0) < 33 || char.charCodeAt(0) > 126)) {
    throw new Error('Invalid notification sender address')
  }
  const parts = value.split('@')
  if (parts.length !== 2) throw new Error('Invalid notification sender address')
  const [local, domain] = parts
  const localPart = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/
  const domainLabel = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/
  if (!localPart.test(local) || local.length > 64 || local.startsWith('.') ||
    local.endsWith('.') || local.includes('..') || !domain.split('.').every(label => domainLabel.test(label))) {
    throw new Error('Invalid notification sender address')
  }
}

module.exports = { validateFromAddress }
