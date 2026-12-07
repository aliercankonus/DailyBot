# Revocation & Authorization Freshness — Reuse-First Evaluation

**Status:** Research evaluation and proposed decision framework; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-host / Docker-first remains an initial evaluation context only  
**Inputs:** Adversarial Delegation & Issuer Compromise Review; Issuer–Adapter Trust Contract Evaluation; End-to-End Tool Call Trust Boundaries & Security Invariants  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No revocation architecture, token format, cache policy, TTL, SLA, or policy engine selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive decision brief

This loop evaluates how the platform should invalidate previously issued authority and how quickly protected execution points must observe changes in authorization state.

### 1.1 Conclusions

1. **Token expiry is not immediate revocation.** A self-contained JWT can remain cryptographically valid until expiry unless the resource server also consults revocation, key, task, or policy state.
2. **Introspection provides current-state information only to the extent that the authorization server and its data are current.** RFC 7662 defines an `active` response, but explicitly warns that cached introspection results can become stale after revocation.
3. **A revocation endpoint is not a global propagation guarantee.** RFC 7009 describes invalidation and explicitly acknowledges propagation delay across servers.
4. **Token revocation is only one invalidation dimension.** Task termination, approval withdrawal, workload disablement, policy changes, resource ownership changes, issuer/client compromise, and signing-key compromise require distinct state and response semantics.
5. **The execution boundary matters more than the credential format.** For sensitive side effects, the Adapter must evaluate the relevant current state immediately before execution, or use a resource-supported atomic/conditional operation that closes the check-to-use race as far as the external system permits.
6. **A cached permit is a time-bounded authorization assertion, not a timeless fact.** Its validity must be tied to the action, resource, task, approval, policy version, and a defined maximum staleness.
7. **Availability fallback must be risk-class-specific.** A protected write must not become allowed because introspection, PDP, revocation state, or policy data is unavailable. Any degraded read-only mode requires an explicit owner decision and data-sensitivity analysis.

### 1.2 Decision brief

Do not select online introspection, JWT-local validation, token denylisting, or a hybrid as the platform default yet.

Retain the following as candidates:
- RFC 7662 introspection for online token-status checks, with explicit cache and outage semantics;
- RFC 7009 revocation as a revocation request protocol, not a complete propagation architecture;
- short-lived signed tokens with local verification for bounded offline authentication/authorization context;
- explicit task, approval, workload, policy, and key-version state checks at relevant PEPs;
- event-driven invalidation as an optimization, never the sole correctness mechanism unless delivery and recovery guarantees are independently established.

The next decision requires owner-defined maximum staleness by risk class, workload and action model, acceptable availability behavior, and measured operational constraints. No numeric TTL or SLA is chosen in this document.

## 2. Terminology: do not conflate validity dimensions

| Dimension | Question | Example invalidation event |
|---|---|---|
| Token validity | Is this credential issued by a trusted issuer, correctly formed, in time, and not revoked? | Token revoked; expiry; issuer/key disabled |
| Workload validity | Is this workload still an authorized caller? | Agent disabled; Gateway certificate revoked |
| Task authorization freshness | Is this principal still assigned to this task with this scope? | Task cancelled; assignment or role changed |
| Approval freshness | Is the exact human approval still active and applicable? | Approval withdrawn; approval expired |
| Policy freshness | Is the decision based on the currently applicable policy version? | Policy updated or emergency-deny rule activated |
| Resource-state freshness | Is the target resource still in the state for which the action was approved? | Ownership changed; object archived; version changed |
| Execution freshness | Does the evidence remain valid at the moment the side effect occurs? | State changes between permit and Adapter execution |

A token may be valid while the task is terminated. A task may remain active while a particular approval is withdrawn. A policy decision may be valid for one resource version but stale after that resource changes. The system must model these independently.

## 3. Standards and source-derived facts

### 3.1 RFC 7662 — OAuth 2.0 Token Introspection

**FACT — standard:** An authorized protected resource can submit a token to an introspection endpoint and receive metadata including the required boolean `active`. The definition of active is authorization-server-specific; commonly it includes issued-by-this-server, not expired, not revoked, and valid for the resource making the query. The endpoint must be protected by transport security.

**FACT — standard:** RFC 7662 permits protected resources to cache introspection responses, but requires system designers to consider the trade-off. A cached positive response can remain in use after the token is revoked; highly sensitive environments may disable caching. If the response includes `exp`, it must not be cached beyond that time.

