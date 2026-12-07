# Wave 1.3 — Evidence Sufficiency & Decision Gate Matrix

**Status:** Decision-readiness framework prepared; no evidence or owner decisions recorded  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Authorization Owner Decision Closure & Evidence Acquisition Plan; Wave 1 authoritative-fact evidence plan; Wave 1.1 request packets; Wave 1.2 evidence ledger; implementation readiness gap analysis; contract architecture synthesis; Wave 0 ratification record  
**Scope:** OD-01–OD-14, ER-01–ER-12, P0-01–P0-04  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation only. No owner outreach, evidence acquisition, source/deployment inspection, VPS, R0, DailyBot runtime, production access, installation, prototype, benchmark, penetration test, or trading-code changes.

---

## 1. Purpose and decision boundary

This matrix defines when the available evidence is sufficient to place an owner decision before its accountable decision owner. It does not make the decision, approve a principle, select a technology, or establish implementation readiness.

The workflow has three independent gates:

1. **Evidence sufficiency:** admissible, attributable, current, scoped evidence supports the material claims required by the decision.
2. **Owner disposition:** the authorized decision owner records ACCEPT / REJECT / AMEND / DEFER, rationale, scope, and date.
3. **Implementation readiness:** implementation-specific evidence, verification, operational prerequisites, and separate authorization satisfy the readiness gates.

Passing one gate never implies passing the next.

## 2. Normative source and mapping rules

- OD identifiers, decision classes, questions, decision owners, dependencies, and acceptance criteria are taken from the Owner Decision Closure & Evidence Acquisition Plan.
- ER-to-OD links below use only the source register mappings reproduced in Wave 1. ER-04's OD-24/25 references remain invalid/unresolved; no such decisions are created.
- ER-12 is readiness evidence only, has no OD mapping in the source register, and remains deferred until Stage 0 closure and separate source/test inspection approval.
- A dependency is not silently converted into a direct ER mapping. For example, an OD may depend on another OD whose own evidence request is the relevant source.
- No numeric TTL, latency, SLO, retention period, risk threshold, or performance threshold is invented in this matrix.

## 3. Decision-readiness states

| State | Entry condition | Permitted interpretation |
|---|---|---|
| BLOCKED | A prerequisite, authority, scope, or required source is absent | Not ready for owner decision |
| EVIDENCE_INCOMPLETE | Some admissible evidence exists, but one or more material claims or acceptance checks remain unsupported | Not ready; list exact missing claims |
| EVIDENCE_CONFLICT | Credible sources conflict on a material claim or authority/version/scope | Not ready until resolved or bounded residual uncertainty is explicitly put to the owner |
| READY_FOR_OWNER_DECISION | All decision-critical claims meet the applicable sufficiency rule; provenance, scope, limitations, dependencies, and alternatives are documented | May be submitted to the accountable owner; no disposition implied |
| OWNER_DECISION_RECORDED | Authorized owner records ACCEPT / REJECT / AMEND / DEFER with rationale, scope, authority, and date | Decision is recorded only within its stated scope |
| DEFERRED | Authorized owner explicitly defers with excluded scope, accountable owner, rationale, and review trigger | Deferred, not accepted and not implementation-ready |

**No ACCEPTED status is assigned by evidence reviewers.** The owner decision record is the only source of an owner disposition. “No evidence” is not evidence that a control exists or is absent.

## 4. Minimum admissible evidence and claim rules

A claim may support READY_FOR_OWNER_DECISION only when all applicable checks below are satisfied:

1. **Authority:** source and accountable owner role are identifiable; the artifact is authoritative for the fact asserted.
2. **Provenance:** artifact identity, version/revision, effective date, retrieval date, scope/environment, and integrity reference are recorded where available; missing fields are explicitly UNKNOWN.
3. **Temporal fit:** evidence is effective for the decision's stated time window; stale evidence is refreshed or explicitly bounded.
4. **Claim granularity:** each material proposition is atomic, falsifiable, and classified FACT / INFERENCE / HYPOTHESIS / UNKNOWN.
5. **Independent review:** reviewer is independent of artifact authorship for material claims; exact acceptance checks and limitations are recorded.
6. **Cross-source consistency:** required Wave 1.2 cross-request checks are completed; contradictions are preserved and classified.
7. **Decision coverage:** every decision acceptance criterion has supporting claim(s), or a clearly stated owner-level policy choice rather than a factual assumption.
8. **Residual risk:** unsupported assumptions, unavailable evidence, and scope exclusions are visible in the decision brief.

### Evidence status required by claim type

