# Durable notification idempotency (design, not implemented)

The current webhook handler uses a bounded, process-local deduplication cache keyed by repository, review ID, closure timestamp and merge state. It suppresses repeat mail while the same process retains that key. It does **not** guarantee delivery only once after restarts or across replicas. Mailgun notification integrations remain experimental. No new persistence, repository writes or provider claims are enabled by this document.

## Candidate durable claim

Consider an operator-selected durable store, or an opt-in repository-backed claim using an atomic GitHub ref creation. The latter must use a dedicated namespace and a unique ref name derived from the event identity (repository, review ID, closure timestamp, merged state). A ref that already exists means another eligible worker won the claim; an ambiguous create must be reconciled before sending. Git-backed state transitions need a compare-and-swap or another proven atomic mechanism; simply checking whether a ref exists and then writing it is insufficient.

The storage interface needs an atomic acquire with ownership/fencing semantics, a durable status transition, and a bounded retention/reconciliation policy. Proposed states:

- Claimed: an eligible worker owns the attempt, with a lease, timestamps and an attempt identifier.
- Sent: the provider definitively acknowledged acceptance.
- Cleanup-pending: any associated cleanup failed and can be retried without independently resending mail.

A reconciler must handle definite provider rejection, expired or ambiguous claims and partial cleanup. Retries should be visible to operators; TTL expiry must not automatically cause mail to be resent if its acceptance is unknown. A reopened review or stale closure event must not revive an old notification or cause a new claim for the wrong closure. Keep only the minimum event identity and operational state, with no message content, email address, credentials, tokens, or secrets in the key or state.

## The delivery trade-off

An atomic claim protects against two workers independently beginning the same attempt. It does not make the mail send atomic with that state transition. Mailgun's acceptance of the message may be followed by a crash before the worker durably records acceptance. Conversely, a provider timeout may leave acceptance unknown. A verified atomic provider-side idempotent-send contract is not established here.

Without such a contract the operator must choose and document how ambiguous attempts are reconciled: favour at-most-once attempts (risk dropping a notification) or at-least-once attempts (risk duplicates). Provide safe, user-visible manual reconciliation or retry where appropriate. Never promise exactly-once delivery from an atomic claim alone.

## Validation before opt-in

A durable implementation needs isolated, synthetic regression tests for:

- competing replicas atomically claiming the same event;
- process restarts before the send and after provider acceptance but before durable completion;
- ambiguous timeouts, definitive rejections and retry policy;
- cleanup failure, retry, lease expiry and reconciliation without resending unrelated messages;
- reopened reviews, stale closure events and new legitimate closures;
- retention, minimum permissions, and isolation between repositories.

Issue [#16](https://github.com/hcuk94/stasiekman/issues/16) remains open pending an explicit operator opt-in, a documented storage/retention/retry policy and these tests. The current process-local mitigation remains the default.
