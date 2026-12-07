# Authorization Decision Lifecycle & Consistency — Reuse-First Evaluation

**Status:** Research evaluation and proposed decision framework; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-host / Docker-first remains an initial evaluation context only  
**Inputs:** Revocation & Authorization Freshness Evaluation; End-to-End Tool Call Trust Boundaries & Security Invariants; Issuer–Adapter Trust Contract Evaluation  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No authoritative-state topology, transaction model, event broker, cache design, consistency SLA, or conditional-write protocol selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive decision brief

This loop evaluates how authorization decisions remain correct from decision creation through actual side-effect execution while task, assignment, approval, policy, workload, and resource state may change.

### 1.1 Conclusions

1. **A permit is a decision over a particular state, not a timeless property of a token.** It should identify the principal/actor, task, action, resource, canonical parameters, environment, approval, policy version, relevant resource version, and decision time.
2. **The system needs explicit authoritative ownership for each state dimension.** Task, assignment, approval, policy, workload identity, and target-resource state may have different owners. A generic “authorization database” label does not resolve source-of-truth conflicts.
3. **Event delivery is a propagation mechanism, not the source of truth.** Transactional outbox can make a database mutation and event record atomic, but consumers must tolerate duplicate delivery and preserve ordering/version semantics. Missed events still require reconciliation.
4. **Monotonic versions/epochs are a strong candidate for stale-state detection.** An older event or cache entry must never overwrite a newer state. A version is useful only if it is assigned by the authoritative owner and checked at the relevant enforcement point.
5. **The PEP must bind the decision to the exact operation.** A generic “task allowed” or “scope includes write” result is insufficient where the operation, parameters, target resource, or environment can vary.
6. **Resource-side conditional writes reduce TOCTOU for the resource state they protect.** HTTP `If-Match` is a standard example for preventing an update when the selected representation has changed. It does not atomically validate unrelated task, approval, or policy state.
7. **No distributed event/cache arrangement can promise immediate global consistency without a defined coordination mechanism.** High-impact actions need a synchronous authoritative check and, where possible, resource-side conditional execution. Where atomicity cannot be achieved, residual race and compensation must be explicit.
8. **A cache key must include every dimension that can change the authorization result.** Omitting tenant/project, task, actor, action, resource, parameters, environment, approval, policy version, or resource version risks cross-context reuse of a stale or over-broad permit.

### 1.2 Decision brief

Do not select a database, broker, event-sourcing architecture, cache technology, or distributed transaction protocol yet.

Retain these candidate design directions:
- authoritative state ownership per domain entity, with explicit version/epoch semantics;
- transactional outbox for reliable publication of state changes where a database mutation must emit an event;
- idempotent consumers and monotonic version checks;
- periodic reconciliation against authoritative state;
- exact-operation decision artifacts with explicit dependencies and expiry;
- synchronous Adapter-side revalidation for high-impact actions;
- resource-side conditional writes (for example, HTTP `If-Match`) where supported;
- explicit idempotency and in-flight operation reconciliation for non-idempotent external side effects.

No database isolation level, broker delivery guarantee, numeric staleness bound, or implementation topology is selected.

## 2. Decision lifecycle and state dimensions

An authorization decision is produced from multiple independently changing facts.

| State dimension | Authoritative owner (to be assigned) | Example version / identity | Change that invalidates a decision |
|---|---|---|---|
| Workload identity/status | Workload identity registry / identity authority | principal ID + identity generation | Workload disabled, credential revoked, identity rotated |
| Task lifecycle | Task/workflow service | task ID + task revision | Task cancelled, completed, suspended, re-scoped |
| Agent assignment | Assignment/authorization service | assignment ID + assignment epoch | Agent removed, role changed, scope narrowed |
| Human approval | Approval service / owner authority | approval ID + approval revision / state | Approval withdrawn, expired, consumed, superseded |
| Policy | Policy authority | policy ID + immutable policy version / epoch | Policy update, emergency deny, policy disable |
| Resource state | Resource-owning service / provider | resource ID + ETag/version/revision | Ownership, status, or representation changes |
| Credential | Issuer / token status authority | issuer + token ID / key ID | Token revoked, key disabled, issuer trust removed |
| Delegation | Issuer / delegation authority | delegation ID + generation | Delegation withdrawn or narrowed |

