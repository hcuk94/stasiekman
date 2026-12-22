'use strict'

const postForm = require('./HttpForm')

module.exports.client = ({ apiKey, blog }) => ({
  checkSpam (fields, callback) {
    postForm('https://rest.akismet.com/1.1/comment-check', Object.assign({}, fields, {
      api_key: apiKey,
      blog
    }), 'text/plain').then(value => {
      const verdict = value.trim()
      if (verdict !== 'true' && verdict !== 'false') throw new Error('Invalid Akismet response')
      return verdict === 'true'
    }).then(verdict => callback(null, verdict), err => callback(err))
  }
})
