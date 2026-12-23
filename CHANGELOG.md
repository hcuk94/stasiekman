# Changelog

## Unreleased

- Experimental notifications continue to deliver to existing subscribers but no longer enroll new subscribers from entry forms pending verified consent support.

- Honor per-site notification sender settings and add fixed US/EU Mailgun region selection with configuration validation.
- Return 4xx for deterministic entry validation and authentication request errors while preserving existing JSON error codes, approved redirects, provider 5xx and legacy spam behavior.

- Validate Node.js 24 and 26 LTS in CI and use the patched Node.js 26.15.1 Docker base. Node 24 remains supported for native deployments.

- Update UUID and Markdown table generation with CommonJS runtime smoke tests and a narrowly scoped Jest 29 ESM transform. Keep the development and production dependency audits clean.
- Protect existing YAML parsing and generated slug behavior with compatibility fixtures before major-format upgrades.

## v0.1.1 (security and maintenance, GitHub App scope)

- Restrict form redirects and notification links to explicit approved site destinations; return normal JSON responses when a destination is missing or unapproved. Escape rendered notification/preview markup and persist only the minimum necessary moderation notification metadata.
- Operators who used earlier authenticated moderated-notification configurations should review historical PR metadata, revoke affected credentials and remove any sensitive persisted metadata. Notification and external OAuth integrations remain experimental.
- Validate entries consistently (required null/empty fields, undeclared fields), preserve preview formatting and avoid same-timestamp collision in the sample filename.
- Harden provider error handling, nullable review data, identity normalization, branch recovery and reCAPTCHA verification. Bound notification retries and suppress duplicate deliveries within a single process; durable cross-restart/multi-replica deduplication remains unsupported.
- Upgrade CI actions and the test-only front-matter dependency; keep Node.js 24 LTS and existing runtime dependency behavior.
- Public automated regression tests, Docker build and production npm audit pass, plus isolated real GitHub App direct and moderated workflows with exact cleanup. Validate your own public ingress, Akismet and site configuration as before. No npm or container registry publication.

## v0.1.0 (stable, GitHub App scope)

- First stable release for anonymous GitHub App v2/v3 direct submissions and moderated pull requests with signed callbacks.
- Require authentication on both entry API versions when either site authentication flag is enabled; preserve each version's original token fields and anonymous behavior when neither requires authentication.
- Enforce exact site browser origin policy in addition to server policy; preserve native origin-less requests and reject disallowed origins.
- Real isolated GitHub App integration covers direct writes, cross-version rejection, legitimate origin, moderation close/merge, locally signed callback and exact fixture cleanup. Public CI includes lint, unit and acceptance tests, Docker and production dependency audit.
- Validate your own public webhook delivery and Akismet setup in staging. GitLab, external OAuth sign-in, Mailgun notifications and legacy token/v1 modes remain experimental/unvalidated for production. No package or container registry publication.

## v0.1.0-rc.1 (prerelease)

- Independent MIT fork of Staticman with original licence and history preserved.
- Node.js 24 LTS, reproducible npm lockfile, non-root Docker build, vendor-neutral deployment and migration documentation.
- Updated GitHub/GitLab REST clients, OAuth transport, Akismet checks and Mailgun adapter; repository-scoped GitHub App tokens and bounded HTTPS operations.
- Request validation, rate limiting, explicit origin and trusted-proxy configuration, sanitized errors, signed GitHub moderation callbacks and branch cleanup.
- GitHub-focused verification: real v2/v3 direct writes, YAML/MD5 transformation, required-auth/field rejection, moderated PR creation/close/merge and locally signed callback cleanup.
- Previous development baseline passed hosted staging acceptance/rendering, cleanup and Akismet spam rejection; current candidate includes synthetic regression coverage.

**Limitations:** GitLab, successful external OAuth and Mailgun real-provider integrations are unverified; public webhook delivery needs operator staging validation. This is not a stable release. No registry images or npm package are published.
