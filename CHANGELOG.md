# Changelog

## v0.1.0-rc.1 (prerelease)

- Independent MIT fork of Staticman with original licence and history preserved.
- Node.js 24 LTS, reproducible npm lockfile, non-root Docker build, vendor-neutral deployment and migration documentation.
- Updated GitHub/GitLab REST clients, OAuth transport, Akismet checks and Mailgun adapter; repository-scoped GitHub App tokens and bounded HTTPS operations.
- Request validation, rate limiting, explicit origin and trusted-proxy configuration, sanitized errors, signed GitHub moderation callbacks and branch cleanup.
- GitHub-focused verification: real v2/v3 direct writes, YAML/MD5 transformation, required-auth/field rejection, moderated PR creation/close/merge and locally signed callback cleanup.
- Previous development baseline passed hosted staging acceptance/rendering, cleanup and Akismet spam rejection; current candidate includes synthetic regression coverage.

**Limitations:** GitLab, successful external OAuth and Mailgun real-provider integrations are unverified; public webhook delivery needs operator staging validation. This is not a stable release. No registry images or npm package are published.