**INFERENCE:** Introspection can reduce the revocation window only if the authorization server has current state, the Adapter queries it (or uses a sufficiently fresh cache), and failure behavior is secure. It does not by itself check task assignment, approval, resource version, or policy freshness unless the authorization server explicitly incorporates those facts into its active/metadata decision.

**Design implication:** Treat introspection as one possible token-status input to a PEP, not as the complete authorization decision or a substitute for Adapter-side checks.

### 3.2 RFC 7009 — OAuth 2.0 Token Revocation

**FACT — standard:** The revocation endpoint lets a client request invalidation of a token. RFC 7009 describes invalidation as immediate at the authorization server, while acknowledging practical propagation delay where some servers know about the invalidation before others. Clients must not continue using the token after a successful HTTP 200 response.

**INFERENCE:** A successful revocation response proves acceptance of the revocation request under the endpoint's contract; it does not independently prove every distributed resource server has discarded caches, refreshed key/state material, or stopped in-flight work.

**Design implication:** A production revocation design needs a propagation and acknowledgement model across all PEPs, caches, token issuers, and Adapters. “Revocation API returned success” is not a sufficient end-to-end closure criterion.

### 3.3 JWT local validation and JWT BCP

**FACT — standards:** JWT claims such as `exp` and `iat` describe token time bounds and issuance time. RFC 8725 provides JWT best-current-practice guidance, including strict algorithm handling, issuer/subject validation, and audience validation where tokens may be presented to multiple relying parties.

**INFERENCE:** Offline signature and claim validation is efficient and avoids a network dependency on every request, but it cannot learn an individual token's server-side revocation, task termination, approval withdrawal, or policy update unless the verifier also consults a state mechanism or receives a trustworthy invalidation update.

**Design implication:** A signed JWT should be treated as integrity-protected evidence, not proof that every embedded authorization fact remains current. Strict issuer, audience, algorithm, key, token-type, and time validation remain mandatory.

### 3.4 Sender constraint is not revocation

mTLS certificate binding or DPoP can reduce the usefulness of a stolen bearer token by requiring proof of possession. These mechanisms do not themselves invalidate an otherwise valid token when a task, approval, role, or policy changes.

**Design implication:** Replay resistance and freshness/revocation must remain separate control families.

## 4. Reuse-first mechanism comparison

| Mechanism | Strength | Main limitation / failure mode | Preliminary fit |
|---|---|---|---|
| Online RFC 7662 introspection | Central current token-status query; opaque tokens supported | Per-request dependency; cache staleness; server state must be current; does not inherently model task/approval/resource state | Candidate for sensitive token checks |
| RFC 7009 revocation endpoint | Standard client-to-authorization-server revocation request | Does not define complete cross-PEP propagation, cache purge acknowledgement, or in-flight cancellation | Candidate protocol component, not full solution |
| Short-lived JWT + local validation | Low latency; no online call per request; signed claims | Revocation window persists until expiry unless another state channel exists | Candidate for bounded, lower-risk context |
| Per-token denylist / token status store | Targeted revocation of a token or token family | Requires lookup or reliable distribution; storage growth, cleanup, availability, and cache semantics | Candidate where individual token kill is required |
| Signing-key rotation / key denylist | Can disable a compromised key cohort | Broad blast radius; distribution delay; old keys may remain trusted in offline verifiers | Emergency containment, not routine per-token revocation |
| Task/assignment version check | Captures task termination, reassignment, role/scope changes | Requires authoritative task state and PEP lookup or reliable version propagation | Strong candidate for execution authorization |
| Approval state/version check | Supports withdrawal and exact approval status | Must bind approval to exact action, parameters, resource, environment, task, and expiry | Required candidate for approval-gated actions |
| Policy version / epoch | Makes policy changes visible and can invalidate cached decisions | Version distribution and consistency; policy data alone does not capture task/approval state | Candidate for cache invalidation and audit |
| Push invalidation events | Fast cache invalidation when delivery is healthy | Lost, delayed, duplicated, reordered events; subscriber outage; restart recovery | Optimization only unless backed by reconciliation |
| Hybrid: local token verification + online state checks for sensitive actions | Balances throughput and freshness by risk class | More moving parts; must define exact authoritative source and failure semantics | Leading architecture candidate for further evaluation |

No row represents an approved implementation choice.

## 5. Invalidation events and required behavior

