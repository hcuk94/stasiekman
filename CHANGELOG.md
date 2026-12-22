# Changelog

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
