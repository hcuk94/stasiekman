const SiteConfig = require('../../../siteConfig')
const config = require('../../../config')
const { validateFromAddress } = require('../../../lib/NotificationSettings')

test('site sender and region default to the instance and accept explicit overrides', () => {
  const rsa = { decrypt: value => value }
  const inherited = SiteConfig({}, rsa)
  expect(inherited.get('notifications.fromAddress')).toBeNull()
  expect(inherited.get('notifications.region')).toBeNull()
  expect(config.get('email.region')).toBe('us')
  const site = SiteConfig({ notifications: { fromAddress: 'comments+site@example.invalid', region: 'eu' } }, rsa)
  expect(site.get('notifications.fromAddress')).toBe('comments+site@example.invalid')
  expect(site.get('notifications.region')).toBe('eu')
})

test.each(['a@example.invalid\r\nX-Test: value', 'a@example.invalid,b@example.invalid'])('rejects invalid configured sender before processing', fromAddress => {
  expect(() => SiteConfig({ notifications: { fromAddress } }, {})).toThrow()
  expect(() => validateFromAddress(fromAddress)).toThrow()
})

test('rejects arbitrary endpoint URLs in site configuration', () => {
  expect(() => SiteConfig({ notifications: { region: 'https://untrusted.example.invalid' } }, {})).toThrow()
})