| Claim category | Minimum status to support readiness | Qualification |
|---|---|---|
| Current-state fact about identity, topology, key custody, provider capability, state ownership, SLO, or workflow | VERIFIED | Must be supported by authoritative, versioned evidence within scope; owner assertion alone is not independent verification |
| Cross-source consistency or technical behavior inferred from multiple artifacts | VERIFIED for each material input claim; inference separately labeled | Do not label an inference as a directly observed fact |
| Business policy, risk appetite, approval authority, emergency authority, compliance requirement | Attributable owner-approved source or explicit owner decision | A reviewer cannot manufacture policy approval; draft policy remains proposed |
| Design direction or normative principle | Research-supported proposal may be presented, but remains OPEN until owner ratification | P0-01–P0-04 are not approved |
| Implementation or runtime enforcement claim | ER-12/source-test evidence plus appropriate approved verification | Not assessable under current Stage 0 boundary |

PARTIALLY_VERIFIED may support a bounded discussion, but cannot satisfy an acceptance criterion whose unresolved portion is material. DISPUTED blocks readiness unless the owner is explicitly asked to decide with the conflict and residual risk fully disclosed. UNVERIFIED or STALE claims cannot satisfy a material factual gate.

## 5. OD-01–OD-14 sufficiency matrix

| OD | Decision question / class | Direct ER mapping (source register) | Decision owner (role) | Decision-critical claims and minimum evidence | Dependencies / readiness blockers |
|---|---|---|---|---|---|
| OD-01 | Authoritative originating workload identity and task provenance — E + D | ER-01, ER-04 | Platform owner | VERIFIED identity-registration/issuance authority; VERIFIED task-assignment source and identity-to-task binding; lifecycle/reassignment/cancellation/replay semantics; explicit component compromise assumptions. Require versioned identity/task contracts and owner-role provenance. | OD-02, OD-13, OD-07. BLOCKED if issuer relies on untrusted free-form claims or state authority/revision facts are unknown. |
| OD-02 | Identity/delegation protocol composition — E + T | ER-01, ER-02 | Platform owner with security review | VERIFIED immediate-caller authentication and per-hop topology; documented issuer/audience/subject/actor/scope/sender-binding capabilities; key and replay/revocation constraints. Compare options only against evidenced deployment/runtime capabilities. | OD-01, OD-13; OD-05 for operation binding. BLOCKED while trust topology, key constraints, or caller-vs-body provenance is unresolved. |
| OD-03 | AuthZEN interoperability vs internal PDP contract — D + T | ER-11 | Platform owner | Attributable inventory of current/known/future PDP consumers and external interoperability obligations; versioned policy lifecycle and diagnostic requirements; explicit four-state/diagnostic preservation analysis. | Stable semantic contract; OD-04. BLOCKED if consumer/interoperability requirements are unknown. |
| OD-04 | PDP selection — T | ER-11 | Platform owner after security/engineering recommendation | Approved action/resource semantics and representative policies; policy authoring/review/activation/rollback workflow; runtime constraints; candidate conformance evidence mapping outcomes to ALLOW/DENY/INDETERMINATE/ERROR, including malformed/undefined/error cases. | OD-03, OD-05, OD-06, OD-11. Deferred until requirements stabilize; no engine selected. Candidate tests require a later separately approved environment. |
| OD-05 | Action/resource/parameter schema and canonicalization — D + E + T | ER-05 | Platform owner; domain owners approve domain schemas | Representative domain action/resource/parameter schemas; tenant/resource authority; precision, null/absent/default, Unicode and opaque-ID semantics; Adapter-to-provider parameter binding; versioned canonicalization and golden-vector proposal. | OD-06, OD-08, OD-10. BLOCKED if representative domain semantics or exact execution-input binding is missing. |
| OD-06 | Class 0/1/2 action boundaries — B + D | ER-05, ER-07 | Platform owner with domain/business owners | Owner-reviewed action inventory; impact, reversibility, residual effect, financial/data/privacy/security consequence, recovery/compensation, regulatory constraints; explicit rationale and non-downgrade governance. | OD-05, OD-07, OD-08, OD-14. BLOCKED for unclassified actions or absent business/risk owner approval. |
| OD-07 | Maximum staleness by state dimension and risk class — B + E | ER-04, ER-10 | Platform owner and business risk owner | VERIFIED authoritative state owners and revision/revocation semantics; propagation/availability evidence; approved workload SLOs and measured-vs-target distinction; owner-approved maximum age or mandatory synchronous check per state dimension/risk class. No numeric values assumed. | OD-06, OD-08, OD-14, OD-10. BLOCKED while state ownership, freshness evidence, or risk acceptance is missing. |
| OD-08 | Approval-required actions and approval authority — B | ER-05, ER-07 | Authorized human owner/governance authority | Owner-approved action/risk mapping; attributable approver roles and separation-of-duties rules; approval binding to actor, task, action, resource, exact parameters, environment, validity, expiry/revocation and reuse semantics. | OD-05, OD-06, OD-07, OD-11. BLOCKED if approver authority or exact-operation binding is ambiguous. |
| OD-09 | In-flight operations after revocation/cancellation — B + E | ER-06, ER-07 | Domain/business owner with platform risk approval | Provider-specific acceptance/completion/cancellation lifecycle; idempotency and outcome lookup; compensation/reversal; owner-approved action-level cancellation point, residual effects, and remediation. | OD-06, OD-07, OD-10, OD-11. BLOCKED if provider behavior is assumed or unknown outcomes can be retried blindly. |
| OD-10 | Provider conditional writes, idempotency, and outcome lookup — E + T | ER-06 | Platform/domain architecture after evidence review | Provider- and operation-specific official API/version evidence; conditional-write semantics; idempotency scope/retention/duplicate behavior; cancellation and outcome lookup; rate-limit/retry/partial-failure semantics. Separate documented guarantees from observed behavior. | OD-05, OD-06, OD-09. BLOCKED if capability is generalized across providers or local locking is treated as remote atomicity. |
| OD-11 | Audit retention, integrity, and access model — B + E | ER-08, ER-11 | Governance/compliance authority and platform owner | Approved jurisdiction/scope/data-category/retention/legal-hold/access requirements; policy lifecycle and audit event requirements; integrity/key custody and privacy minimization; attributable reader/writer roles. No retention period invented. | OD-08, OD-12, OD-13. BLOCKED without approved governance requirements or source-owner evidence. |
| OD-12 | Emergency-deny authority and precedence — B | ER-09, ER-11 | Authorized platform/security owner | Approved authority/on-call matrix; scope, activation, propagation confirmation, expiry/review, revocation and rollback; policy precedence and fail-safe behavior; audit and independent review requirements. | OD-11, OD-13, OD-07. BLOCKED without attributable emergency authority and scope. |
| OD-13 | Issuer/policy signing-key compromise trust and recovery — E + B + T | ER-02, ER-03 | Security owner/platform owner | VERIFIED key custody/signing path, invocation permissions, rotation/revocation/trust-store distribution, recovery authority, separation of duties and audit; recovery design independent of compromised Issuer. No key export. | OD-01, OD-02, OD-11, OD-12. BLOCKED if key authority or independent recovery path is unknown. |
| OD-14 | Availability/latency trade-off for synchronous high-impact checks — B + E | ER-10 | Platform owner and business risk owner | Approved SLO/latency budgets and dependency availability evidence; business impact of denial/delay; explicit per-action/risk-class outage/degraded-mode policy; any measurements must be approved and scoped, not inferred from targets. | OD-06, OD-07, OD-09. BLOCKED if fail-open/degraded behavior or residual risk lacks owner approval. |

