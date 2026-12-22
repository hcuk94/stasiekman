# Running on Docker

Stasiekman is designed to run on infrastructure you control; see the README for configuration, Docker Compose (recommended), standalone Docker and plain Node options. No vendor-specific orchestration service is required. The image runs as the unprivileged `node` user, builds from the lockfile, and excludes keys and runtime configuration.

For a separate development instance, create `config.development.json` using synthetic credentials and run:

```sh
docker compose -f docker-compose.development.yml up --build
```

The development instance is bound to `127.0.0.1:8081`. Run tests directly with `npm ci --ignore-scripts` and `npm test -- --runInBand`. Do not expose this instance or credentials to public traffic. Before production deployment, use a verified release and put TLS and rate limiting in front of the API.
