'use strict'

const convict = require('convict')
const path = require('path')
const fs = require('fs')
const { validateLedgerPath } = require('./lib/NotificationLedger')
const { validateFromAddress } = require('./lib/NotificationSettings')

const schema = {
  akismet: {
    site: {
      doc: 'URL of an Akismet account used for spam checking.',
      docExample: 'http://yourdomain.com',
      format: String,
      default: null,
      nullable: true,
      env: 'AKISMET_SITE'
    },
    apiKey: {
      doc: 'API key to be used with Akismet.',
      format: String,
      default: null,
      nullable: true,
      env: 'AKISMET_API_KEY'
    }
  },
  analytics: {
    uaTrackingId: {
      doc: 'Universal Analytics account ID.',
      docExample: 'uaTrackingId: "UA-XXXX-XX"',
      format: String,
      default: null,
      nullable: true,
      env: 'UA_TRACKING_ID'
    }
  },
  email: {
    apiKey: {
      doc: 'Mailgun API key to be used for email notifications. Will be overridden by a `notifications.apiKey` parameter in the site config, if one is set.',
      format: String,
      default: null,
      nullable: true,
      env: 'EMAIL_API_KEY'
    },
    domain: {
      doc: 'Domain to be used with Mailgun for email notifications. Will be overridden by a `notifications.domain` parameter in the site config, if one is set.',
      format: String,
      default: 'staticman.net',
      env: 'EMAIL_DOMAIN'
    },
    fromAddress: {
      doc: 'Email address to send notifications from. Will be overridden by a `notifications.fromAddress` parameter in the site config, if one is set.',
      format: validateFromAddress,
      default: 'noreply@staticman.net',
      env: 'EMAIL_FROM'
    },
    region: {
      doc: 'Mailgun API region (us or eu). Can be overridden by notifications.region in the site configuration.',
      format: ['us', 'eu'],
      default: 'us',
      env: 'EMAIL_REGION'
    }
  },
  notificationLedgerPath: {
    doc: 'Optional existing private local POSIX directory for durable moderation notification delivery claims.',
    format: String,
    default: null,
    nullable: true,
    env: 'NOTIFICATION_LEDGER_PATH'
  },
  env: {
    doc: 'The applicaton environment.',
    format: ['production', 'development', 'test'],
    default: 'development',
    env: 'NODE_ENV'
  },
  githubAccessTokenUri: {
    doc: 'URI for the GitHub authentication provider.',
    format: String,
    default: 'https://github.com/login/oauth/access_token',
    env: 'GITHUB_ACCESS_TOKEN_URI'
  },
  githubAppID: {
    doc: 'ID of the GitHub App.',
    format: String,
    default: null,
    nullable: true,
    env: 'GITHUB_APP_ID'
  },
  githubBaseUrl: {
    doc: 'Base URL for the GitHub API.',
    format: String,
    default: 'https://api.github.com',
    env: 'GITHUB_BASE_URL'
  },
  githubPrivateKey: {
    doc: 'Private key for the GitHub App.',
    format: String,
    default: null,
    nullable: true,
    env: 'GITHUB_PRIVATE_KEY'
  },
  githubWebhookSecret: {
    doc: 'Shared secret for validating GitHub webhook signatures. Leave unset to disable webhook processing.',
    format: String,
    default: null,
    nullable: true,
    env: 'GITHUB_WEBHOOK_SECRET'
  },
  githubToken: {
    doc: 'Access token to the GitHub account (legacy)',
    format: String,
    default: null,
    nullable: true,
    env: 'GITHUB_TOKEN'
  },
  gitlabAccessTokenUri: {
    doc: 'URI for the GitLab authentication provider.',
    format: String,
    default: 'https://gitlab.com/oauth/token',
    env: 'GITLAB_ACCESS_TOKEN_URI'
  },
  gitlabBaseUrl: {
    doc: 'Base URL for the GitLab API.',
    format: String,
    default: 'https://gitlab.com',
    env: 'GITLAB_BASE_URL'
  },
  gitlabToken: {
    doc: 'Access token to the GitLab account being used to push files with.',
    format: String,
    default: null,
    nullable: true,
    env: 'GITLAB_TOKEN'
  },
  allowedOrigins: {
    doc: 'Comma-separated exact HTTP(S) origins permitted by browser CORS; * preserves legacy behaviour.',
    format: String,
    default: '*',
    env: 'ALLOWED_ORIGINS'
  },
  trustProxy: {
    doc: 'Explicit trusted reverse-proxy IP addresses or subnets, comma separated. Unset disables forwarding-header trust.',
    format: String,
    default: null,
    nullable: true,
    env: 'TRUST_PROXY'
  },
  port: {
    doc: 'The port to bind the application to.',
    format: 'port',
    default: 3000,
    env: 'PORT'
  },
  rsaPrivateKey: {
    doc: 'RSA private key to encrypt sensitive configuration parameters with.',
    docExample: 'rsaPrivateKey: "-----BEGIN RSA PRIVATE KEY-----\\nkey\\n-----END RSA PRIVATE KEY-----"',
    format: String,
    default: null,
    nullable: true,
    env: 'RSA_PRIVATE_KEY'
  },
  logging: {
    slackWebhook: {
      doc: 'Slack webhook URL to pipe log output to',
      format: String,
      default: null,
      nullable: true,
      env: 'SLACK_WEBHOOK'
    }
  }
}

const config = convict(schema)
const fileName = path.join(__dirname, 'config.' + config.get('env') + '.json')
try {
  if (fs.existsSync(fileName)) config.loadFile(fileName)
  config.validate({ allowed: 'strict' })
  const notificationLedgerPath = config.get('notificationLedgerPath')
  if (notificationLedgerPath !== null) validateLedgerPath(notificationLedgerPath)
  const origins = config.get('allowedOrigins').split(',').map(s => s.trim())
  if (origins[0] !== '*' || origins.length !== 1) {
    if (!origins.every(origin => {
      try {
        const url = new URL(origin)
        return ['https:', 'http:'].includes(url.protocol) && url.origin === origin
      } catch (err) {
        return false
      }
    })) throw new Error('Invalid allowed origins')
  }
  const proxy = config.get('trustProxy')
  if (proxy && !proxy.split(',').every(value => /^(?:[a-f0-9:.]+(?:\/\d{1,3})?|loopback|linklocal|uniquelocal)$/i.test(value.trim()))) {
    throw new Error('Invalid trusted proxy configuration')
  }
} catch (err) {
  // Configuration errors may include secret values; never echo them.
  throw new Error('Invalid Stasiekman configuration')
}

module.exports = config
module.exports.schema = schema
