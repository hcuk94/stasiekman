'use strict'

// Outbound links must be explicitly authorized by the site's own configuration.
// Browser-Origin policy is deliberately not reused: an absent allowlist is
// compatible for inbound requests, but must never authorize outbound redirects.
function safeSiteUrl (value, allowlist) {
  if (typeof value !== 'string' || !Array.isArray(allowlist) || !allowlist.length ||
    !/^https?:\/\//i.test(value) || /[\\<>"]/.test(value) ||
    Array.from(value).some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return null
  let url
  try {
    url = new URL(value)
  } catch (err) {
    return null
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const approved = allowlist.some(item => {
    if (typeof item !== 'string') return false
    const allowed = item.trim().toLowerCase()
    if (allowed === url.origin.toLowerCase()) return true
    if (url.protocol !== 'https:' && !local) return false
    return allowed === url.host.toLowerCase() ||
      (local && allowed === url.hostname.toLowerCase())
  })
  return approved ? url.href : null
}

function escapeHtml (value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char])
}

module.exports = { safeSiteUrl, escapeHtml }
