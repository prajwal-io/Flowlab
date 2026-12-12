# FlowLab engineering review

This release is a local pilot for trusted users on one computer. Keep both services on loopback. Do not expose the current server to the public internet.

## Audit and architecture

| Earlier risk | Implemented control | Boundary |
| --- | --- | --- |
| Shared workflow and run tables | Owner checks on reads, writes, approvals, controls, history, revisions and inbox | One account per workspace, no teams |
| Editable graph executed directly | Immutable saved revisions, optimistic concurrency, separate sandbox and published snapshots | The model tag and inference runtime can change independently |
| Happy path testing | Input boundary and rule tests, real sandbox, branch evidence, truncation and date warnings | No guarantee of factual accuracy or coverage of every path combination |
| No live client boundary | Per-release random key stored as a digest, deduplication, mandatory review before output retrieval | Local inbound HTTP only |
| Unbounded model demand | Daily output reservations, concurrency limits, 10 running or waiting requests per flow | No hardware, monetary or global storage quota |
| No operating view across workflows | Review inbox, live text, logs, request decisions, run snapshots, retry and restore | Owner can self-approve and delete records |

The browser runs the canvas and conversational UI. The Node HTTP server authenticates requests and owns the single SQLite writer. The planner translates natural language to a restricted graph. The graph parser validates schema and topology. The orchestrator dispatches up to three eligible steps per run with four simultaneous runs, tracks parent messages and streams text from local Ollama. The release service evaluates the saved version, reserves output capacity and controls publication. A restart marks running work interrupted. There is no automatic replay that could duplicate a business action.

The sandbox uses the same text engine as a live job. It has no outbound tools, client response or arbitrary code execution. It is a logical mode in one process. Checks cover blank, oversized and multilingual input, connections, condition rules and both route labels. The most recent normal test plus up to 12 recent alternate cases supply observed path coverage. Additional tests require user initiation and consume quota. Complex routers may need hand-written examples. Any saved edit including layout changes creates a new version. Live releases support one input and up to 30 nodes.

## Local client contract

Copy the endpoint and one-time key from the release dialog. Keep the key in the calling process's secret store. Treat responses as untrusted text. Use one unique identifier per business request and reuse that identifier only to retry delivery of the same request.

~~~http
POST /trigger/{workflow-id} HTTP/1.1
Host: localhost:5173
Authorization: Bearer {deployment-key}
Content-Type: application/json
Idempotency-Key: order_20261212_001

{"input":"Summarize the attached order notes. Delivery was moved to Friday."}
~~~

Send 1 to 8,000 characters. The identifier accepts 8 to 80 letters, numbers, underscores or hyphens. A successful submission returns a JSON object containing id. Duplicate identifiers under the same key return the first id, even if you change the body. Poll every few seconds with the same authorization header.

~~~http
GET /trigger/{workflow-id}/{id} HTTP/1.1
Host: localhost:5173
Authorization: Bearer {deployment-key}
~~~

Running and Review are pending states. Only Approved includes output. Rejected, Failed, Interrupted, No output and Stopped require a decision to resubmit. Respond to HTTP 429 by backing off. Check the owner's budget, pending queue and shared 180 trigger requests per minute. A replaced key cannot read earlier jobs. Taking a flow offline immediately revokes its key. A new release needs a new key even when restoring an old version. Do not rotate before clients collect pending results.

## Validation performed

- Node regression suite covering real planning and edits, routing, date warnings, missing model, restart, persistence and logs.
- Release suite covering both additional local models, incomplete coverage, alternate test inputs, invalid keys and input, duplicate deliveries, cross-account access, inbox isolation, approval persistence, rejection, rotation, budget exhaustion and version history.
- Browser checks at 1366 × 800 and 390 × 844 covering signup, default model, budget, imported workflow, sandbox, publication, live Qwen3 generation, HTML-like input rendering as text, approval and version restore. Tests used separate databases. No customer service received test data.

These are targeted functional and access-control checks. Independent security review, accessibility review, load testing and domain accuracy evaluation remain outstanding.

## Before accepting paying customers

1. **Identity and privacy.** Use managed identity with verified email, recovery, MFA, secure HTTPS cookies and member roles. Separate publishers and reviewers where required. Remove legacy browser storage on shared devices. Encrypt stored prompts, notes, chat and outputs as appropriate. Define deletion, retention, consent and backup policies. Local administrators can currently read plaintext data.
2. **Tenant and service security.** Use database-enforced tenant policies, a secret manager, short-lived scoped credentials, redacted audit events, per-client limits and abuse controls. Restrict network egress and isolate worker processes. Review prompt injection, model licensing, model provenance and pinned digests. Keep model-generated text away from privileged actions. Add OAuth connectors only with narrow permissions and explicit action previews.
3. **Reliability.** Move dispatch to a durable queue with transactional job creation, leases, idempotent side effects, bounded retries and dead-letter review. A crash between local writes may require reconciliation. Use managed transactional storage, indexes, migration rollbacks, retention jobs, restore drills and tested failover. SQLite and in-memory scheduling assume one server. Revisions and live records can grow without automated cleanup.
4. **Evaluation and observability.** Establish business-specific assertions, representative regression examples, adversarial cases, model-change revalidation, latency targets, trace redaction, alerting and incident procedures. Add immutable approval and release audit records with distinct actors. Live monitoring currently requires the app to be open.
5. **Commercial launch.** Meter actual usage with reconciliation, define plans and billing, review regulatory obligations, complete accessibility and browser testing, and pilot with a narrow use case that retains human review. No public hosting, subscriptions, hosted inference, background schedules, external email or CRM writes are included.
