# Changelog

## Unreleased

- Reject missing, blank or null required submission fields; discard undeclared empty form controls without rejecting otherwise valid legacy submissions.
- Normalize nullable provider review descriptions and user profile fields, classify GitHub write conflicts with sanitized diagnostics, and paginate bounded GitHub invitation lookups.
- Generate unique default sample filenames without changing user-configured paths; preserve literal replacement values, zero and false during placeholder expansion. Support front matter transform lists and empty optional content, and escape multiline and pipe-containing data in moderation previews.
- Enrol notifications only after a successful write or review; preserve raw subscriber email, and fail before writing if GitLab moderation is combined with unsupported notifications.
- Replace reCAPTCHA verification with a bounded, fail-closed HTTPS adapter; handle Mailgun duplicate membership versus provider failures; reconcile owned orphan branches after definite provider rejection when no review exists. Deduplicate moderation notifications within a process, including repository, pull request, closure time and merge state; skip mail for stale closure events. Persistent deduplication across restarts or replicas remains outstanding (see [notification idempotency design](docs/notification-idempotency.md)).
- Update UUID and markdown-table and adopt Jest 30's Node 24 ESM test bridge, preserving the CommonJS application and UUID v1 format. Add regression fixtures for existing YAML configuration and slug generation behavior; keep js-yaml and slug at their current compatible versions pending unchanged compatibility fixture results or an explicit, opt-in migration/deprecation.

- Pin the official checkout and setup-node v7 Actions releases in CI, and refresh the development front-matter parser.

These changes are development work only; the v0.1.0 release is unchanged. GitLab, external OAuth, Mailgun and legacy token/v1 modes remain experimental and require provider validation before production use.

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
