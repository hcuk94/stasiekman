# Modernization in development

No supported release has been published. The Node 24 branch retains the existing entry URL patterns and Git-stored comments, but must pass the production dependency audit and provider integration tests before a deployment should be considered. Use only test repositories and test authentication credentials for evaluation.

The deprecated Universal Analytics (UA) integration has been retired. Existing `UA_TRACKING_ID` remains accepted but has no effect. The unused legacy Slack logger no longer performs network calls. Akismet checks use the current HTTPS comment-check endpoint and fail closed on errors. OAuth token exchange sends credentials in the POST form rather than URL query parameters; HTTPS is required.

The Docker image runs as the unprivileged `node` user and excludes dotenv/config/private-key material. Supply runtime configuration via environment variables or read-only mounted, operator-managed files. No dependency installation occurs at startup.

GitHub and GitLab requests now use bounded HTTPS REST clients, and GitHub App installation tokens are restricted to the current repository. Mailgun notification support uses the maintained SDK. For GitHub webhooks, set `GITHUB_WEBHOOK_SECRET` to the shared webhook secret; webhook processing is disabled without it. Only valid SHA-256 signed payloads are processed. Remaining work includes reviewing public entry boundaries, preserving API compatibility, and demonstrating sandbox/staging end-to-end writes before a release.
