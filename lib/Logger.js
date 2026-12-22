'use strict'

// No runtime logging dependencies; legacy Slack logging was never wired into entry handling.
module.exports = {
  info (data) {
    console.info(data)
  }
}