**Mapping note:** OD-04's direct ER mapping remains ER-11 only, as specified by the source register. Its OD-05/06/11 dependencies are separate prerequisite decisions, not invented ER links. OD-13 maps to ER-02 and ER-03 only. ER-04's invalid OD-24/25 references are not included.

## 6. Cross-request corroboration gates

Apply these Wave 1.2 checks before marking affected claims VERIFIED:

| Pair | Required consistency | Affected decisions |
|---|---|---|
| ER-01 ↔ ER-02 | Workload/task provenance matches authenticated service topology and hop trust | OD-01, OD-02, OD-13 |
| ER-02 ↔ ER-03 | Service authentication matches key custody and signing permissions | OD-02, OD-13 |
| ER-01 ↔ ER-04 | Identity/task assertions align with authoritative state ownership and revision semantics | OD-01, OD-07 |
| ER-04 ↔ ER-10 | Freshness/degraded-mode claims fit authoritative-service SLOs and revision behavior | OD-07, OD-14 |
| ER-05 ↔ ER-07 | Action identifiers/versions align with business risk and approval classification | OD-05, OD-06, OD-08 |
| ER-06 ↔ ER-07 | Provider cancellation is distinguished from business compensation/reversibility | OD-09, OD-10 |
| ER-08 ↔ ER-11 | Audit retention/access rules align with policy lifecycle and diagnostics | OD-11, OD-12 |
| ER-09 ↔ ER-10 | Emergency-deny propagation expectations fit availability/degraded modes | OD-12, OD-14 |
| ER-11 ↔ ER-12 | Documented policy lifecycle can later be traced to approved source/test evidence | ER-12 remains gated; no current implementation claim |

## 7. Global gates and P0 principle dependencies

### 7.1 Wave 0 ratification

All four principles remain **OPEN / NOT APPROVED**. Evidence sufficiency for dependent ODs does not ratify them.

