# Stasiekman

An independent, MIT-licensed fork of [Staticman](https://github.com/eduardoboucas/staticman), originally created by Eduardo Bouças and its contributors. It accepts form submissions and writes YAML, JSON or front matter files into Git-backed websites. You keep your existing static site, comments, repository and publishing workflow; no comment database is required.

**Stable GitHub App release scope.** Supported use is anonymous GitHub App v2/v3 submissions, direct commits and moderated pull requests with signed callbacks. Validate actual public webhook delivery and your own site configuration in staging before going live. Other provider, legacy token, external OAuth and notification modes remain experimental, not supported for production. The original MIT licence and commit history are preserved. No npm package or registry image is published.

## Deploy on your own infrastructure

For initial staging validation and deployment, use any of the following options. Docker Compose is recommended because it keeps runtime configuration and restart behavior explicit. All examples use an isolated instance and bind port 8080 to loopback; publish through your own HTTPS reverse proxy only when ready.

1. Choose a reviewed stable tag from the [release list](https://github.com/hcuk94/stasiekman/releases), then clone that tag (replace `VERSION` with its exact tag): `git clone --branch VERSION --depth 1 https://github.com/hcuk94/stasiekman.git` and `cd stasiekman`. Upgrade to the latest supported stable security fix before exposing the service.
2. Copy `config.sample.json` to `config.production.json` (not tracked by Git). Set `port` to 3000; provide a dedicated RSA private key in PEM format as the JSON `rsaPrivateKey` value, escaping line breaks as `\n`. Generate an operator-owned key with `openssl genrsa -traditional -out staticman_key 3072`; retain it securely and never commit it. With OpenSSL 1.1, omit `-traditional` (traditional RSA format is the default). Do not replace an existing deployment's encryption key until all encrypted site configuration has been migrated.
3. Select a Git provider and use a narrowly scoped bot credential; do not reuse a personal or administrative token. For GitHub v2 and v3, the verified configuration uses `githubAppID` (as a string) and `githubPrivateKey` from a GitHub App installed only in relevant repositories, with Contents write, Metadata read and Pull Requests write if moderation is enabled. Do not also supply the legacy `githubToken` for this App path. Legacy token and GitLab modes remain previews. Supply the required Git provider settings only. Add Akismet configuration if the site enables spam filtering. Mailgun subscriptions remain an unverified preview. GitLab moderation with notifications enabled is unsupported because no GitLab merge callback exists; use moderation without notifications or direct writes in a test installation. Set `githubWebhookSecret` if using GitHub moderation webhooks. Credentials can alternatively be injected through the environment variables defined in `config.js`.
4. Keep server configuration readable by the container service user (UID 1000 in the official image), not world-readable, and mount it read-only. If running without Docker, restrict file permissions to the service account.

### Docker Compose (recommended)

```sh
docker compose build
docker compose up -d
docker compose logs -f stasiekman
```

### Standalone Docker

```sh
docker build -t stasiekman:local .
docker run -d --name stasiekman --restart unless-stopped \
  -p 127.0.0.1:8080:3000 \
  --mount type=bind,src="$(pwd)/config.production.json",dst=/app/config.production.json,readonly \
  stasiekman:local
```

### Plain Node.js/npm

Install a current security-patched Node.js LTS release: Node.js 24 or Node.js 26.15.1 and later in the 26.x line, with npm 11 or later. The default Docker image uses Node.js 26.15.1; CI runs both supported Node.js LTS major versions. Use an unprivileged service account, set `PORT=3000` if not provided in the config, and use a supervisor (for example systemd) to restart the application if necessary.

```sh
npm ci --omit=dev --ignore-scripts
NODE_ENV=production npm start
```

For the plain Node process, restrict access to the listening port using host networking/firewall configuration. In every deployment, configure your reverse proxy to terminate TLS, cap request sizes, rate-limit abuse and forward only intended requests. Set `ALLOWED_ORIGINS` (or `allowedOrigins`) to a comma-separated list of exact scheme/host/port origins, for example `https://example.org,https://staging.example.org`, to reject other browser origins. The default `*` preserves legacy cross-origin behavior; origin-less native requests are still accepted, so CORS is not authentication. Site-level `allowedOrigins` further restricts a supplied browser Origin: exact hostname (any HTTP(S) scheme and port), exact host with port, or exact scheme/host/port origin are accepted; no suffix/wildcard matching. An empty site list leaves the server policy unchanged for incoming browser Origin. Outbound `options.redirect`, `options.redirectError` and notification links require explicit site-approved destinations. HTTPS is preferred; explicitly list non-local HTTP origins and non-default ports if needed. Unapproved destinations are omitted and form submissions receive the normal JSON response. An empty list never permits an outbound link. If either `githubAuth.required` or `auth.required` is true, both v2 and v3 require authentication; each uses its original token fields. Set `TRUST_PROXY` (or `trustProxy`) to only the IPs/subnets of your actual trusted reverse proxies if you need forwarded client IPs for rate limiting and Akismet. Leave unset for direct connections; do not trust arbitrary forwarding headers. Enable comment moderation or anti-spam where appropriate. Keep upstream credentials separate from encryption and webhook credentials.

## Existing sites and API compatibility

- Current v2 form submissions retain `POST /v2/entry/{owner}/{repository}/{branch}/{property}`.
- v3 supports `POST /v3/entry/{service}/{owner}/{repository}/{branch}/{property}`, where service is `github` or `gitlab`.
- Site config remains `staticman.yml` (see `staticman.sample.yml`). Existing moderation, formatting, path templates, transforms and spam filters are retained subject to release-specific tests. Submitted comments already committed in your repository are not changed.
- A GitHub moderation webhook must use a per-instance shared secret and SHA-256 signatures; processing is disabled without `GITHUB_WEBHOOK_SECRET`. See [migration notes](docs/modernization.md).
- Moderation branch recovery deletes only an operation-owned generated branch after a definite upstream rejection and a review lookup that confirms no associated review. Ambiguous outcomes (such as transport timeouts) or unverifiable cleanup retain the branch for operator reconciliation.
- When upgrading earlier versions, operators who enabled authenticated moderated notifications should review historical moderation PR metadata for persisted sensitive options, revoke any affected provider OAuth credentials and remove the exposed metadata; deletion alone does not revoke credentials. Experimental notification integrations should remain disabled for production.
- Experimental Mailgun configuration supports the instance settings `email.fromAddress` (`EMAIL_FROM`) and `email.region` (`EMAIL_REGION`, `us` by default or `eu`). Override them for an individual site with `notifications.fromAddress` (one authorised bare email address) or `notifications.region`. Omission inherits the instance setting. Only the fixed Mailgun US/EU API endpoints are supported; arbitrary URLs are not accepted. These options are read from site/instance configuration, never submission parameters. Real Mailgun account integration remains experimental.
- Entry validation errors such as missing required fields, undeclared fields and branch mismatches return HTTP 400; missing/invalid required auth tokens return 401, and denied origins return 403. The existing safe JSON error codes, approved redirects and legacy `IS_SPAM` status are retained. Provider outages and invalid operator configuration still return HTTP 5xx.
- Experimental notifications send replies to existing confirmed subscribers. Entry requests do not enroll subscribers automatically; a site's operator must manage verified opt-ins separately through Mailgun. Remove or disable any form subscription control until a verified consent flow is available.
- Notification redeliveries are deduplicated by default in a bounded process-local cache (up to 24 hours). Experimental deployments can additionally opt into a [durable notification ledger](docs/notification-ledger.md) that survives restarts and coordinates replicas sharing a private local filesystem. Unknown provider outcomes require explicit operator reconciliation, not automatic resend. Exactly-once delivery is not guaranteed.

For a migration, keep the old deployment and keys available, deploy the release to an isolated address, use a test repository/staging branch, verify a valid submission produces the intended data file and authentication, spam rejection, failure handling, and moderation work; then update your reverse proxy or form endpoint. Never test against production with an unverified build.

## Verification and limitations

| Mode | Evidence / status |
| --- | --- |
| GitHub App v2/v3 anonymous direct writes | Real isolated repository integration passed, including YAML, MD5 email transformation and timestamps; test files removed. |
| Required authentication and required fields | Missing credentials/fields rejected in real GitHub App integration. Cross-version authentication policy and site origin restrictions passed regression and isolated integration tests. Successful external OAuth sign-in is not yet validated. |
| GitHub moderation | Real v2 PR closure and v3 PR merge, local SHA-256 signed callback, branch deletion and exact fixture cleanup passed. Public webhook delivery must be validated on your own staging instance. |
| Akismet | Real hosted staging submission and documented spam rejection verified on the preceding development baseline; current release retains synthetic fail-closed contract regression tests. Retest with your own staging configuration. |
| GitLab, successful external OAuth, Mailgun notifications | Mock contract coverage only; not validated for production. |
| Legacy token and v1 paths | Compatibility paths retained, not release-validated. |

Zero known npm audit findings were observed during release preparation; this is not a guarantee of security. See [SECURITY.md](SECURITY.md). Stable support is limited to the GitHub App workflows described above.

## Development and contribution

```sh
npm ci --ignore-scripts
npm test -- --runInBand
npm audit --omit=dev
```

Use synthetic test configuration and mocked provider APIs. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). No proprietary hosting platform is required.