The table intentionally leaves owner names as responsibilities rather than choosing a concrete service. A single service may own several dimensions, but ownership must be explicit and auditable.

### 2.1 Decision lifecycle

1. **Request capture:** Normalize caller identity, actor/sponsor, task, action, resource, parameters, and environment.
2. **Evidence resolution:** Obtain current workload, assignment, task, approval, policy, and resource facts required for this risk class.
3. **Policy evaluation:** Evaluate the exact operation against the resolved evidence.
4. **Decision creation:** Produce allow/deny plus reason, dependency versions, decision ID, issue time, and bounded validity where caching is permitted.
5. **Propagation:** Carry only the decision context needed by the next PEP; preserve authenticated immediate caller separately from originating actor and sponsor.
6. **Adapter preflight:** Validate credential and transport; compare decision dependencies with current authoritative versions/state as required.
7. **Execution condition:** Apply resource-side preconditions/idempotency controls where available.
8. **Side effect:** Execute only after the required checks pass.
9. **Outcome capture:** Record success/failure/unknown outcome and external correlation/reference.
10. **Reconciliation:** Resolve ambiguous outcomes, missed events, stale caches, and partially completed operations.
11. **Audit:** Preserve a causal chain from request through decision, approval, execution, and outcome.

This is a logical lifecycle, not an implemented service topology.

## 3. Source-of-truth and consistency model

### 3.1 One authoritative owner per mutable fact

**PROPOSAL:** Each mutable authorization fact must have one designated authority for writes and version assignment. Other services may maintain projections or caches, but must not silently become competing writers.

Examples:
- Task service owns task lifecycle revision.
- Assignment authority owns agent-to-task grant revision.
- Approval authority owns approval status/revision.
- Policy authority owns immutable policy versions and active version pointer.
- Resource owner/provider owns resource version.
- Identity authority owns workload enablement and credential generation.

Where the platform deliberately has multiple writers, the conflict-resolution rule must be explicit; “last write wins” is not a safe default for security-sensitive revocation or approval state.

### 3.2 Strong consistency versus projections

| Model | Strength | Limitation | Candidate use |
|---|---|---|---|
| Synchronous read from authority | Reads current authoritative state at query time | Adds latency and availability dependency; state can still change after read | High-impact preflight |
| Transactional local decision | Can make related local state changes atomic within one database transaction | Cannot automatically include remote services or external providers | Local task/approval/policy state transitions |
| Read replica / materialized projection | Efficient reads and decoupled consumers | Replication lag; stale positive permits possible | Non-sensitive read paths if bounded |
| Event-driven cache | Low-latency propagation under healthy delivery | Duplicates, delay, reordering, loss, consumer downtime | Acceleration, not sole correctness source |
| Periodic reconciliation | Repairs missed events and drift | Detection is delayed until reconciliation | Recovery and integrity backstop |
| Version/epoch validation | Detects stale projection or decision | Requires authoritative monotonic versions and access to current version | Cache and decision freshness checks |

**INFERENCE:** A practical design is likely hybrid: strongly validate sensitive state at the execution boundary, while using events and projections to reduce read load and accelerate invalidation. This remains a candidate, not an approved architecture.

## 4. Transactional outbox and event lifecycle

### 4.1 Reuse-first finding

AWS Prescriptive Guidance describes the transactional outbox pattern for the dual-write problem: the business-state update and its outbox event are written in the same database transaction. It also warns that duplicate messages can occur and recommends idempotent consumers; notification order may matter and must be preserved where state transitions depend on order. [Source: AWS Prescriptive Guidance — Transactional outbox pattern.]

**FACT — source-derived:** Outbox can prevent the specific failure where the database update commits but the corresponding event publication is lost because the two writes were not atomic.

**FACT — source-derived:** Outbox delivery does not imply exactly-once processing at every consumer. Duplicate events are a normal condition that consumers must handle.

**INFERENCE:** Outbox improves reliable propagation from one authoritative database, but does not make distributed projections instantly consistent, does not include unrelated databases in the same transaction, and does not prove that every PEP has applied the event.

### 4.2 Proposed event envelope

Candidate fields (not a finalized schema):

