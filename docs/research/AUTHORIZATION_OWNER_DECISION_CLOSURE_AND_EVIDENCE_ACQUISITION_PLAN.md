# Authorization Owner Decision Closure & Evidence Acquisition Plan

**Status:** Decision packet and evidence plan; no owner decisions recorded as approved  
**Date:** 2026-12-07  
**Branch:** \`claude/handoff-continuation-4dg4ec\`  
**Inputs:** Authorization Contract Architecture Synthesis & Decision Readiness; Authorization Implementation Readiness Gap Analysis  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation/research only. No installation, prototype, benchmark, penetration test, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive outcome

This plan converts OD-01 through OD-14 into decision packets, separates documentary decisions from decisions requiring owner/business input or external evidence, and proposes a dependency-aware closure order.

### 1.1 Key finding

The fourteen items are not all the same kind of decision:

- **Design principles that can be recommended now:** retain a policy-engine-agnostic contract; preserve the four platform outcomes; enforce at the Adapter/PEP; keep caller/subject/actor/task distinct; require monotonic scope narrowing; treat cache/events as acceleration rather than sole correctness; do not treat JCS as semantic canonicalization.
- **Decisions that require owner ratification:** authorization vocabulary and outcome semantics; action/risk ownership; approval authority; emergency-deny authority; audit governance.
- **Decisions that require deployment/provider evidence:** originating workload provenance, actual identity/delegation mechanism, provider conditional/idempotency/cancellation capabilities, key custody/recovery, and authoritative state ownership.
- **Decisions that require business-risk/SLO input:** risk-class boundaries, maximum staleness, availability/latency trade-offs, and in-flight cancellation expectations.

None of the above is recorded as owner-approved merely by this plan.

### 1.2 Recommended sequencing

1. Ratify semantic guardrails that do not depend on deployment specifics.
2. Collect identity, task, provider, key-management, and state-owner facts without changing systems.
3. Obtain business/governance decisions for action risk, approval, emergency deny, audit, and freshness.
4. Only then select protocol/PDP/provider mechanisms.
5. Keep implementation blocked until Stage 0 closure and separate approval.

## 2. Decision classes

| Class | Meaning | Closure method |
|---|---|---|
| D — Design ratification | Architecture principle is sufficiently supported by existing research, but owner must accept it | Owner records accepted/rejected/modified with rationale |
| E — Evidence-dependent | Requires factual information about current deployment, infrastructure, provider, or key custody | Evidence owner supplies source-of-truth artifact; reviewer validates provenance and date |
| B — Business/governance decision | Requires risk appetite, business policy, compliance, authority, or SLO choice | Owner decides after options/trade-offs and records accountable authority |
| T — Technical selection | Requires stable requirements and comparative candidate evaluation | Decide only after D/E/B prerequisites; later controlled evaluation may be required |

A decision can span multiple classes. No technical selection should precede its semantic and evidence prerequisites.

## 3. OD-01 through OD-14 decision packets

### OD-01 — Authoritative source of originating workload identity and task provenance

**Class:** E + D  
**Question:** What system is authoritative for the originating workload identity and the assignment linking that workload to a task?

**Options to evaluate**
- A. Orchestrator-issued workload/task attestation, validated independently by the Issuer.
- B. Gateway-authenticated workload identity plus authoritative task lookup, with Gateway explicitly treated as an attester whose compromise limits are accepted.
- C. Workload-held task credential cryptographically bound to workload proof-of-possession, with Issuer validating assignment and token provenance.
- D. Hybrid: orchestrator/identity registry establishes workload; task authority establishes assignment; Gateway transports but does not authoritatively invent either fact.

**Current research-supported direction:** D is the strongest separation of responsibilities as a design hypothesis. Existing records explicitly warn that Gateway assertion alone is insufficient if Gateway is in the threat model as compromised.

**Required evidence request**
- Workload registration and identity issuance flow.
- Task creation/assignment source of truth.
- How workload identity is bound to the task at assignment time.
- Trust boundary and compromise assumptions for orchestrator, Gateway, and Issuer.
- Credential lifecycle and revocation path.

**Evidence owner:** Platform identity/orchestration owner (role; individual not identified).  
**Decision owner:** Platform owner.  
**Acceptance criteria**
- Each provenance field has one authoritative source.
- Issuer can validate assignment without trusting free-form Gateway claims.
- The model explains workload disablement, reassignment, task cancellation, and replay.
- Compromise of one component and residual authority are explicit.

**Dependencies:** OD-02, OD-13, OD-07.  
**Priority:** P0.  
**Current status:** OPEN — no deployment evidence inspected.

### OD-02 — Identity/delegation protocol composition

**Class:** E + T  
**Question:** Which mechanism authenticates the immediate caller, proves delegated context, binds sender/audience, and transports task authority?

**Options to evaluate**
- A. Minimal internal delegation contract over authenticated service-to-service transport.
- B. RFC 8693 token exchange plus explicit sender/audience constraints and platform task validation.
- C. Workload identity credential plus proof-of-possession and a separate authorization context.
- D. Hybrid composition selected by trust boundary and deployment capability.

**Current research-supported direction:** Keep semantics independent of protocol. RFC 8693 is a candidate exchange mechanism, not the source of task or approval truth. Sender constraint is useful where supported but does not neutralize a compromised authorized holder.

**Required evidence request**
- Existing service-to-service authentication and workload identity mechanisms.
- Gateway/Issuer/Adapter deployment topology and network trust.
- Certificate/key custody, rotation, and revocation capabilities.
- Language/runtime interoperability and supported libraries.
- Audience and sender-binding capabilities of each receiving Adapter.

**Evidence owner:** Platform identity/security engineering (role).  
**Decision owner:** Platform owner with security review.  
**Acceptance criteria**
- Immediate caller is authenticated independently from body claims.
- Every delegation hop has an explicit issuer, audience, subject/actor semantics, scope, and sender-binding rule.
- Arbitrary signing is impossible through the public Issuer API.
- Replay, rotation, revocation, and compromise behavior are documented.

**Dependencies:** OD-01, OD-13; OD-05 for operation binding.  
**Priority:** P0.  
**Current status:** OPEN — no protocol composition selected.

### OD-03 — AuthZEN interoperability API vs internal PDP contract

**Class:** D + T  
**Question:** Is cross-product/third-party PDP interoperability a requirement now, or is an internal platform contract sufficient?

**Options to evaluate**
- A. Internal versioned request/response contract; adapters can be added later.
- B. AuthZEN as the external PDP/PEP interoperability boundary, with platform context and error wrapper.
- C. Internal contract first, with an AuthZEN adapter only when a concrete integration requires it.

**Current research-supported direction:** C is the conservative default hypothesis. AuthZEN's boolean decision response does not itself define the platform's identity provenance, four-state error model, parameter binding, or freshness semantics.

**Required evidence request**
- Known/current/future PDP consumers and integrations.
- Interoperability requirements and external conformance obligations.
- Whether policy decisions must be exchanged across independent administrative domains.

**Evidence owner:** Platform architecture/product integration (role).  
**Decision owner:** Platform owner.  
**Acceptance criteria**
- The chosen boundary preserves platform four-state outcomes and diagnostics.
- Identity/task context provenance remains independently validated.
- No protocol-specific semantics leak into domain action definitions.

**Dependencies:** Stable semantic contract; OD-04.  
**Priority:** P1 for bounded internal evaluation; P0 if external interoperability is a launch requirement.  
**Current status:** OPEN — consumer inventory absent.

### OD-04 — PDP selection

**Class:** T  
**Question:** Which policy engine, if any, meets the stable contract, language/runtime, policy authoring, diagnostics, and operational requirements?

**Options to evaluate**
- A. Cedar.
- B. OPA.
- C. Another existing engine discovered through requirements-led evaluation.
- D. Defer engine selection and use a fake PDP only in a future isolated contract conformance exercise.

**Current research-supported direction:** D until semantic and integration requirements stabilize. Cedar/OPA have materially different evaluation/error semantics; neither is selected by this plan.

**Required evidence request**
- Action/resource schema and representative policies.
- Policy language requirements and policy authoring/review workflow.
- Runtime/language deployment constraints.
- Diagnostics, performance, availability, and bundle lifecycle requirements.
- Candidate-specific conformance results in an approved test environment.

**Evidence owner:** Security architecture and platform engineering (roles).  
**Decision owner:** Platform owner after security/engineering recommendation.  
**Acceptance criteria**
- Candidate maps explicitly to ALLOW/DENY/INDETERMINATE/ERROR.
- Undefined, malformed, missing, and diagnostic-error cases are non-permissive.
- Versioning, rollback, testing, and independent review are supported.
- Candidate passes the approved conformance suite.

**Dependencies:** OD-03, OD-05, OD-06, OD-11.  
**Priority:** P1 for a synthetic contract exercise; P0 before real policy implementation.  
**Current status:** DEFERRED — no engine selection.

### OD-05 — Action/resource/parameter schema and canonicalization

**Class:** D + E + T  
**Question:** What is the typed semantic contract for action identifiers, resource identity, tenant ownership, operation parameters, and canonical binding?

**Options to evaluate**
- A. Platform-owned shared action vocabulary with versioned domain-specific action catalogs and typed schemas.
- B. Domain-owned action catalogs constrained by platform-enforced semantic/risk metadata.
- C. Hybrid: platform owns shared semantics and governance; domain modules contribute namespaced action/resource schemas.

**Current research-supported direction:** C. Use JCS only as a candidate deterministic serialization layer for compatible JSON payloads; do not equate it with domain-semantic normalization.

**Required evidence request**
- Representative operations from each intended domain.
- Resource identifier and tenant ownership model.
- Money/quantity/precision requirements.
- Null/absent/default/array semantics.
- Unicode and opaque identifier rules.
- Exact mapping from Adapter input to provider request.

**Evidence owner:** Domain owners and platform architecture (roles).  
**Decision owner:** Platform owner; domain owners approve domain schemas.  
**Acceptance criteria**
- Action IDs are namespaced and immutable/versioned.
- Shared action class and risk cannot be downgraded by a domain module.
- Resource identity resolves authoritatively to tenant ownership.
- Every operation has a typed parameter schema and explicit canonicalization version.
- Adapter can recompute binding from actual execution inputs.
- Cross-language golden vectors cover supported types and edge cases.

**Dependencies:** OD-06, OD-08, OD-10.  
**Priority:** P0.  
**Current status:** OPEN — no representative domain schemas supplied.

### OD-06 — Class 0/1/2 action boundaries

**Class:** B + D  
**Question:** Which actions are read-only/low impact, reversible writes, or high-impact/irreversible?

**Options to evaluate**
- A. Central platform risk taxonomy with domain mapping and owner approval.
- B. Domain risk labels under platform-defined minimum floors and non-downgrade rules.
- C. Hybrid: platform defines mandatory risk floors and domains may raise, never lower, the class.

**Current research-supported direction:** C as a governance pattern, not an accepted risk policy.

**Required evidence request**
- Action inventory by domain.
- Impact, reversibility, financial/data/privacy/security consequence.
- Recovery/compensation capability.
- Regulatory/compliance constraints and human approval requirements.

**Evidence owner:** Each domain owner; security/risk reviewer.  
**Decision owner:** Platform owner with domain/business owners.  
**Acceptance criteria**
- Every action has an explicit risk class and rationale.
- Domain cannot downgrade platform minimum risk.
- Class drives approval, freshness, outage, audit, and conditional execution requirements.
- Unclassified action defaults to non-executable.

**Dependencies:** OD-05, OD-07, OD-08, OD-14.  
**Priority:** P0.  
**Current status:** OPEN — no business impact mapping supplied.

### OD-07 — Maximum staleness per state dimension and risk class

**Class:** B + E  
**Question:** How stale may workload, task, assignment, approval, policy, key, and resource evidence be at the moment of execution?

**Options to evaluate**
- A. Synchronous authoritative read for every protected operation.
- B. Risk-tiered policy: bounded cache for low-risk reads; near-execution checks for writes; synchronous/conditional controls for high-impact actions.
- C. Event-driven invalidation plus bounded cache, with authoritative version confirmation for sensitive operations.
- D. Hybrid selected independently per state dimension and action class.

**Current research-supported direction:** D; no numeric TTL/SLA is supported by current documents.

**Required evidence request**
- State change/revocation frequency and propagation characteristics.
- Maximum tolerable stale-positive window by consequence.
- Latency and availability SLOs.
- Authoritative API availability and version semantics.
- Cache invalidation/reconciliation guarantees.

**Evidence owner:** Owners of task, approval, identity, policy, and resource state; SRE/platform operations (roles).  
**Decision owner:** Platform owner and business risk owner.  
**Acceptance criteria**
- Each state dimension has a maximum age or mandatory synchronous check.
- Outage behavior is explicit per risk class.
- Positive cache never outlives token/decision expiry or applicable freshness bound.
- Event loss/reordering is recoverable through version checks/reconciliation.

**Dependencies:** OD-06, OD-08, OD-14, OD-10.  
**Priority:** P1 after risk mapping; P0 for high-impact execution design.  
**Current status:** OPEN — no freshness SLO or measurements.

### OD-08 — Approval-required actions and approval authority

**Class:** B  
**Question:** Which actions require human approval, who can approve, and what exact operation is approved?

**Options to evaluate**
- A. Platform-defined mandatory approval classes plus domain-specific stricter requirements.
- B. Domain-defined approval rules subject to platform minimum controls and non-downgrade policy.
- C. Hybrid with a central approval authority/registry and domain-specific approval policy.

**Current research-supported direction:** A/C are compatible; owner governance is required to choose.

**Required evidence request**
- Action catalog and risk classification.
- Human roles/authority and separation-of-duties rules.
- Approval revocation, expiry, delegation, and reuse semantics.
- Required approval evidence/retention.

**Evidence owner:** Business/domain owners and governance/compliance (roles).  
**Decision owner:** Authorized human owner/governance authority.  
**Acceptance criteria**
- Approver authority is verifiable and distinct from requester where required.
- Approval binds actor, task, action, resource, exact parameters, environment, and validity window.
- Approval revocation and one-time/reusable semantics are explicit.
- Missing/ambiguous approval is non-executable.

**Dependencies:** OD-05, OD-06, OD-07, OD-11.  
**Priority:** P0 for any action requiring approval.  
**Current status:** OPEN — no approval policy/authority evidence.

### OD-09 — In-flight operations after revocation/cancellation

**Class:** B + E  
**Question:** What should happen when task/approval/identity/policy is revoked after authorization but while an external operation is in flight?

**Options to evaluate**
- A. Best-effort cancellation if provider supports it, followed by outcome reconciliation.
- B. Allow already-submitted operation to complete but mark as in-flight-at-revocation and trigger remediation.
- C. Hold/queue before irreversible commit and revalidate at commit boundary.
- D. Per-action policy based on provider cancellation and business consequence.

**Current research-supported direction:** D. A generic promise that revocation cancels an already-submitted external request is unsafe.

**Required evidence request**
- Provider cancellation/abort semantics.
- Request acceptance vs completion lifecycle.
- Outcome lookup and idempotency behavior.
- Compensation/reversal availability.
- Queue and worker cancellation semantics.

**Evidence owner:** Integration/provider owner and domain operations (roles).  
**Decision owner:** Domain/business owner with platform risk approval.  
**Acceptance criteria**
- Each action documents its cancellation point and irreversible boundary.
- Unknown outcome is reconciled before retry.
- Revocation handling and residual effects are auditable.
- No false claim of cancellation where provider cannot guarantee it.

**Dependencies:** OD-06, OD-07, OD-10, OD-11.  
**Priority:** P1.  
**Current status:** OPEN — provider behavior unknown.

### OD-10 — Provider conditional writes, idempotency, and outcome lookup

**Class:** E + T  
**Question:** Which providers support resource-version preconditions, idempotency keys, cancellation, and operation outcome lookup?

**Options to evaluate**
- A. Native provider conditional write/ETag/version and idempotency support.
- B. Adapter-side serialization/locking where provider lacks native support, with explicitly documented residual race.
- C. Workflow reservation/fencing and reconciliation where provider validates fencing/version tokens.
- D. Per-provider hybrid; do not claim atomicity where provider cannot enforce it.

**Current research-supported direction:** D. Provider capabilities must be inventoried; a local lock or lease alone does not close remote TOCTOU.

**Required evidence request**
- Provider API documentation and version.
- Conditional request semantics.
- Idempotency scope, retention, and duplicate response behavior.
- Cancellation and outcome lookup endpoints.
- Rate limits, retry guidance, and partial-failure semantics.

**Evidence owner:** Integration owner/provider owner (role).  
**Decision owner:** Platform/domain architecture after evidence review.  
**Acceptance criteria**
- Capability matrix is provider- and operation-specific.
- Each unsupported capability has a documented compensating control and residual risk.
- Retry cannot create duplicate irreversible side effects.
- Conditional operation binds the same resource version used in authorization where supported.

**Dependencies:** OD-05, OD-06, OD-09.  
**Priority:** P1.  
**Current status:** OPEN — no provider inventory.

### OD-11 — Audit retention, integrity, and access model

**Class:** B + E  
**Question:** What authorization and execution evidence must be retained, for how long, protected from whom, and accessible to which roles?

**Options to evaluate**
- A. Central append-only audit service with restricted writers/readers.
- B. Domain-local audit plus central correlation index.
- C. Hybrid: central security event ledger plus domain-specific business records.

**Current research-supported direction:** C is a plausible separation of security and business evidence; retention, immutability, and access rules require owner/compliance input.

**Required evidence request**
- Applicable legal/compliance obligations and retention periods.
- Data minimization/privacy constraints.
- Audit reader/writer roles.
- Tamper-evidence and key custody requirements.
- Incident investigation and export needs.

**Evidence owner:** Security operations, compliance/privacy, domain owners (roles).  
**Decision owner:** Governance/compliance authority and platform owner.  
**Acceptance criteria**
- Decision, policy version, actor/task, operation binding, Adapter request, provider outcome, and correlation ID are linked.
- Secrets and unnecessary sensitive payloads are excluded/redacted.
- Retention, deletion, legal hold, and access are explicit.
- Audit integrity and access are independently reviewable.

**Dependencies:** OD-08, OD-12, OD-13.  
**Priority:** P1.  
**Current status:** OPEN — no retention/governance requirements supplied.

### OD-12 — Emergency-deny authority and precedence

**Class:** B  
**Question:** Who can activate emergency deny, which scopes can it cover, and how is activation/revocation governed?

**Options to evaluate**
- A. Central platform security authority with audited break-glass process.
- B. Separate security authority plus designated business owner co-approval for broad scopes.
- C. Automated emergency deny triggers within tightly bounded, pre-approved conditions plus human review.

**Current research-supported direction:** Emergency deny must be higher-trust than ordinary permits and domain policy; exact authority and separation of duties are owner decisions.

**Required evidence request**
- Governance roles and on-call escalation.
- Scope of emergency action (global, tenant, project, domain, action, identity, key).
- Activation and propagation mechanisms.
- Recovery/rollback and audit requirements.

**Evidence owner:** Security governance/incident response (role).  
**Decision owner:** Authorized platform/security owner.  
**Acceptance criteria**
- Emergency deny cannot be overridden by ordinary permit or domain policy.
- Activation authority, scope, reason, expiry/review, and revocation are explicit.
- Emergency path remains fail-safe under partial dependency outage.
- Every use is audited and independently reviewed.

**Dependencies:** OD-11, OD-13, OD-07.  
**Priority:** P1.  
**Current status:** OPEN — no authority model.

### OD-13 — Issuer/policy signing-key compromise trust and recovery

**Class:** E + B + T  
**Question:** How are Issuer and policy-signing keys protected, compromised, revoked, replaced, and recovered?

**Options to evaluate**
- A. Managed KMS/HSM with constrained signing permissions and audited rotation.
- B. Dedicated signing service with key isolation and dual control.
- C. Hybrid key custody with offline/root recovery authority and online constrained signing.
- D. Existing organization-standard key management if it meets the threat model.

**Current research-supported direction:** Key custody must be separated from arbitrary application execution; full Issuer compromise is a trust-anchor failure and requires independent recovery authority.

**Required evidence request**
- Current key custody and signing path.
- Who can invoke signing and alter issuer configuration.
- Key backup/recovery and rotation process.
- Trust-store distribution and emergency revocation propagation.
- Audit and separation-of-duties controls.

**Evidence owner:** Security/key-management owner (role).  
**Decision owner:** Security owner/platform owner.  
**Acceptance criteria**
- Issuer cannot sign arbitrary claims from caller-controlled payload.
- Key use is constrained, authenticated, and auditable.
- Compromise response can disable trust in affected key/issuer across Adapters.
- Recovery is independent of the compromised component.
- Rotation overlap and rollback semantics are explicit.

**Dependencies:** OD-01, OD-02, OD-11, OD-12.  
**Priority:** P0 before trusted token issuance.  
**Current status:** OPEN — key custody evidence not inspected.

### OD-14 — Availability/latency trade-off for synchronous high-impact checks

**Class:** B + E  
**Question:** What availability and latency cost is acceptable when high-impact actions require current task, approval, policy, and revocation state?

**Options to evaluate**
- A. Fail closed whenever authoritative checks are unavailable.
- B. Narrow, explicitly approved degraded mode for selected low-risk actions only.
- C. Per-action policy: high-impact actions fail closed; low-risk safe functions remain available.
- D. Cached evidence for a bounded interval with explicit residual risk acceptance.

**Current research-supported direction:** C is consistent with the distinction between fail-closed and fail-stop; no protected action should inherit a generic fail-open fallback.

**Required evidence request**
- Workload SLOs and latency budgets.
- Authoritative service availability and dependency topology.
- Business impact of denied/delayed operations.
- Risk acceptance for any degraded/cached path.
- Recovery and alerting objectives.

**Evidence owner:** SRE/platform operations and business/domain owners (roles).  
**Decision owner:** Platform owner and business risk owner.  
**Acceptance criteria**
- Outage behavior is explicit per action/risk class.
- High-impact authorization uncertainty never grants permission.
- Any degraded mode is narrow, measurable, time-bounded, and owner-approved.
- Latency/availability claims are supported by later approved measurements, not assumed.

**Dependencies:** OD-06, OD-07, OD-09.  
**Priority:** P1; P0 if synchronous checks are required for initial protected actions.  
**Current status:** OPEN — no SLO or risk acceptance.

## 4. Decision dependency graph and recommended order

The order below minimizes premature technology choices.

\`\`\`mermaid
flowchart TD
  A[OD-01 Provenance authority] --> B[OD-02 Delegation composition]
  C[OD-05 Action/resource/parameter schema] --> D[OD-06 Risk classes]
  D --> E[OD-08 Approval policy]
  D --> F[OD-07 Freshness requirements]
  G[OD-11 Audit governance] --> H[OD-12 Emergency deny]
  I[OD-13 Key custody/recovery] --> B
  B --> J[OD-03 PDP interoperability boundary]
  C --> J
  J --> K[OD-04 PDP selection]
  F --> L[OD-14 Availability/latency policy]
  D --> M[OD-10 Provider execution capabilities]
  M --> N[OD-09 In-flight revocation behavior]
  E --> N
  F --> N
\`\`\`

### Recommended closure waves

| Wave | Decisions | Why this order | Closure output |
|---|---|---|---|
| 0 — Ratify semantics | Four outcomes, identity distinctions, Adapter PEP, monotonic scope, no JCS-as-semantic-normalizer | These principles are already strongly supported by research and avoid rework | Owner-ratified design principles; no technology selection |
| 1 — Establish facts | OD-01, OD-13, OD-11, OD-10, authoritative owners for OD-07 | These require evidence before architecture can responsibly choose mechanisms | Evidence pack with provenance, dates, source owners |
| 2 — Define business policy | OD-05, OD-06, OD-08, OD-12, OD-09 | Action meaning and impact determine approval, freshness, cancellation, emergency controls | Approved domain/action/governance decisions |
| 3 — Set runtime constraints | OD-07, OD-14 | Freshness and fail-closed posture require explicit availability/risk trade-off | Per-class freshness/outage requirements |
| 4 — Select mechanisms | OD-02, OD-03, OD-04 | Protocol/PDP choices depend on stable semantics, evidence, and constraints | Comparative decision records; controlled test proposal if needed |

Wave 0 can be owner-ratified from documented architecture direction. It does not imply implementation. The order of evidence gathering can run in parallel where owners are independent, but downstream selections remain gated by their dependencies.

## 5. What can be deferred without blocking a minimal non-production conformance evaluation?

The following is conditional and applies only after Stage 0 closure and separate written approval for a bounded test scope.

| Decision | Can defer for a synthetic, no-side-effect contract exercise? | Safe substitute / boundary |
|---|---|---|
| OD-01 Production workload provenance | YES | Synthetic test identities with explicit fake provenance; no claim about real deployment |
| OD-02 Production protocol composition | YES | In-process fake Issuer and test caller; no production token/transport selection |
| OD-03 AuthZEN requirement | YES | Internal versioned test interface |
| OD-04 Production PDP selection | YES | Deterministic fake PDP with scripted four outcomes |
| OD-05 Final domain schema | PARTIALLY | One narrow synthetic action schema only; no claim of domain completeness |
| OD-06 Full domain risk taxonomy | PARTIALLY | One explicitly synthetic test risk class; no production action mapping |
| OD-07 Numeric production freshness SLA | YES | Deterministic fake revisions and controlled stale/fresh cases |
| OD-08 Real approval authority | YES | Synthetic approval fixtures only; no real approvals or business policy |
| OD-09 Real provider in-flight cancellation | YES | Simulated provider lifecycle only; no real side effect |
| OD-10 Provider capability inventory | YES | Fake resource adapter; no claims about real providers |
| OD-11 Production audit retention/compliance | PARTIALLY | Test-only structured evidence schema; no production retention decision |
| OD-12 Production emergency authority | YES | Test fixture for deny precedence; no real emergency-control integration |
| OD-13 Production key custody/recovery | YES | Ephemeral test keys in isolated harness only; no production key material |
| OD-14 Production SLO/latency target | YES | No performance claim; deterministic functional tests only |

**Important:** Deferrable for a synthetic conformance exercise does not mean deferrable for a real deployment or real external side effect. OD-05 and OD-06 still need a narrow, explicitly approved test fixture.

## 6. Evidence acquisition request register

This register defines what should be requested; it does not assert that the evidence exists or authorize deployment inspection.

| Request ID | Exact evidence requested | Source/owner role | Validation method | Decisions unblocked |
|---|---|---|---|---|
| ER-01 | Current workload identity issuance/registration flow, task assignment binding, revocation source | Identity/orchestrator owner | Diagram + authoritative config/API contract + reviewer interview | OD-01, OD-02 |
| ER-02 | Gateway, Issuer, Adapter trust topology and service authentication configuration | Platform/security engineering | Versioned architecture/config review; secrets redacted | OD-02, OD-13 |
| ER-03 | Key custody, signing permissions, rotation/revocation and recovery procedure | Security/key owner | Policy/config review and recovery design walkthrough; no key export | OD-13 |
| ER-04 | Task, assignment, approval, policy, workload and resource state owner map with revision semantics | Service owners | Ownership matrix + API/schema contracts | OD-01, OD-07; OD-24/25 are unresolved invalid cross-references against the OD-01–OD-14 register (see Wave 1 D-02) |
| ER-05 | Representative domain action/resource/parameter examples, including high-precision values and tenant ownership | Domain owners | Schema review and golden test-vector proposal | OD-05, OD-06, OD-08 |
| ER-06 | Provider capability matrix: conditional write, idempotency, cancellation, outcome lookup, retry semantics | Integration/provider owners | Official API docs and contract/version references | OD-09, OD-10 |
| ER-07 | Business impact/reversibility matrix and human approval policy | Domain/business owners | Owner-reviewed action/risk matrix | OD-06, OD-08, OD-09 |
| ER-08 | Compliance, privacy, audit retention, access, integrity, and legal-hold requirements | Compliance/privacy/security governance | Approved policy/requirements record | OD-11 |
| ER-09 | Emergency-deny authority, on-call ownership, scope, propagation and rollback rules | Security governance/incident response | Approved runbook/governance record | OD-12 |
| ER-10 | Workload SLOs, authoritative-service availability, latency budgets, and acceptable degraded modes | SRE/business owners | Existing SLO/incident evidence and risk review | OD-07, OD-14 |
| ER-11 | Current policy authoring, review, activation, rollback and diagnostics workflow | Security/platform engineering | Process and artifact review | OD-03, OD-04, OD-11, OD-12 |
| ER-12 | Existing authorization tests and source-level PEP enforcement inventory | Engineering/security owners | Source/test inventory at an explicitly approved future stage | Readiness evidence; no current code inspection performed |

### Evidence handling requirements

- Record source, owner role, version/date, scope, and retrieval method.
- Redact secrets, tokens, private keys, personal data, and unnecessary sensitive payloads.
- Distinguish current production facts from intended/future design.
- Mark stale or unverifiable artifacts as STALE/UNVERIFIED.
- Do not use a screenshot or verbal assertion as sole proof where a versioned authoritative artifact is available.
- Evidence collection that requires accessing deployment, VPS, R0, production, or trading runtime is out of scope until separate approval and Stage 0 closure.

## 7. Recommended owner decision record format

Every decision should be recorded with:
1. Decision ID and title.
2. Status: OPEN / PROPOSED / ACCEPTED / REJECTED / DEFERRED.
3. Accountable decision owner (role and named approver where appropriate).
4. Scope and affected domains/components.
5. Options considered and rejected alternatives.
6. Evidence references, versions, dates, and limitations.
7. Security/business/availability trade-offs.
8. Acceptance criteria and residual risk.
9. Dependencies and implementation/test implications.
10. Approval date and review trigger.

No decision should be marked ACCEPTED without an attributable owner approval.

## 8. Proposed closure criteria

The decision program is ready to move toward a later implementation proposal only when:
- Wave 0 design principles are explicitly ratified or amended.
- P0 decisions have owner-approved outcomes or explicit, bounded deferrals for a synthetic test scope.
- Required evidence requests have responses with provenance and review status.
- P1 risk/governance decisions needed for the intended test scope are resolved.
- The remaining unknowns are documented with owners and expiry/review triggers.
- Stage 0 is closed and a separate scope/environment approval is granted.

A decision being DEFERRED is acceptable only if the dependent test/implementation scope explicitly excludes the capability and does not imply production readiness.

## 9. Evidence ledger

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| OD-01 through OD-14 can be classified into evidence, business, design, and technical decision dependencies | INFERENCE | PROPOSED | This decision-planning analysis |
| Adapter enforcement, four outcomes, monotonic scope, and engine-agnostic semantics are supported design directions | INFERENCE | PROVISIONAL | Prior cross-document research; owner ratification still required |
| Current deployment has a particular identity/key/provider architecture | UNKNOWN | NOT ESTABLISHED | No deployment inspection |
| Any OD decision has been approved by the owner | UNKNOWN | NOT ESTABLISHED | No approval was supplied in this loop |
| A synthetic conformance evaluation may omit production integrations | INFERENCE | PROPOSED, CONDITIONAL | Only after Stage 0 closure and separate approval |
| Implementation may begin now | FACT about guardrails | NO | Stage 0 remains active; no implementation authorization |

## 10. Decision brief

**Recommended decision:** Adopt the dependency-aware closure plan as the research sequence, not as approval of the underlying technical choices.

**Do now (documentation/governance only):**
- Prepare Wave 0 design-ratification record.
- Request ER-01 through ER-12 from their accountable owner roles only when separately authorized and available; ER-12 source/test inspection remains deferred until Stage 0 closure and explicit scope approval.
- Maintain OD-01 through OD-14 as OPEN until attributable decisions/evidence exist.

**Do not do now:**
- Select token protocol, PDP, canonicalizer, TTL, broker, or provider execution pattern.
- Inspect production/VPS/R0 or DailyBot runtime.
- Install, prototype, benchmark, or run live security tests.
- Implement or deploy any authorization component.

## 11. Next loop

Wave 0 ratification packet has been prepared in [Wave 0 Authorization Design Principles Ratification Record](WAVE_0_AUTHORIZATION_DESIGN_PRINCIPLES_RATIFICATION_RECORD.md); all P0-01–P0-04 dispositions remain OPEN / NOT APPROVED. Next, follow [Wave 1 — Authoritative-Fact Evidence Acquisition Plan](WAVE_1_AUTHORITATIVE_FACT_EVIDENCE_ACQUISITION_PLAN.md). The source register contains ER-01–ER-12; no ER-13 is defined. ER-04's OD-24/25 references remain unresolved and must not be treated as valid mappings. No evidence request is dispatched and no live evidence is collected under the current Stage 0 boundary.

No implementation, installation, prototype, benchmark, live security test, deployment inspection, or runtime changes. Stage 0 and operational guardrails remain unchanged.

---

## Change log

- **2026-12-07:** Initial owner decision closure and evidence acquisition plan created. Converted OD-01 through OD-14 into decision packets with options, evidence requests, role-based evidence/decision owners, acceptance criteria, dependencies and priority; added dependency graph, closure waves, synthetic-evaluation deferral analysis, 12 evidence requests, decision-record format and closure criteria. No owner decision was approved, no evidence was collected from deployment, and no implementation or test was performed.