| Event | Minimum question at PEP | Candidate control | Important residual issue |
|---|---|---|---|
| Task cancelled or completed | Is this task still active and authorized for this action? | Current task status/version check | In-flight operation may already have crossed external boundary |
| Agent removed from task | Is this agent still assigned with this role/scope? | Assignment epoch or authoritative assignment lookup | Cached claims may outlive reassignment |
| Approval withdrawn | Is this exact approval still active and unused/applicable? | Approval ID/version/status lookup immediately before action | External API may not support atomic check-and-act |
| Workload disabled | Can this workload still authenticate or exchange credentials? | Disable principal, revoke transport identity, reject new exchange | Existing downstream tokens may remain usable |
| Gateway compromised | Can the Gateway still exchange or invoke Adapters? | Disable exchange client, revoke its certificate/credentials, tighten Adapter policy | Compromised Gateway may use still-valid in-flight authority |
| Issuer key compromised | Will every Adapter reject credentials signed by this key? | Key ID denylist, trust-store update, issuer/key disable | Offline verifiers may not receive update promptly |
| Policy changed | Is the cached permit based on the current policy? | Policy version pinning and re-evaluation | Policy rollout may be inconsistent across PEPs |
| Resource ownership/state changed | Is the target still the approved resource/state? | Resource version / ETag / conditional operation | Third-party API may have weak concurrency controls |
| Adapter credential compromised | Can external side effects be stopped? | Revoke/rotate integration credential; disable Adapter | Provider-specific revocation and propagation vary |

## 6. Proposed risk-based freshness model

Risk classes remain conceptual categories. This document deliberately assigns no numerical TTL, cache duration, propagation SLA, or availability target.

### Class 0 — Read-only / low impact

Potentially acceptable:
- local signature and claim validation;
- bounded caching of task and policy state;
- asynchronous invalidation events backed by periodic reconciliation;
- explicit data-sensitivity constraints.

Not automatically acceptable:
- stale access to cross-project, personal, secret, or otherwise sensitive data;
- indefinite use of cached positive authorization;
- fallback to broader permissions when state services are unavailable.

### Class 1 — Reversible write

Proposed direction:
- revalidate task status, assignment/scope, policy version, and relevant resource state close to execution;
- bind the permit to exact action, resource, canonical parameters, environment, and task;
- use idempotency keys and conditional writes where the provider supports them;
- define whether approval is required and whether it must be rechecked.

### Class 2 — High-impact / irreversible

Proposed direction:
- synchronous current task, approval, policy, and revocation checks immediately before the side effect;
- Adapter-side enforcement; Gateway permit alone is insufficient;
- atomic/conditional check-and-act where the resource API supports it;
- no stale-cache authorization fallback;
- fail closed on missing, stale, contradictory, malformed, or unavailable authorization evidence;
- independent audit and explicit human approval bound to the exact operation.

**Important limitation:** A check immediately before a remote call still leaves a time-of-check/time-of-use race unless the target resource supports an atomic condition or equivalent transaction. Where it does not, document the residual race and compensating controls.

## 7. Proposed reference flow

1. Gateway authenticates the immediate caller and presents task/delegation context.
2. Issuer validates the exchange client, subject/actor evidence, task assignment, audience, and requested scope against authoritative state.
3. Issuer issues a constrained, audience-specific credential or equivalent authorization context with explicit issuance and expiry metadata.
4. Adapter validates issuer, signature/algorithm, token type, audience, expiry, sender binding where used, and structural claims.
5. Adapter obtains current task/assignment, approval, policy, and resource-state evidence according to the action's risk class.
6. Adapter evaluates exact action/resource/parameters; it must not trust a Gateway-supplied “permit” flag as sufficient evidence.
7. Adapter executes only if all required evidence is valid and sufficiently fresh; otherwise deny.
8. Audit records correlate workload identity, actor, sponsor, task, credential/token ID, policy version, approval reference, Adapter decision, resource version, and outcome without logging secrets.
9. Invalidation events update caches and local state, while periodic reconciliation detects missed events.
10. On restart or state uncertainty, caches must not silently restore stale positive authorization.

This is a logical sequence, not a finalized protocol or deployed topology.

## 8. Outage, race, and recovery semantics