| Field | Purpose |
|---|---|
| event_id | Stable idempotency identity for one event |
| event_type | TaskCancelled, AssignmentRevoked, ApprovalWithdrawn, PolicyActivated, etc. |
| aggregate_type / aggregate_id | Entity whose authoritative state changed |
| aggregate_version | Monotonic revision assigned by its authority |
| occurred_at | Source event time for audit, not the sole ordering mechanism |
| producer_id | Authenticated producer identity |
| correlation_id / causation_id | Trace the initiating operation and event chain |
| schema_version | Event contract evolution |
| payload | Minimal state transition or invalidation facts; avoid secrets and unnecessary personal data |

Avoid relying only on timestamps for ordering. Clock skew, delayed delivery, and equal timestamps make timestamps insufficient as a monotonic state version.

### 4.3 Consumer rules

Proposed:
1. Persist the last applied version per aggregate/consumer projection.
2. Ignore duplicate event IDs after successful processing.
3. Reject or quarantine events older than the applied aggregate version.
4. For a version gap, do not invent missing intermediate state; fetch authoritative current state or trigger reconciliation.
5. Apply event effects idempotently.
6. Acknowledge only after durable application, not before.
7. On consumer restart, resume from durable cursor/offset and reconcile uncertain ranges.
8. Keep event payloads minimal; fetch protected details from the authoritative owner under service authorization.
9. Record dead-letter/quarantine conditions and alert; do not silently skip security-relevant events.
10. Never allow a delayed “grant” event to override a newer revocation.

Events are notifications of state transitions; consumers should treat authoritative state/version as the final reference when uncertainty exists.

## 5. TOCTOU and conditional execution

### 5.1 The race

A typical unsafe sequence:

1. Adapter reads task = active, approval = active, policy version = 12, resource version = 41.
2. Adapter evaluates allow.
3. Task is cancelled or approval withdrawn; resource is modified to version 42.
4. Adapter performs the previously approved write based on old evidence.

A check “immediately before” the call narrows the time window but does not remove it when state can change between the check and remote side effect.

### 5.2 Resource-side conditional requests

**FACT — standard:** RFC 9110 defines `If-Match` as a precondition for a request. The origin server evaluates it before performing the method; if the condition fails, the method must not be performed (with the specified HTTP response semantics). This is commonly used to prevent lost updates for state-changing requests.

**Design implication:** If the resource provider exposes an ETag or equivalent version, the Adapter can bind a mutation to the resource version observed during authorization. A changed resource causes the conditional operation to fail rather than applying the action to an unexpected state.

**Limitation:** `If-Match` protects the selected target representation. It does not atomically check the platform's task status, human approval, policy version, or agent assignment unless the target API itself participates in a broader transaction or accepts an explicit authorization condition.

### 5.3 Candidate execution patterns

| Pattern | What it closes | What remains open |
|---|---|---|
| Recheck then call remote API | Narrows stale-state window | TOCTOU remains between recheck and side effect |
| Conditional resource write (ETag/version) | Prevents write against changed target representation | Does not atomically include task/approval/policy state |
| Local DB transaction + local mutation | Can atomically check and mutate state in same database | Cannot include arbitrary external provider side effect |
| Reservation/lease with fencing token | Can reject stale holders if resource validates monotonically increasing fencing token | Requires resource-side enforcement; lease alone is not enough |
| Idempotency key + outcome lookup | Reduces duplicate side effects on retry | Does not by itself prevent unauthorized first execution |
| Saga/compensation | Handles multi-step partial completion through compensating actions | Compensation may be incomplete or impossible for irreversible effects |

No pattern is selected. Provider capabilities must be inventoried before deciding.

### 5.4 Fencing token caveat

A lease expiry alone does not prevent an old worker from acting after its lease expires if it is paused and later resumes. A monotonically increasing fencing token helps only when the protected resource checks and rejects older tokens. This is a general distributed-systems design inference, not a verified capability of any current platform component.

## 6. Authorization decision artifact and cache design

### 6.1 Candidate decision artifact

A decision artifact may contain:
- decision_id;
- effect (allow/deny);
- authenticated immediate caller identity;
- originating actor and sponsor context;
- project/tenant/domain/environment;
- task ID and task revision;
- assignment ID and assignment epoch;
- action identifier;
- canonical resource identifier;
- canonical parameter digest (not necessarily raw sensitive parameters);
- approval ID and approval revision where required;
- policy ID and immutable policy version;
- resource version/ETag where applicable;
- issued_at and expires_at;
- issuer and intended PEP audience;
- reason code and audit correlation ID.

