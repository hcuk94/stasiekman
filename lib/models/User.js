'use strict'

const { assertString } = require('../TypeUtils')

class User {
  /**
   * @param {string} type
   * @param {string} username
   * @param {string} email
   * @param {string} name
   * @param {string=""} avatarUrl
   * @param {string=""} bio
   * @param {string=""} siteUrl
   * @param {string=""} organisation
   */
  constructor (type, username, email, name, avatarUrl = '', bio = '', siteUrl = '', organisation = '') {
    assertString(type, 'Invalid user type')
    assertString(username, 'Invalid user identity')
    if (!username.trim()) throw new TypeError('Invalid user identity')

    // Profile attributes can be explicitly null or absent (for example,
    // email when a privacy setting is enabled). Keep identity mandatory.
    email = email == null ? '' : email
    name = name == null ? '' : name
    avatarUrl = avatarUrl == null ? '' : avatarUrl
    bio = bio == null ? '' : bio
    siteUrl = siteUrl == null ? '' : siteUrl
    organisation = organisation == null ? '' : organisation
    assertString(email, 'Invalid user email')
    assertString(name, 'Invalid user name')
    assertString(avatarUrl, 'Invalid user avatar')
    assertString(bio, 'Invalid user bio')
    assertString(siteUrl, 'Invalid user website')
    assertString(organisation, 'Invalid user organisation')

    this.type = type
    this.username = username
    this.email = email
    this.name = name
    this.avatarUrl = avatarUrl
    this.bio = bio
    this.siteUrl = siteUrl
    this.organisation = organisation
  }
}

module.exports = User