| Failure | Unsafe behavior to reject | Proposed safe behavior |
|---|---|---|
| Introspection unavailable | Treat network error as `active=true` or silently trust stale positive cache | Deny protected actions; any read-only degraded mode requires explicit policy |
| PDP unavailable | Reuse an unbounded old permit | Deny protected actions; no implicit permit-on-error |
| Task/approval store unavailable | Assume task/approval remains valid | Deny actions that depend on current state |
| Invalidation event lost | Assume all subscribers are current | Reconcile against authoritative versions/state |
| Event duplicated or reordered | Roll state backwards | Monotonic version/epoch handling and idempotent event processing |
| Adapter restarts | Restore positive cache without freshness proof | Revalidate or discard security-sensitive cached permits |
| Signing key rotation | Trust unknown key or retain compromised key indefinitely | Explicit trust-store versioning, controlled overlap, emergency deny and verified distribution |
| Revocation races with execution | Assume revocation cancels already-running external call | Define in-flight cancellation limits and reconcile external outcome |
| Resource changes after authorization | Execute against a different object/version | Bind decision to resource identity/version and use conditional operation if supported |

### 8.1 Fail-closed is not identical to fail-stop

Fail-closed means an authorization uncertainty cannot grant a protected action. It does not necessarily mean every platform function must stop. Health checks, safe diagnostics, queue inspection, and non-sensitive read-only functions may remain available under separately approved rules. Those exceptions must be explicit, not inferred from a generic outage fallback.

## 9. Proposed security invariants

These are proposed future acceptance criteria, not owner-approved implementation requirements.

1. Token expiry and revocation are represented as separate mechanisms.
2. Token validity does not imply current task authorization.
3. Task validity does not imply approval validity.
4. Approval is bound to exact action, canonical parameters, resource, environment, task, actor, and expiry.
5. Policy decisions identify the policy version used.
6. High-impact actions revalidate required state at the Adapter execution boundary.
7. Adapter rejects wrong issuer, audience, token type, algorithm, key, sender binding, or time claims.
8. A positive introspection cache has a bounded validity and cannot outlive token expiry.
9. Cache invalidation events are not the only correctness mechanism unless their delivery guarantees are proven.
10. A successful revocation request is not reported as end-to-end complete until required PEP propagation/acknowledgement criteria are met.
11. Introspection, PDP, task, approval, key-status, or policy uncertainty never silently grants protected access.
12. Emergency key compromise can disable the affected key/issuer at every PEP through a documented procedure.
13. Policy and assignment versions are monotonic; stale events cannot roll state backwards.
14. Adapter checks the actual operation and resource, not only a generic scope string.
15. Check-to-use races are closed with resource-side conditional operations where possible; otherwise residual risk is recorded.
16. Audit records preserve causal linkage across issuance, decision, revocation, Adapter execution, and external outcome.
17. Secrets, raw bearer tokens, private keys, and sensitive approval payloads are not written to ordinary logs.
18. Cache restart/recovery cannot re-enable expired or revoked positive decisions.

## 10. Proposed acceptance tests

No tests have been executed. These are future design-level test cases.

| ID | Scenario | Expected result |
|---|---|---|
| RF-01 | Valid token, active task, active approval, current policy | Allow only the requested in-scope action |
| RF-02 | Token expired | Deny |
| RF-03 | Token revoked but JWT signature/time claims still validate | Deny through revocation-aware state |
| RF-04 | Introspection says inactive | Deny |
| RF-05 | Positive introspection response cached, token revoked during cache window | Behavior matches explicitly approved maximum staleness; no hidden extension |
| RF-06 | Introspection endpoint unavailable | Protected write denied |
| RF-07 | Task cancelled after token issuance | Subsequent protected action denied |
| RF-08 | Agent assignment revoked while task remains active | Revoked agent denied |
| RF-09 | Approval withdrawn after Gateway permit but before Adapter execution | Adapter denies |
| RF-10 | Approval valid for a different parameter set or resource | Deny |
| RF-11 | Policy version changes after cached permit | Old permit rejected or re-evaluated according to approved policy |
| RF-12 | Resource version changes between decision and write | Conditional operation fails or Adapter denies |
| RF-13 | Signing key added to emergency denylist | Tokens under that key rejected by every PEP after documented propagation |
| RF-14 | Unknown key ID or issuer | Deny |
| RF-15 | Invalidation event duplicated or reordered | State remains monotonic and correct |
| RF-16 | Invalidation event dropped | Reconciliation detects stale local state within approved bound |
| RF-17 | Adapter restarts with persisted positive cache | Stale/expired/revoked permits are not restored as valid |
| RF-18 | Revocation occurs while external side effect is in flight | Outcome is recorded; cancellation/reconciliation follows documented semantics |
| RF-19 | Revocation endpoint returns success but one PEP has not updated | System does not claim global revocation completion |
| RF-20 | High-impact action attempted during PDP/task/approval store outage | Deny; no permit-on-error |
| RF-21 | Low-impact read-only operation during outage | Only explicitly approved degraded behavior is allowed |
| RF-22 | Token has correct signature but wrong audience | Adapter denies |
| RF-23 | Cache TTL exceeds token exp | Cache refuses to serve the expired response |
| RF-24 | Policy or assignment rollback event arrives late | Older version cannot overwrite newer version |

