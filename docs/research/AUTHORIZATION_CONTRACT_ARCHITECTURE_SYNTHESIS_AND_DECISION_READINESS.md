# Authorization Contract Architecture Synthesis & Decision Readiness

**Status:** Cross-document architecture synthesis; provisional design direction, not implementation approval  
**Date:** 2026-12-07  
**Repository branch:** \`claude/handoff-continuation-4dg4ec\`  
**Scope:** Domain-agnostic AI Engineering Platform  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No identity protocol composition, token schema, PDP, canonicalization implementation, consistency SLA, or runtime topology selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, penetration test, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive synthesis

This record reconciles the platform threat model, end-to-end tool-call trust sequence, Issuer–Adapter evaluation, adversarial delegation review, revocation/freshness evaluation, decision lifecycle/consistency evaluation, authorization contract/policy semantics evaluation, and adversarial authorization review.

### 1.1 Consolidated architecture direction

The most coherent direction supported across the records is a **policy-engine-agnostic, Adapter-enforced authorization architecture** with three distinct control planes:

1. **Identity and delegation plane:** establishes the authenticated immediate caller, originating workload, subject, actor/delegation chain, task assignment, and the authority to request downstream delegation.
2. **Authorization decision plane:** evaluates a normalized request against versioned policy and authoritative context, then returns one platform-level outcome: \`ALLOW\`, \`DENY\`, \`INDETERMINATE\`, or \`ERROR\`.
3. **Execution integrity plane:** the protected Adapter validates the decision against the actual caller and exact operation, checks freshness/approval/resource constraints, enforces the decision, and links the decision to the resulting side effect.

These are logical responsibilities, not necessarily three deployable services. Component boundaries and process topology remain open.

### 1.2 Core conclusion

A token, a PDP response, or a signed decision artifact is not by itself permission to execute. The Adapter is the final enforcement boundary and must independently validate:
- authenticated immediate caller and sender binding;
- issuer, audience, token/decision type, integrity, expiry, and contract version;
- task, assignment, actor/delegation and approval provenance;
- exact action, canonical resource identity, tenant boundary, and operation parameters;
- scope as a subset of upstream authority;
- policy and evidence versions/freshness required for the action's risk class;
- resource-side conditional/idempotency requirements;
- audit continuity between decision and actual operation.

### 1.3 What this synthesis does not establish

- No current DailyBot or platform deployment was inspected.
- No current implementation is proven to satisfy these controls.
- No protocol, token format, PDP, database, broker, event topology, TTL, SLA, or risk-class mapping is selected.
- No proposed invariant becomes an approved acceptance criterion merely because it appears in this synthesis.
- No live security test or implementation was performed.

## 2. Source records reconciled

| Source record | Contribution to synthesis | Important limitation |
|---|---|---|
| Agent Platform Threat Model & Trust Boundary Review | Eight trust boundaries; agent, Gateway, Issuer, data store, host, external tool, and proxy risks | Provisional; deployment facts not inspected |
| End-to-End Tool Call — Trust-Boundary Sequence & Security Invariants | Logical request sequence, PEP placement, security invariants, unresolved topology | No technology selected |
| Issuer–Adapter Trust Contract — Reuse-First Evaluation | Caller provenance, scope derivation, Adapter binding, logical context contract | Not a token schema or protocol decision |
| Adversarial Delegation Review | Compromised Gateway/Issuer, replay, scope widening, sender binding, compromise containment | Trust-anchor compromise remains a residual root risk |
| Revocation & Authorization Freshness | Expiry vs revocation, invalidation, risk-based freshness classes, outage semantics | No numeric TTL/SLA or mechanism selected |
| Authorization Decision Lifecycle & Consistency | Authoritative state ownership, outbox/events, versioning, TOCTOU, conditional execution | No broker, transaction topology, or consistency SLA selected |
| Authorization Decision Contract & Policy Semantics | Four outcomes, PARC-derived request, action catalog, parameter binding, PEP contract, policy lifecycle | No PDP or final wire schema selected |
| Adversarial Authorization Contract & Policy Evaluation | Identity substitution, canonicalization, diagnostics, schema skew, replay, domain catalog attacks | Design-level attack analysis; no live tests |

### 2.1 Reconciled terminology

The following identities must not be collapsed:
- **Immediate caller:** the workload/service authenticated on the current transport connection.
- **Originating workload:** the agent/workload from which the task execution originated, with an explicit evidence source.
- **Subject:** the entity on whose behalf access is requested.
- **Actor:** the current delegated actor performing the operation.
- **Sponsor/delegator:** the authority that granted or sponsored the delegation, if distinct.
- **Task:** the authoritative assignment/work item defining purpose and permitted scope.
- **PEP/Adapter:** the enforcement point protecting the resource or side effect.

The exact token claims and data model remain undecided. The semantic distinctions are not optional.

## 3. Consolidated logical architecture

### 3.1 Logical components

| Component / responsibility | Inputs | Required responsibility | Trust limitation |
|---|---|---|---|
| Workload identity boundary | Transport proof, registered workload | Authenticate immediate caller and bind it to a workload identity | Network location or request-body identity is insufficient |
| Task/assignment authority | Task, assignment, project, environment state | Own task lifecycle and agent-to-task grant revisions | Gateway must not invent or override authoritative task facts |
| Delegation Issuer | Authenticated exchange client, validated subject/actor evidence, authoritative task state | Issue only constrained, narrowed, audience-specific downstream authority | Issuer compromise is a trust-anchor failure |
| Policy Decision Point (PDP) | Normalized authorization request, policy and context versions | Evaluate policy and return engine result plus diagnostics | PDP output is not enforcement |
| Platform decision adapter | Engine response, diagnostics, contract version | Map engine semantics to four platform outcomes | Must not suppress critical diagnostics or coerce missing output to allow |
| Resource Adapter / PEP | Authenticated caller, decision/context, exact operation | Validate binding, freshness, scope, and execute only the authorized operation | A compromised Adapter can bypass its own enforcement |
| Authoritative state owners | Task, assignment, approval, identity, policy, resource state | Own writes and monotonic revisions for their facts | Projections/caches may lag |
| Audit/evidence service | Correlation IDs, decision, Adapter operation, provider result | Preserve causal evidence from request through side effect | Audit availability and tamper-resistance need separate design |

These are logical roles. Some may be co-located; splitting them into services is not implied.

### 3.2 End-to-end logical sequence

1. An agent workload establishes an authenticated connection to the Gateway or trusted entry boundary.
2. The entry boundary derives the immediate caller from transport/workload evidence, not from caller-supplied identity strings.
3. The Gateway resolves the task and assignment from authoritative state and verifies its own authority to request delegation.
4. The Issuer independently authenticates the exchange client, validates subject/actor evidence, retrieves authoritative task/approval state, and computes effective scope as an intersection of applicable grants and constraints.
5. The Issuer issues a downstream credential/context restricted to the intended Adapter audience and sender identity where supported.
6. The Adapter authenticates its immediate caller and validates the downstream credential/context, including issuer, audience, expiry, sender binding, and supported contract version.
7. The Adapter resolves the canonical action/resource/tenant identity and constructs the exact normalized operation model.
8. The platform authorization layer evaluates policy against authoritative or versioned context and maps the result to the platform four-state outcome.
9. The Adapter accepts only \`ALLOW\`; it checks decision binding against actual operation inputs and validates risk-dependent task, assignment, approval, policy, revocation, and resource freshness.
10. The Adapter performs the operation with conditional-write/idempotency protections where supported and required.
11. The Adapter records decision ID, operation binding, resource/provider request identifier, and actual outcome in correlated audit evidence.
12. Reconciliation resolves ambiguous provider outcomes, missed invalidations, duplicate events, and incomplete audit chains.

This sequence is a logical reference flow, not a deployed topology or approved API.

## 4. Consolidated authorization contract

### 4.1 Request semantics

A normalized authorization request conceptually includes:

- contract/schema version;
- authenticated immediate caller and evidence source;
- originating workload and provenance;
- subject and current actor;
- delegation chain and sponsor/delegator context;
- task and assignment references with authoritative revisions;
- project/domain/environment boundary;
- exact receiving PEP/Adapter audience;
- canonical action identifier and action-catalog version;
- canonical resource identity and tenant ownership/version;
- validated operation parameters and parameter-binding version;
- approval references and exact approval binding, when required;
- policy reference/version and required context/evidence revisions;
- request/correlation identifier.

This is a semantic field inventory only. It is not a JSON schema, JWT claim set, or wire protocol.

### 4.2 Four platform outcomes

| Outcome | Meaning | Execution eligible? |
|---|---|---|
| \`ALLOW\` | All required identity, policy, evidence, and contract checks support permission | Yes, only after PEP revalidation and enforcement |
| \`DENY\` | Explicit policy or authority refusal | No |
| \`INDETERMINATE\` | Required evidence is missing, stale, ambiguous, or incomplete | No |
| \`ERROR\` | Technical, protocol, schema, or evaluation processing failed | No |

Only \`ALLOW\` is eligible for execution. The PDP's native result must be mapped through an explicit adapter; a missing, unknown, malformed, or unsupported result must never default to ALLOW. Authorization denial remains distinct from business rejection and provider execution failure.

### 4.3 Decision artifact binding

A reusable decision artifact, if adopted, must be bound to at least:
- intended PEP/Adapter audience;
- authenticated caller or sender identity;
- subject, actor, task and delegation context;
- action and action-catalog version;
- canonical resource and tenant;
- canonical parameter binding and schema/canonicalization version;
- environment;
- policy version and evidence revisions;
- issue/expiry time and applicable freshness/revocation state;
- unique decision/request identifiers.

A signature proves integrity/provenance of the artifact; it does not prove that the current operation matches it or that the underlying authority remains current.

## 5. Consolidated invariants

The following are **candidate platform invariants** synthesized from the records. They require owner approval and later test traceability.

### Identity and delegation
1. Immediate caller identity is derived from authenticated transport/workload evidence.
2. Caller, originating workload, subject, actor, sponsor, and task remain distinct.
3. Issuer validates the exchange client and the subject/actor evidence independently.
4. Task, assignment, project, environment, approval, and workload status are read from their authoritative owners.
5. Effective scope is the intersection of subject/task grant, actor delegation, Adapter capability, resource constraints, and owner policy.
6. Each downstream hop narrows or preserves authority; no hop widens it.
7. Each credential/decision is restricted to its intended audience and sender binding where supported.
8. Token exchange does not imply input-token invalidation unless explicit consumption semantics are implemented.
9. Issuer exposes constrained issuance operations, not arbitrary signing.

### Policy and decision
10. Platform outcomes are exactly ALLOW, DENY, INDETERMINATE, and ERROR.
11. Only ALLOW is eligible for execution; all uncertainty and processing failures are non-executable.
12. Policy-engine semantics are mapped through a versioned adapter with required diagnostics preserved.
13. Missing/undefined/malformed policy output never becomes allow.
14. Shared action semantics and risk classes are platform-governed.
15. Domain modules cannot lower shared action risk or redefine platform authorization semantics.
16. Policy and action-catalog versions are immutable, identifiable, reviewed, and auditable.

### Resource and operation binding
17. Resource authorization uses canonical resolved identity and authoritative tenant ownership.
18. Duplicate/ambiguous inputs and unsupported schema values are rejected before evaluation.
19. Parameter binding is derived from the validated operation model; Adapter recomputes it from the actual execution payload.
20. PDP and PEP agree on request, action-catalog, schema, and canonicalization versions.
21. Approval is bound to the exact actor, task, action, resource, parameters, environment, and validity window.
22. Decision artifacts cannot be replayed across PEP audiences, tasks, environments, resources, actions, or parameter sets.

### Freshness, execution, and evidence
23. Token expiry, token revocation, task validity, approval validity, policy freshness, and resource version are separate dimensions.
24. Each mutable security fact has one authoritative owner and monotonic revision/epoch.
25. Events and caches accelerate invalidation but are not the sole correctness mechanism unless their guarantees are proven.
26. High-impact/irreversible operations validate required current state at the execution boundary.
27. Resource-side conditional operations/fencing/idempotency are used where provider capabilities and risk require them.
28. Revocation races and already in-flight external operations have explicit cancellation/reconciliation semantics.
29. Emergency deny has precedence over ordinary permits and domain policy.
30. Decision and actual side effect are causally linked in audit evidence.

## 6. Reconciled consistency and freshness model

### 6.1 One authority per mutable fact

Provisional ownership model:

| Mutable fact | Candidate authoritative owner | Consumers may maintain |
|---|---|---|
| Task lifecycle revision | Task service/authority | Versioned projections |
| Agent-to-task assignment | Assignment authority | Cached grant projection |
| Human approval status/revision | Approval authority | Approval reference projection |
| Workload enablement/credential generation | Identity authority | Short-lived status cache |
| Policy and action-catalog active version | Policy/catalog authority | Immutable local bundles and active-version cache |
| Resource state/version | Resource owner/provider | ETag/version observation |
| Decision and execution outcome | Decision/Adapter audit authority | Searchable audit projections |

Owner boundaries and storage layout require architecture decisions. Avoid competing writers and implicit last-write-wins for security-sensitive revocation or approval facts.

### 6.2 Candidate risk classes

| Class | Illustrative operation profile | Candidate freshness posture | Unresolved |
|---|---|---|---|
| Class 0 | Read-only / low impact | Short-lived credential and bounded cached context may be acceptable | Data sensitivity and maximum staleness |
| Class 1 | Reversible write | Revalidate task/policy near execution; approval caching only under explicit constraints | Exact revalidation dimensions and conditional provider support |
| Class 2 | High-impact / irreversible | Synchronous task, approval, policy, and revocation checks immediately before side effect; conditional/atomic resource operation where possible | Exact class mapping, outage behavior, latency budget, provider capability |

These are conceptual classes, not an approved action classification or numeric SLA. A preflight recheck does not eliminate TOCTOU if state can change before a remote side effect. Resource-side conditional writes protect resource versions only; they do not atomically include platform task/approval/policy state unless the resource participates in that transaction.

### 6.3 Events and reconciliation

A transactional outbox is a candidate for atomically recording local state mutation and its event. Consumers must be idempotent and handle duplicate/reordered messages using monotonic versions. Event delivery is an acceleration path; authoritative version checks and reconciliation remain required unless stronger delivery guarantees are demonstrated.

No broker, event bus, database topology, or outbox implementation is selected.

## 7. Technology and mechanism decision matrix

| Concern | Reusable candidates already evaluated | Current synthesis | Decision status |
|---|---|---|---|
| Workload identity | mTLS, UDS peer credentials, workload identity infrastructure | Require authenticated caller identity independent of body claims | Protocol/topology OPEN |
| Delegation | Minimal internal contract, RFC 8693 token exchange | Require authoritative task validation, constrained issuance, scope intersection | Composition OPEN |
| Sender constraint | RFC 8705 certificate-bound tokens; RFC 9449 DPoP | Use where threat model and deployment support justify it | Mechanism OPEN |
| Authorization API | AuthZEN | Candidate interoperability boundary, not a complete context/identity contract | OPEN |
| Policy engine | Cedar, OPA | Keep platform contract engine-agnostic until requirements and tests are stable | PDP OPEN |
| Policy diagnostics | Cedar diagnostics; OPA decision document/errors | Critical evaluation errors cannot produce ALLOW | Mapping details OPEN |
| Token/revocation state | RFC 7662 introspection, RFC 7009 revocation, local JWT validation, key rotation/denylist | Expiry and revocation remain distinct; high-impact actions require current state | Mechanism/TTL OPEN |
| Canonicalization | RFC 8785 JCS plus typed domain schemas | JCS only candidate serialization layer; not semantic canonicalization | OPEN |
| State propagation | Synchronous authoritative read, outbox, events, projections, reconciliation | Hybrid is plausible; caches/events cannot be sole correctness source without evidence | Topology OPEN |
| TOCTOU | Conditional requests/ETag, atomic local mutation, fencing, idempotency, saga | Provider capability inventory required | OPEN |
| Audit | Correlation IDs, decision artifact, Adapter operation evidence | Link decision to actual side effect and provider outcome | Schema/storage OPEN |

Standards-derived context:
- RFC 9700 recommends sender-constrained and audience-restricted access tokens to reduce replay risk; it does not select a platform-specific composition. <Cite refs={["turn767946search0","turn767946search2"]}/>
- RFC 7662 defines token introspection and explicitly leaves caching trade-offs to system designers; it does not provide a universal freshness TTL. <Cite refs={["turn767946search4","turn767946search6"]}/>
- NIST SP 800-207 separates policy decision and enforcement responsibilities and emphasizes resource-focused access control; this supports the logical PDP/PEP distinction, not a specific service topology. <Cite refs={["turn767946search9","turn767946search36"]}/>
- RFC 8693 provides subject/actor token-exchange concepts and a delegation-chain representation; it does not by itself establish the platform's authoritative task assignment, approval, or policy semantics. <Cite refs={["turn767946search40","turn767946search37"]}/>

## 8. Owner decisions still required

These questions cannot be answered from the existing research records alone.

| ID | Owner decision | Why it matters | Evidence needed before decision |
|---|---|---|---|
| OD-01 | What is the authoritative source of originating workload identity and task provenance? | Prevents Gateway assertion from becoming sole trust root | Deployment identity and orchestration evidence |
| OD-02 | Which identity/delegation protocol composition is acceptable? | Determines token exchange, sender binding, and Adapter authentication | Threat model, deployment constraints, interoperability requirements |
| OD-03 | Is AuthZEN required as an interoperability API or is an internal PDP contract sufficient? | Affects API boundary and context transport | Candidate integration inventory and requirements |
| OD-04 | Which PDP, if any, meets language, policy, operational, and diagnostics requirements? | Avoids premature engine selection | Stable policy semantics, candidate evaluation, later controlled tests |
| OD-05 | What action/resource/parameter schema and canonicalization rules apply? | Required for exact operation binding | Domain action catalogs and representative typed payloads |
| OD-06 | What are the Class 0/1/2 action boundaries? | Drives freshness, approval, and outage behavior | Business impact, reversibility, regulatory/owner requirements |
| OD-07 | What maximum staleness is acceptable per state dimension and risk class? | Determines TTL, introspection, cache, and synchronous checks | Risk acceptance and latency/availability evidence |
| OD-08 | Which actions require approval, and what is the approval authority? | Prevents approval laundering | Governance and action catalog |
| OD-09 | What happens to in-flight operations after revocation or cancellation? | External calls may not be cancellable | Provider capability and recovery model |
| OD-10 | Which resource providers support conditional writes, idempotency, and outcome lookup? | Determines TOCTOU and recovery controls | Provider/API inventory |
| OD-11 | What is the audit retention, integrity, and access model? | Required for accountability and incident response | Compliance and operational requirements |
| OD-12 | Which emergency-deny authority can supersede active policy? | Defines incident containment | Owner governance and separation of duties |
| OD-13 | What is the trust model and recovery process for Issuer/policy signing-key compromise? | Root-of-trust compromise cannot be solved by normal token validation | Key custody, independent approval, rotation/revocation drill design |
| OD-14 | What availability/latency trade-off is acceptable for synchronous high-impact checks? | Fail-closed can affect service availability | Workload SLOs and risk appetite |

No owner decision is inferred or silently selected in this document.

## 9. Minimum evidence before an implementation proposal

A later implementation proposal should not begin until the following evidence exists and is reviewed:

### Gate A — Semantics
- approved definitions of caller, subject, actor, sponsor, task, resource, action, scope, approval, and PEP;
- approved four-state mapping and reason-code behavior;
- approved action catalog ownership and risk classification;
- approved parameter/resource normalization rules;
- approved unknown-field, missing-field, and diagnostics behavior.

### Gate B — Trust and protocol
- documented originating workload/task provenance;
- threat-reviewed Issuer exchange-client authentication and scope derivation;
- selected sender-binding and audience model, or documented rationale for alternatives;
- constrained issuance and issuer-compromise containment design;
- token/decision replay and revocation semantics.

### Gate C — Freshness and execution
- authoritative owner for each mutable fact;
- risk-class freshness requirements and outage semantics;
- resource-provider capability inventory;
- TOCTOU, in-flight cancellation, idempotency, and reconciliation design;
- cache/event correctness assumptions and versioning rules.

### Gate D — Verification design
- traceability from each invariant to positive, negative, boundary, adversarial, and failure-injection tests;
- cross-language parser/canonicalization test vectors;
- PDP adapter conformance tests;
- PEP bypass and alternate-route tests;
- decision replay, revocation race, stale-state, and duplicate-event tests;
- independent review and verification plan.

### Gate E — Operational authorization
- explicit owner approval for scope, implementation, dependencies, and test environment;
- separate security review and operational risk acceptance;
- Stage 0 closure and any relevant platform execution gates satisfied;
- explicit deployment/production approval remains separate from implementation approval.

Passing these gates would permit an implementation proposal to be considered; it would not itself authorize production deployment.

## 10. Conflicts, gaps, and reconciliation outcomes

| Topic | Potential ambiguity across records | Reconciled direction |
|---|---|---|
| Token validity vs authorization | Valid credential could be misread as current permission | Credential validity is necessary but not sufficient; task, approval, policy, and resource state are separate |
| PDP result vs execution | PDP ALLOW could be treated as direct execution authorization | Adapter is final enforcement point; ALLOW is only eligible after PEP validation |
| Gateway trust | Gateway may authenticate the agent but is also in the threat model as compromised | Gateway claims alone are insufficient if Gateway is a potential adversary; Issuer needs independent authoritative evidence |
| Token exchange vs one-time use | Exchange could be mistaken for consuming/revoking source token | No implicit one-time semantics; explicit replay/consumption design required |
| Sender constraint vs compromise | mTLS/DPoP could be treated as protection from a compromised trusted Gateway | Sender binding limits token replay by other parties; it does not neutralize a compromised authorized holder |
| Fail closed vs fail stop | Any dependency outage could stop every platform function | Protected actions fail closed; safe diagnostics/health functions may remain under separately approved rules |
| Freshness recheck vs atomicity | Immediate preflight could be treated as eliminating TOCTOU | It narrows but does not remove race; use resource-side conditional/atomic capabilities where available |
| Cache/event invalidation | Event-driven cache could become source of truth | Authoritative revisions and reconciliation remain correctness controls |
| JCS vs semantic canonicalization | Deterministic JSON could be mistaken for semantic equivalence | JCS is serialization only; typed schemas and authoritative resource resolution remain necessary |
| Risk classes | Conceptual Class 0/1/2 could be read as approved mapping | Classes are placeholders pending owner-approved action mapping and freshness requirements |

## 11. Evidence ledger

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| Existing research consistently supports Adapter-side enforcement | INFERENCE | PROVISIONAL, cross-record corroborated | Logical design records; no implementation verified |
| Caller, subject, actor, sponsor, and task must remain distinct | INFERENCE | PROPOSED | Trust-contract and adversarial records |
| Scope should be intersected across task, delegation, Adapter, resource, and owner constraints | INFERENCE | PROPOSED | Issuer and delegation reviews |
| Four platform outcomes provide a stable wrapper over different PDP semantics | INFERENCE | PROPOSED | Contract evaluation; not owner-approved |
| High-impact operations require stronger freshness than low-impact reads | INFERENCE | PROPOSED | Revocation and consistency evaluations |
| Events/caches alone guarantee current authorization state | UNKNOWN | NOT ESTABLISHED | Delivery and reconciliation guarantees not implemented/tested |
| Current deployment implements these controls | UNKNOWN | NOT INSPECTED | Explicitly out of scope |
| Any particular token/PDP/database/broker topology is best | UNKNOWN | NOT ESTABLISHED | Owner constraints and controlled evaluation absent |
| All proposed invariants are mutually complete and sufficient | UNKNOWN | NOT ESTABLISHED | Independent review and traceability remain |

## 12. Reuse-first outcome

**Reuse as architectural principles:** authenticated workload identity; explicit delegation provenance; audience/sender restriction where supported; policy-engine-agnostic contract; Adapter-side PEP; authoritative state ownership; versioned evidence; bounded freshness; conditional execution where supported; structured audit.

**Adapt before use:** RFC 8693 token exchange, RFC 8705 mTLS, RFC 9449 DPoP, AuthZEN, Cedar, OPA, RFC 7662 introspection, RFC 7009 revocation, RFC 8785 JCS, transactional outbox, conditional HTTP requests. Each addresses a specific mechanism and must be composed with platform semantics.

**Defer:** selecting protocol composition, token schema, PDP, canonicalization implementation, numeric TTL/SLA, database/event topology, and provider-specific execution strategy.

**Reject as unsafe assumptions:** token validity equals authorization; Gateway request claims are authoritative; PDP ALLOW equals execution; signature alone prevents replay; scope may widen downstream; cache invalidation alone proves freshness; a preflight check eliminates TOCTOU; JCS defines business-semantic equivalence; domain modules can self-assign shared risk semantics.

## 13. Next loop

Next, perform an **Authorization Implementation Readiness Gap Analysis** without implementing:
- map each consolidated invariant to an owner decision, authoritative evidence source, enforcement point, and proposed test;
- identify missing requirements and test coverage gaps;
- produce a prioritized blocker register and implementation-readiness scorecard with explicit “not assessable” where evidence is absent;
- define the smallest safe future evaluation scope after Stage 0 gates, without authorizing it now.

No installation, prototype, benchmark, live security test, deployment inspection, or runtime changes. Stage 0 and operational guardrails remain unchanged.

---

## Change log

- **2026-12-07:** Initial cross-document synthesis created. Reconciled eight research records into three control planes, a logical end-to-end flow, consolidated authorization contract, 30 candidate invariants, risk/freshness and consistency direction, technology decision matrix, 14 owner decisions, minimum evidence gates, conflict resolution, evidence ledger, and next loop. No tests, installation, prototype, benchmark, penetration test, deployment inspection, or implementation performed.