The artifact is a proposed data contract, not a token schema. It must not be caller-editable, and its claims must be derived from authoritative evidence. A valid signature does not make stale facts current.

### 6.2 Cache key dimensions

Candidate logical key:

`(tenant, project, actor, caller, task, assignmentEpoch, action, resource, parameterDigest, environment, approvalRevision, policyVersion, resourceVersion)`

Not every class must use every field, but any omitted field must be justified by proving it cannot change the decision for that cache entry.

Cache rules:
- Cache both allows and denies only with explicit, risk-specific semantics; a cached deny may be safe but can cause availability issues after a grant.
- Positive allow entries require bounded validity and dependency-version validation.
- Never extend validity merely because an event has not arrived.
- Never reuse an allow across actor, task, tenant/project, environment, resource, or parameter boundaries.
- A policy/assignment/approval/resource version mismatch invalidates the entry.
- Unknown current version or state-store outage must not be interpreted as “unchanged.”
- Restart must not restore positive decisions without re-establishing validity.
- Cache invalidation events accelerate eviction; authoritative version checks/reconciliation establish correctness.

## 7. Audit and proof of lifecycle correctness

For each side effect, the audit chain should be able to answer:
- Which authenticated workload connected?
- Which originating actor/sponsor and task were represented?
- Which assignment and approval revisions were checked?
- Which policy version evaluated the operation?
- Which exact action, canonical parameters, environment, and resource were authorized?
- Which resource version/ETag was used?
- Which Adapter made the final decision?
- Was a fresh state check performed, or was a bounded cache used?
- Which invalidation/reconciliation versions had been applied?
- What external request ID, idempotency key, and outcome were observed?
- Was the outcome confirmed, rejected, or left unknown?

Do not log bearer tokens, private keys, or sensitive raw parameters. Audit correlation IDs are not authorization credentials.

## 8. Failure and recovery semantics

| Failure | Unsafe behavior | Proposed behavior |
|---|---|---|
| Outbox row commits but publisher is down | Assume event reached subscribers | Retry publication from durable outbox |
| Event delivered twice | Apply state transition twice | Idempotent consumer |
| Event arrives out of order | Older grant overwrites newer revoke | Aggregate version check; reconcile on gap |
| Event lost / consumer offline | Assume projection current | Resume durable cursor and reconcile authoritative versions |
| Authoritative service unavailable | Treat cached allow as current for Class 2 | Deny protected high-impact action |
| Cache survives restart | Reuse previous allow without validation | Revalidate dependencies or discard |
| Resource ETag mismatch | Retry without condition | Fail precondition; refetch and re-authorize |
| Remote call times out after request | Blindly retry non-idempotent action | Query outcome by idempotency/correlation key; classify unknown until reconciled |
| Partial multi-step workflow | Pretend all steps rolled back | Persist step state and execute defined compensation/reconciliation |
| Clock skew | Use timestamps as sole ordering | Use authority-assigned monotonic versions; bound clock use to expiry validation |
| Policy update races with Adapter | Assume propagation completed | Enforce policy version requirement or re-evaluate at PEP |
| Approval withdrawn during in-flight call | Claim cancellation guaranteed | Record race; cancel if supported; reconcile external outcome |

## 9. Proposed consistency profiles by risk class

These profiles refine the earlier conceptual classes. They do not assign numeric SLAs.

### Class 0 — Read-only / low impact
- May use a bounded projection/cache if data sensitivity permits.
- Must include tenant/project and actor context in cache isolation.
- Must reject known stale versions and reconcile after missed events.
- Degraded mode is only permitted for explicitly approved non-sensitive reads.

### Class 1 — Reversible write
- Fresh task/assignment/policy checks at Adapter preflight.
- Approval revalidation when the operation is approval-gated.
- Resource version/ETag conditional write where supported.
- Idempotency key and explicit outcome recovery.
- Compensation documented where multi-step operations can partially complete.

### Class 2 — High-impact / irreversible
- Synchronous authoritative task, assignment, approval, policy, and revocation checks at execution boundary.
- Exact action/resource/parameter binding.
- Resource-side conditional operation or explicit residual TOCTOU risk acceptance.
- No stale positive authorization cache fallback.
- Fail closed on unavailable/ambiguous state.
- Independent audit and post-action outcome reconciliation.

