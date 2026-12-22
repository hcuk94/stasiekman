# Contributing to Stasiekman

This MIT-licensed fork builds on Staticman by Eduardo Bouças and its contributors. Keep the upstream attribution intact. Contributions, tests and documentation are welcome.

- Open an issue for significant changes; do not post credentials or vulnerability details publicly. See SECURITY.md for private reporting.
- Branch from `master`; submit a pull request with tests and explain compatibility or migration impacts.
- Use Node.js 24 LTS, `npm ci --ignore-scripts`, `npm test -- --runInBand`, and `npm audit --omit=dev`. Prefer small, focused patches, and do not add unnecessary dependencies.
- Test with mock APIs and synthetic data or your own disposable test repository; never use production credentials in CI.
- CI must pass relevant tests, container build and the runtime security gate before a supported release is made. Do not publish a release or imply compatibility for an unverified provider workflow.
