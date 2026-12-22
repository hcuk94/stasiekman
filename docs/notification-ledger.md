# Experimental moderated notification delivery ledger

The default notification handling uses a bounded process-local cache. It ignores irrelevant/unmerged closure events, coalesces concurrent duplicate deliveries and can retry branch cleanup without sending acknowledged mail again within that cache's retention window. This cache cannot protect against process restarts, eviction or distinct replicas.

For experimental GitHub moderated notifications, optionally configure `notificationLedgerPath` (environment variable `NOTIFICATION_LEDGER_PATH`) to a preexisting absolute directory private to the service UID, e.g. `/var/lib/stasiekman-notifications`. This does not require new provider permissions or a database. It does not change direct, non-moderated entry notifications. The feature is opt-in; Mailgun integrations are still mock-tested rather than production-validated.

## Storage and deployment

1. Provision a persistent private directory owned by the actual Stasiekman service UID, mode 0700. Do not put it in a Git checkout, ephemeral container filesystem, or world/group-readable directory. Do not enable the feature on a filesystem where atomic directory creation and durable directory fsync are not guaranteed.
2. For Docker, mount that directory read-write at an absolute path such as `/var/lib/stasiekman-notifications` and configure `NOTIFICATION_LEDGER_PATH=/var/lib/stasiekman-notifications`. Keep the application's normal secret configuration read-only. For Compose, add that key to the service environment and add the separate durable directory bind mount to the service's volumes. The default image runs as UID 1000; match actual host/container ownership.
3. Run all replicas of this deployment with the same ledger directory on **one local POSIX filesystem** and under the same service UID. Separate directories or separate hosts do not coordinate; do not assume network filesystems (including NFS) or distributed volumes implement the required guarantees. Use one replica or a separately designed distributed store in that case.
4. Monitor directory capacity/inodes/backups. Each processed merged PR creates one small claim directory and empty acknowledgement file. Claims are intentionally never expired automatically: old event redeliveries and ambiguous results are not safe to replay just because time elapsed. Do not discard or roll back the ledger while redelivery is possible. A storage failure fails the webhook rather than silently bypassing protection. Before enabling, reconcile any historical outstanding events; previously delivered events cannot be inferred from a newly empty ledger.

## Semantics

A signed eligible GitHub merged pull-request event is identified by a versioned SHA-256 hash of the repository ID and PR number (a PR can merge at most once). Legacy payloads lacking an ID use the normalized owner/repository name; those cannot deduplicate across repository renames. The ledger stores only that opaque hash and a marker, no addresses, messages, credentials or request options.

An atomic directory creation claims the event. The claim is synced to disk before processing, and a successful provider queue acknowledgement (or normal no-notification result) is recorded durably. Parallel processes encountering an in-flight claim fail the webhook and can retry later; they never send a competing notification. A recorded acknowledgement lets later deliveries retry branch cleanup independently, even after restart.

Pre-send failures such as a failed list lookup and explicit Mailgun request-rejection statuses (400, 401, 403, 404, 420, 429) release the claim for retry. A transport failure, timeout, 5xx, or process death before recording acknowledgement **retains the claim** and fails the webhook on retries. This is conservative at-most-one automatic send invocation when outcome is unknown, not exactly-once delivery. An ambiguous attempt may never have reached Mailgun; the log and failed webhook make that uncertainty visible for reconciliation. An HTTP success from Mailgun confirms queue acceptance, not final recipient delivery.

Mailgun's [send operation](https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages) does not document a message-send idempotency key. Stasiekman adds the opaque `stasiekman_delivery_id` user variable for correlation in provider events; it is not a provider-side deduplication control. See the [Mailgun response-code definitions](https://documentation.mailgun.com/docs/mailgun/api-reference/api-overview).

## Reconcile a pending/uncertain delivery

The service logs `Notification ledger requires reconciliation: <64-hex-id>` without recording any sensitive request data. The signed webhook fails, and the operation-owned moderation branch is retained until reconciliation. A concurrent in-flight delivery can also produce this log; first allow it to finish and redeliver to see if it has been acknowledged.

If the claim stays pending:

- Stop all instances sharing the ledger before editing it. Locate the exact digest named in the warning under the configured directory. Verify it is a 64-character hex digest, not a path. A directory with the empty `accepted` file is acknowledged; do not alter it.
- Review Mailgun events for the digest in the `stasiekman_delivery_id` user variable. If an accepted event positively establishes queue acceptance, create the empty `accepted` file inside that exact claim directory with owner-only permissions and sync the filesystem before restarting. Redeliver the original signed webhook to retry cleanup only.
- If you can positively establish the request was not sent or was definitely rejected, remove only that exact **empty** claim directory (e.g. with `rmdir`, never recursive deletion), sync the filesystem, restart and redeliver the original event.
- Missing or incomplete provider logs are **not** evidence that mail was never queued. Leave the claim pending where there is no evidence. Only an operator explicitly choosing the risk of a duplicate may clear it for another send. Do not automate this step.

Never expose the directory over HTTP, share its contents with untrusted processes, or change ledger paths between deployments. Treat restoring a stale backup as potentially losing delivery history. These limits are fundamental to independent mail and GitHub transactions; the optional ledger does not claim atomicity with either provider.