## 11. Open questions requiring owner input

1. What is the maximum acceptable revocation/freshness delay for each risk class? This must be an owner decision, not an arbitrary engineering default.
2. Which actions are Class 0, Class 1, and Class 2 in the first platform scope?
3. Which data classes are too sensitive for cached read authorization?
4. Is online state lookup acceptable for every Class 1/2 Adapter call, and what availability dependency is acceptable?
5. Does the initial platform need individual access-token revocation, or are task/assignment/approval epochs sufficient for most operational revocation?
6. What constitutes completion of emergency key revocation: issuer disabled, all PEPs acknowledged, cache cleared, and in-flight work reconciled?
7. Which external providers support ETag/version preconditions, idempotency, cancellation, or transactional conditional writes?
8. What read-only functions, if any, may remain available during PDP or state-store outages?
9. Which component owns the authoritative task, assignment, approval, policy, and workload status?
10. What is the recovery/reconciliation source of truth after an Adapter restart or missed event?

## 12. Reuse-first recommendation

**INFERENCE / preliminary direction:** Continue evaluating a hybrid model rather than choosing a single token mechanism:

- use standard JWT/OAuth validation for credential integrity, issuer, audience, token type, sender binding, and time bounds;
- use an authoritative state mechanism for task, assignment, approval, policy, and emergency revocation;
- enforce the action at the Adapter;
- permit bounded caching only where an owner-approved risk class and maximum staleness justify it;
- use push events to accelerate invalidation, with reconciliation to recover missed updates;
- fail closed for protected writes and high-impact operations when required evidence is unavailable.

This is a candidate architecture, not an approved stack. The actual choice between RFC 7662 introspection, local state/version checks, denylist, or a combination depends on deployment topology, call volume, authoritative-state ownership, and owner-approved freshness requirements. No benchmark or deployment evidence exists yet.

## 13. Evidence ledger

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| RFC 7662 defines an active-token introspection response | FACT | VERIFIED against standard text | RFC 7662 |
| RFC 7662 permits caching and warns of stale revocation state | FACT | VERIFIED against standard text | RFC 7662 |
| RFC 7009 acknowledges propagation delay across servers | FACT | VERIFIED against standard text | RFC 7009 |
| JWT local validation alone cannot observe arbitrary server-side task/approval changes | INFERENCE | Supported by mechanism boundaries | Requires state channel or online lookup |
| High-impact Adapter execution should revalidate current state | PROPOSAL | NOT IMPLEMENTED / NOT VERIFIED | Risk-based security design |
| Hybrid model is the best initial fit | INFERENCE | PROVISIONAL | No workload measurements or deployment inspection |
| Any numeric TTL/SLA is acceptable | UNKNOWN | NOT ESTABLISHED | Requires owner decision and risk analysis |
| Current VPS topology supports a specific mechanism | UNKNOWN | NOT INSPECTED | Explicitly out of scope |

## 14. Next loop

Next, perform an **authorization decision lifecycle and consistency evaluation**:
- authoritative ownership of task, assignment, approval, policy, and resource versions;
- consistency model and transaction boundaries;
- check-to-use race handling and conditional side effects;
- event delivery, replay, reconciliation, and restart recovery;
- decision-cache key design and invalidation dimensions;
- audit evidence needed to prove revocation completion.

Do not choose numeric TTLs or implement any mechanism until the owner defines risk-class boundaries and acceptable freshness/availability trade-offs.

---

## Change log

- **2026-12-07:** Initial Reuse-First evaluation created. Compared RFC 7662 introspection, RFC 7009 revocation, local JWT validation, denylist/key rotation, task/approval/policy state checks, and push invalidation. Defined conceptual risk classes, outage semantics, 18 proposed invariants, 24 proposed acceptance tests, evidence ledger, and next loop. No tests, installation, prototype, benchmark, deployment inspection, or implementation performed.