| Principle | Required owner ratification basis | Primary OD dependencies | Current state |
|---|---|---|---|
| P0-01 — Identity is not authorization | Identity vocabulary, workload/task provenance, issuer authority, and separation of identity from policy grant | OD-01, OD-02, OD-13 | OPEN / NOT APPROVED |
| P0-02 — Four-state authorization result; only ALLOW is executable | Stable semantic contract, PDP/API mapping, error behavior, and availability constraints | OD-03, OD-04, OD-14 | OPEN / NOT APPROVED |
| P0-03 — Enforcement at protected execution boundary (PEP/Adapter) | Action/resource/parameter binding, risk, freshness, approvals, provider lifecycle, audit | OD-05–OD-11 | OPEN / NOT APPROVED |
| P0-04 — Delegation is monotonic; effective scope cannot widen | Delegation semantics, typed operation scope, freshness/revocation and provider constraints | OD-02, OD-05, OD-07, OD-10 | OPEN / NOT APPROVED |

### 7.2 Implementation readiness gates

The existing readiness analysis remains authoritative for implementation gates:

| Gate | Existing requirement | Current assessment |
|---|---|---|
| Gate A — Semantics | Approved vocabulary, outcomes, action/risk catalog, schema and parsing rules | BLOCKED — owner decisions open |
| Gate B — Trust and protocol | Provenance, Issuer authentication, audience/sender binding, constrained issuance, replay/revocation | BLOCKED — evidence and decisions missing |
| Gate C — Freshness and execution | State owners, freshness/outage semantics, provider capabilities, TOCTOU/recovery | BLOCKED — evidence and decisions missing |
| Gate D — Verification design | Full traceability, conformance/adversarial tests, independent review | PARTIALLY DESIGNED — no tests executed |
| Gate E — Operational authorization | Stage 0 closure and separate owner approvals | BLOCKED — Stage 0 active |

**Current implementation readiness remains NOT ASSESSABLE; 0/5 gates are demonstrated as passed.** Wave 1.3 does not change this assessment.

## 8. ER-12 and Stage 0 boundary

ER-12 requests existing authorization test inventory and source-level PEP enforcement inventory. It is not mapped to any OD in the source register. It remains **DEFERRED / NOT AUTHORIZED** until Stage 0 closure and separate explicit source/test inspection approval.

Do not use the absence of ER-12 evidence to block unrelated documentary owner decisions automatically. Conversely, no source-level enforcement or implementation-readiness claim can be marked VERIFIED without the later authorized inspection and suitable verification.

Throughout this wave:
- no owner request is dispatched;
- no evidence is acquired;
- no source, deployment, runtime, VPS, R0, or production inspection occurs;
- no installation, prototype, benchmark, penetration test, implementation, merge, or PR occurs.

## 9. Current state and exit criteria

| Measure | Current state |
|---|---|
| OD decisions in source register | 14 |
| ER requests in source register | 12 |
| Owner responses / evidence artifacts | 0 / 0 |
| Claims independently verified | 0 |
| Conflicts recorded | 0 |
| P0 principles ratified | 0 of 4 |
| OD decisions accepted | 0 |
| Implementation gates demonstrated passed | 0 of 5 |
| ER-12 | Deferred / not authorized |
| Stage 0 | Active; operational restrictions unchanged |

Wave 1.3 framework preparation is complete when:
- all OD-01–OD-14 are mapped to exact source-register ER links and dependencies;
- each decision has a claim/evidence sufficiency rule and accountable owner role;
- evidence readiness is separated from owner disposition and implementation readiness;
- cross-request consistency checks and ER-12 boundaries are preserved;
- P0 and Gate A–E statuses remain explicit;
- the Master Design and Wave 1.2 next-loop references are updated.

**Wave 1.3 status:** MATRIX PREPARED — DOCUMENTATION ONLY.  
**Evidence sufficiency for actual decisions:** NOT ASSESSABLE — no evidence received.  
**Owner decisions:** NONE APPROVED.  
**Implementation readiness:** NOT ASSESSABLE.

## 10. Next loop

Wave 1.4 is prepared in [Wave 1.4 — Owner Decision Brief Packets & Residual-Risk Register](WAVE_1_4_OWNER_DECISION_BRIEF_PACKETS_AND_RESIDUAL_RISK_REGISTER.md). It contains 14 bounded decision briefs, 13 open residual-risk themes, P0 principle ratification references, and blank owner disposition records. The briefs remain evidence-empty; no decision is ready on actual artifacts and no owner disposition is recorded. Next documentation-only loop: **Wave 1.5 — Decision Dependency Sequencing & Critical-Path Closure Plan**. No requests are dispatched and no evidence is collected.
