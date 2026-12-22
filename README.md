# Stasiekman

An independent, MIT-licensed fork of [Staticman](https://github.com/eduardoboucas/staticman), originally created by Eduardo Bouças and its contributors. It accepts form submissions and writes YAML, JSON or front matter files into Git-backed websites. You keep your existing static site, comments, repository and publishing workflow; no comment database is required.

**Development preview only.** This repository is working towards a supported release. Do not expose the service to the Internet or supply live credentials until the release-specific security and integration verification is complete. The original licence and commit history are preserved. No production image is published yet.

## Deploy on your own infrastructure

Once a supported release is available, use any of the following options. Docker Compose is recommended because it keeps runtime configuration and restart behavior explicit. All examples use an isolated instance and bind port 8080 to loopback; publish through your own HTTPS reverse proxy only when ready.

1. Clone this repository and select a verified release or commit.
2. Copy `config.sample.json` to `config.production.json` (not tracked by Git). Set `port` to 3000; provide a dedicated RSA private key in PEM format as the JSON `rsaPrivateKey` value, escaping line breaks as `\n`. Generate an operator-owned key with `openssl genrsa -traditional -out staticman_key 3072`; retain it securely and never commit it. Do not replace an existing deployment's encryption key until all encrypted site configuration has been migrated.
3. Select a Git provider and use a narrowly scoped bot credential; do not reuse a personal or administrative token. For GitHub v3, supply `githubAppID` (as a string) and `githubPrivateKey` from a GitHub App installed only in relevant repositories. For legacy v1/v2, use a dedicated `githubToken`; for GitLab use a limited `gitlabToken`. Supply the required Git provider settings only. Add Akismet configuration if the site enables spam filtering, and Mailgun settings if it enables subscriptions. Set `githubWebhookSecret` if using GitHub moderation webhooks. Credentials can alternatively be injected through the environment variables defined in `config.js`.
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

Install Node.js 24 LTS and npm 11 or later. Use an unprivileged service account, set `PORT=3000` if not provided in the config, and use a supervisor (for example systemd) to restart the application if necessary.

```sh
npm ci --omit=dev --ignore-scripts
NODE_ENV=production npm start
```

For the plain Node process, restrict access to the listening port using host networking/firewall configuration. In every deployment, configure your reverse proxy to terminate TLS, cap request sizes, rate-limit abuse and forward only intended requests. Set `ALLOWED_ORIGINS` (or `allowedOrigins`) to a comma-separated list of exact scheme/host/port origins, for example `https://example.org,https://staging.example.org`, to reject other browser origins. The default `*` preserves legacy cross-origin behavior; origin-less native requests are still accepted, so CORS is not authentication. Set `TRUST_PROXY` (or `trustProxy`) to only the IPs/subnets of your actual trusted reverse proxies if you need forwarded client IPs for rate limiting and Akismet. Leave unset for direct connections; do not trust arbitrary forwarding headers. Enable comment moderation or anti-spam where appropriate. Keep upstream credentials separate from encryption and webhook credentials.

## Existing sites and API compatibility

- Current v2 form submissions retain `POST /v2/entry/{owner}/{repository}/{branch}/{property}`.
- v3 supports `POST /v3/entry/{service}/{owner}/{repository}/{branch}/{property}`, where service is `github` or `gitlab`.
- Site config remains `staticman.yml` (see `staticman.sample.yml`). Existing moderation, formatting, path templates, transforms and spam filters are retained subject to release-specific tests. Submitted comments already committed in your repository are not changed.
- A GitHub moderation webhook must use a per-instance shared secret and SHA-256 signatures; processing is disabled without `GITHUB_WEBHOOK_SECRET`. See [migration notes](docs/modernization.md).

For a migration, keep the old deployment and keys available, deploy the candidate to an isolated address, use a test repository/staging branch, verify a valid submission produces the intended data file and authentication, spam rejection, failure handling, and moderation work; then update your reverse proxy or form endpoint. Never test against production with an unverified build.

## Development and contribution

```sh
npm ci --ignore-scripts
npm test -- --runInBand
npm audit --omit=dev
```

Use synthetic test configuration and mocked provider APIs. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). No proprietary hosting platform is required.