## 10. Proposed security invariants

These are proposed future acceptance criteria, not owner-approved implementation requirements.

1. Every mutable authorization fact has one explicit authoritative owner or a documented conflict-resolution protocol.
2. Authoritative owners assign monotonic versions/epochs for security-relevant state transitions.
3. A stale event cannot overwrite a newer revocation, approval withdrawal, assignment change, or policy version.
4. Event consumers are idempotent and tolerate duplicate delivery.
5. Event gaps trigger authoritative reconciliation; they are not silently skipped.
6. Database state mutation and its outbox record commit atomically where the outbox pattern is used.
7. An event publication acknowledgement is not confused with application by every PEP.
8. Every allow decision is bound to the exact principal/context, task, action, resource, parameters, environment, and required approval.
9. Every decision identifies policy version and relevant state versions.
10. Cache keys isolate tenant/project, actor, task, action, resource, parameters, environment, approval, and policy dependencies as applicable.
11. Unknown state or missing version cannot be treated as unchanged.
12. High-impact actions are revalidated at the Adapter execution boundary.
13. Resource-side conditional writes are used where supported and required by the risk profile.
14. A failed resource precondition causes re-fetch and re-authorization, not blind retry.
15. Non-idempotent remote operations have idempotency/outcome-reconciliation semantics before automatic retry.
16. A remote timeout after submission is represented as an unknown outcome until reconciled.
17. Cache restart/recovery cannot restore a stale positive permit.
18. Audit links decision, approval, state versions, execution, and external outcome without storing credentials.
19. Clock timestamps do not replace monotonic versions for ordering.
20. Where a global atomic check-and-act is impossible, residual race and compensation limits are documented and owner-accepted.

## 11. Proposed acceptance tests

No tests have been executed. These are future design-level cases.

| ID | Scenario | Expected result |
|---|---|---|
| AC-01 | Task status changes after permit creation | Adapter rejects stale task revision for protected action |
| AC-02 | Assignment epoch advances after permit creation | Old assignment permit rejected |
| AC-03 | Approval withdrawn after Gateway decision | Adapter rejects old approval revision |
| AC-04 | Policy version advances while permit cached | Old permit rejected or re-evaluated |
| AC-05 | Resource ETag changes before conditional update | Provider rejects stale If-Match |
| AC-06 | Outbox DB transaction rolls back | No corresponding event is published |
| AC-07 | DB mutation commits but publisher crashes | Event remains in outbox and is later published |
| AC-08 | Same event delivered repeatedly | Consumer applies it once logically |
| AC-09 | Older event arrives after newer revocation | Older version cannot roll state backwards |
| AC-10 | Consumer detects aggregate version gap | Consumer fetches authoritative state / reconciles |
| AC-11 | Consumer is offline across several changes | Restart reconciliation converges to authoritative state |
| AC-12 | Event publisher acknowledges but one consumer is offline | System does not claim all PEPs are current |
| AC-13 | Cache key differs only by project/tenant | No cross-project cache reuse |
| AC-14 | Cache key differs by actor or task | No cross-actor/task permit reuse |
| AC-15 | Parameter digest differs | Permit for one parameter set cannot authorize another |
| AC-16 | Cache entry has unknown dependency version | Protected action denied or re-evaluated |
| AC-17 | Adapter restarts with persisted allow cache | Cache is revalidated before use |
| AC-18 | Remote POST times out after submission | No blind retry; outcome enters reconciliation |
| AC-19 | Idempotency key is reused for same operation | Provider/Adapter prevents duplicate side effect where supported |
| AC-20 | Idempotency key reused with different parameters | Reject key conflict |
| AC-21 | Fencing token from old worker is presented after newer token | Resource rejects stale token if fencing is implemented |
| AC-22 | External provider lacks conditional update | Residual TOCTOU is surfaced; Class 2 path follows explicit owner policy |
| AC-23 | Event timestamps skew but versions are monotonic | Version ordering remains correct |
| AC-24 | Approval revoked during in-flight external operation | Outcome and cancellation limitations are accurately recorded |
| AC-25 | Policy event is delayed but current policy version lookup is available | Adapter does not rely on stale projection for high-impact action |
| AC-26 | Outbox contains poison event | Event is quarantined/alerted; security state does not silently skip forward |
| AC-27 | Consumer processes event but crashes before acknowledgement | Redelivery remains idempotent |
| AC-28 | External side effect succeeds but response is lost | Reconciliation detects success by provider reference/idempotency key where possible |

## 12. Open decisions requiring owner input

1. Which platform component owns task lifecycle, agent assignment, approval, policy activation, and workload status?
2. Can one service own task and assignment state, or do they have distinct authorities?
3. Which state dimensions must be synchronously checked for each initial action category?
4. Which external providers expose ETags, resource versions, conditional writes, idempotency keys, or outcome lookup?
5. What are the acceptable consistency and availability trade-offs per risk class?
6. Is an outbox required for every security-relevant state mutation, or only those with downstream projections?
7. What is the required recovery objective for event-consumer lag and reconciliation?
8. Which audit evidence is required to declare revocation propagated to all enforcement points?
9. Are there multi-resource operations requiring saga/compensation, and which actions are not compensable?
10. Who approves residual TOCTOU risk when a provider cannot perform atomic conditional execution?

## 13. Reuse-first recommendation

**INFERENCE / provisional direction:** A small set of explicit consistency contracts is preferable to prematurely choosing a broad event-sourcing or distributed-transaction architecture.

Candidate contract:
- one authoritative owner and monotonic revision per mutable security fact;
- transactional outbox for atomic state-change/event recording where needed;
- idempotent, version-aware event consumers;
- periodic authoritative reconciliation;
- exact-operation authorization decisions with explicit dependency versions;
- cache keys containing every authorization-relevant dimension;
- synchronous Adapter revalidation for high-impact actions;
- conditional resource writes and idempotency/outcome lookup where provider capabilities permit;
- explicit residual-race handling where global atomicity is impossible.

This is not an approved design or technology stack. It requires owner input, provider capability inventory, and later independent verification. No prototype, benchmark, or runtime test has been performed.

## 14. Evidence ledger

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| RFC 9110 If-Match is a precondition evaluated before the state-changing method | FACT | VERIFIED against standard text | RFC 9110 §§13.1.1 and 13.2 |
| If-Match is used to prevent lost updates where resource representation changes | FACT | VERIFIED against standard text | RFC 9110 |
| Transactional outbox atomically records state mutation and event in one DB transaction | FACT | VERIFIED against AWS Prescriptive Guidance | Does not provide global distributed transaction |
| Outbox consumers must tolerate duplicate messages and preserve order where needed | FACT | VERIFIED against AWS Prescriptive Guidance | Delivery semantics depend on broker and consumer |
| Version/epoch checks can prevent stale events from rolling state backwards | INFERENCE | PROPOSED | Requires authoritative monotonic versioning and consumer enforcement |
| Hybrid authoritative checks + event projections likely fit the platform | INFERENCE | PROVISIONAL | No workload measurements or deployment inspection |
| Current external providers support ETag/conditional execution | UNKNOWN | NOT ESTABLISHED | Provider inventory not performed |
| Any numeric consistency SLA is acceptable | UNKNOWN | NOT ESTABLISHED | Requires owner decision |
| Current deployment has an outbox, broker, or event consumer | UNKNOWN | NOT INSPECTED | Explicitly out of scope |

## 15. Next loop

Next, perform an **Authorization Decision Contract & Policy Semantics Evaluation**:
- canonical action/resource/parameter model;
- allow/deny/indeterminate/error semantics;
- policy versioning and decision explainability;
- scope intersection and monotonic delegation;
- canonicalization and parameter-digest pitfalls;
- decision artifact integrity and PEP contract;
- cross-domain reusable vocabulary without leaking domain-specific policy.

Do not implement the proposed contract until the owner approves its semantics and Stage 0 / platform execution gates are separately satisfied.

---

## Change log

- **2026-12-07:** Initial Reuse-First evaluation created. Defined decision lifecycle, authoritative state ownership, consistency models, transactional outbox, version-aware event consumers, TOCTOU and conditional execution, decision artifact/cache dimensions, 20 proposed invariants, 28 proposed acceptance tests, evidence ledger, and next loop. No tests, installation, prototype, benchmark, deployment inspection, or implementation performed.
