# Wave 0 — Authorization Design Principles Ratification Record

**Status:** PROPOSED FOR OWNER RATIFICATION — NONE APPROVED  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Decision owner:** Platform Owner (role; individual not identified)  
**Security review:** Security/Risk Reviewer (role; individual not identified)  
**Scope:** Semantic guardrails only; no protocol, product, schema implementation, runtime, or deployment selection  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation/research only. No installation, prototype, benchmark, penetration test, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Purpose and decision rule

This record converts the Wave 0 semantic guardrails identified in the Authorization Owner Decision Closure & Evidence Acquisition Plan into explicit, reviewable owner decisions.

It is a ratification packet, not evidence of approval. Every principle remains **OPEN / NOT APPROVED** until the authorized owner records ACCEPT, REJECT, or AMEND with a rationale and date. Silence, document creation, or technical recommendation is not approval.

### Decision options

- **ACCEPT:** Ratify the normative principle as written.
- **REJECT:** Do not adopt it; record the reason and the safer alternative or resulting risk.
- **AMEND:** Return exact replacement wording and rationale; the amended text requires a fresh review.
- **DEFER:** Do not decide yet; identify the missing evidence, accountable owner, and review trigger.

No individual owner has been named in the source records. This document therefore assigns roles only and does not invent an approver.

## 2. Ratification summary

| ID | Proposed principle | Decision class | Current status | Decision owner |
|---|---|---|---|---|
| P0-01 | Identity is not authorization | D — Design ratification | OPEN / NOT APPROVED | Platform Owner |
| P0-02 | Four-state authorization result; only ALLOW is executable | D — Design ratification | OPEN / NOT APPROVED | Platform Owner |
| P0-03 | Enforcement at protected execution boundary (PEP/Adapter) | D — Design ratification | OPEN / NOT APPROVED | Platform Owner |
| P0-04 | Delegation is monotonic; effective scope cannot widen | D — Design ratification | OPEN / NOT APPROVED | Platform Owner |

**Security review required:** Yes, for all four principles.  
**Business policy decision embedded here:** No. Action risk classes, approval authority, emergency-deny authority, freshness limits, SLOs, and audit governance remain separate owner decisions.  
**Technology selection embedded here:** None. No PDP, protocol, token format, workload identity mechanism, canonicalizer, storage topology, or event mechanism is selected.

---

## 3. P0-01 — Identity is not authorization

**Proposed normative text**

1. The platform MUST distinguish the authenticated immediate caller from the originating workload, subject, actor, sponsor, task, and any delegation chain.
2. Authentication MUST establish the identity of the immediate caller using evidence from a trusted transport or workload-identity boundary; caller-supplied request-body identity claims MUST NOT be treated as proof of that identity.
3. Authorization MUST separately determine whether the authenticated caller, acting in the declared subject/actor/task context, may perform the requested action on the resolved resource under the applicable policy and validated state.
4. Every identity/context field MUST have an explicit provenance and authoritative source. Where the linkage between caller, workload, subject, actor, sponsor, or task cannot be validated, the request MUST be non-executable.
5. The platform MUST preserve these distinctions in decision and audit records; it MUST NOT collapse them into one generic `principal` field where doing so loses security-relevant attribution.

**Rationale and evidence basis**

- The architecture synthesis separates identity/delegation, authorization decision, and execution-integrity control planes.
- The readiness analysis maps caller provenance and identity distinction to P0 invariants INV-01 through INV-04; implementation remains NOT ASSESSABLE.
- The owner decision plan identifies OD-01 (originating workload and task provenance) and OD-13 (Issuer/key authority) as evidence/decision dependencies.
- This is a semantic design recommendation supported by prior documentary research, not a claim that any deployment currently satisfies it.

**Boundaries — this principle does not decide**

- Which workload identity mechanism or transport is selected (UDS, mTLS, SPIFFE/SPIRE, or another option).
- Which system is the authoritative workload registry, task authority, or orchestrator.
- Token format, claim names, token exchange protocol, or key custody design.
- Whether a particular actor is authorized for a particular action.

**Downstream dependencies**

- OD-01 — authoritative workload identity and task provenance.
- OD-02 — identity/delegation protocol composition.
- OD-13 — Issuer and signing-key authority/recovery.

**Acceptance criteria**

- A documented identity vocabulary distinguishes caller, originating workload, subject, actor, sponsor, and task.
- Every field has an authoritative source and provenance rule.
- The Issuer/decision boundary does not accept free-form caller claims as authoritative assignment evidence.
- The model defines invalid, missing, conflicting, reassigned, disabled, and revoked identity/task linkage as non-executable.
- Audit evidence retains the relevant identities and delegation attribution.

**Owner decision:** OPEN / NOT APPROVED  
**Decision:** [ ] ACCEPT  [ ] REJECT  [ ] AMEND  [ ] DEFER  
**Owner rationale / amendment:** _Pending owner input_  
**Decision owner and date:** _Not recorded_

---

## 4. P0-02 — Four-state authorization result; only ALLOW is executable

**Proposed normative text**

1. The platform authorization contract MUST expose exactly four top-level outcomes: `ALLOW`, `DENY`, `INDETERMINATE`, and `ERROR`.
2. `DENY` MUST represent an explicit policy refusal.
3. `INDETERMINATE` MUST represent a decision that cannot safely be determined because required evidence or context is missing, stale, ambiguous, or otherwise insufficient.
4. `ERROR` MUST represent a technical, protocol, contract, or policy-evaluation failure that prevents a valid authorization result.
5. Only `ALLOW` is eligible for execution, and even `ALLOW` MUST be revalidated and enforced by the receiving PEP/Adapter against the actual operation.
6. `DENY`, `INDETERMINATE`, `ERROR`, missing outcomes, unknown enum values, malformed responses, and unsupported contract versions MUST be non-executable.
7. The platform MUST preserve security-relevant PDP diagnostics and distinguish authorization outcomes from business rejection and provider execution failure. An engine-native boolean or result type MUST NOT be treated as the complete platform contract without explicit mapping.

**Rationale and evidence basis**

- The synthesis documents the four platform outcomes and states that only ALLOW is eligible after PEP revalidation.
- The readiness analysis maps this semantic contract to INV-10 through INV-13; owner ratification and implementation evidence remain outstanding.
- The owner decision plan places outcome semantics and PDP/API interoperability in OD-03 and OD-04.
- The four-state model is a proposed platform wrapper over candidate engine semantics; no PDP is selected.

**Boundaries — this principle does not decide**

- Whether AuthZEN, an internal API, or another interoperability boundary is used.
- Whether OPA, Cedar, another PDP, or no external PDP is selected.
- The final reason-code taxonomy, diagnostic schema, retry policy, or availability SLO.
- Business risk classification or whether a particular action requires human approval.

**Downstream dependencies**

- OD-03 — AuthZEN interoperability vs internal PDP contract.
- OD-04 — PDP selection and semantic mapping.
- OD-14 — availability/latency trade-off for synchronous checks.

**Acceptance criteria**

- A versioned contract defines the four outcomes and their meanings.
- Every engine/API response maps deterministically to one platform outcome.
- Missing, unknown, malformed, undefined, timed-out, and unsupported responses cannot become ALLOW.
- Diagnostics necessary for audit and incident analysis are preserved.
- Contract conformance cases cover all four outcomes and invalid/error paths.
- The PEP/Adapter remains responsible for final execution eligibility.

**Owner decision:** OPEN / NOT APPROVED  
**Decision:** [ ] ACCEPT  [ ] REJECT  [ ] AMEND  [ ] DEFER  
**Owner rationale / amendment:** _Pending owner input_  
**Decision owner and date:** _Not recorded_

---

## 5. P0-03 — Enforcement at the protected execution boundary (PEP/Adapter)

**Proposed normative text**

1. Authorization MUST be enforced at the boundary that protects the resource or side effect. Prompt instructions, agent self-description, and a Tool Gateway decision alone MUST NOT be treated as sufficient enforcement.
2. Each protected Adapter/PEP MUST authenticate its immediate caller and validate the decision/context issuer, intended audience, expiry/freshness, sender binding where supported, contract version, and applicable delegation constraints.
3. The PEP/Adapter MUST independently resolve the action, canonical resource identity, tenant boundary, and typed operation model from trusted inputs.
4. Immediately before the protected side effect, the PEP/Adapter MUST verify that the authorization decision is bound to the exact action, resource, environment, task/context, and operation parameters being executed. It MUST recompute the parameter binding from the actual execution payload rather than trust a caller-supplied digest.
5. The PEP/Adapter MUST revalidate the state dimensions required by the applicable risk policy, including relevant task, assignment, approval, policy, revocation, and resource state.
6. Only a valid `ALLOW` decision that passes these local checks may proceed to execution. Any mismatch, stale/unknown required state, failed validation, or unsupported contract MUST prevent execution.
7. The platform MUST place enforcement at every protected resource boundary that can be reached through an alternate route, including relevant Tool Adapters and memory/data access services. A Gateway-only control MUST NOT be represented as complete resource authorization.

**Rationale and evidence basis**

- The synthesis identifies the Adapter as the final enforcement boundary and separates PDP decision from execution integrity.
- The readiness analysis maps PEP placement, exact-operation binding, resource identity, and freshness to INV-17 through INV-22 and INV-26; all implementation status remains NOT ASSESSABLE.
- Prior reference-monitor research rejects Gateway-only enforcement as an adequate universal boundary.
- The owner decision plan links action/resource/parameter schema, risk class, approvals, freshness, provider behavior, and audit to OD-05 through OD-11.

**Boundaries — this principle does not decide**

- The exact number, deployment topology, or implementation technology of PEPs.
- Whether every low-risk read requires a synchronous authoritative lookup.
- Numeric TTLs, latency budgets, provider conditional-write capability, or cancellation semantics.
- The final action catalog, risk taxonomy, approval matrix, or audit retention policy.

**Downstream dependencies**

- OD-05 — action/resource/parameter schema and canonicalization.
- OD-06 — action risk boundaries.
- OD-07 — maximum staleness per state dimension and risk class.
- OD-08 — approval-required actions and approval authority.
- OD-09 — in-flight operations after revocation/cancellation.
- OD-10 — provider conditional writes, idempotency, and outcome lookup.
- OD-11 — audit evidence and retention governance.

**Acceptance criteria**

- Each protected resource has an identified enforcement boundary and tested alternate-route/bypass model.
- The receiving PEP authenticates the immediate caller independently of request-body claims.
- The decision is bound to exact audience, action, resource, tenant, environment, task, and operation parameters.
- The Adapter reconstructs and recomputes operation binding from the actual payload immediately before side effect.
- Freshness, approval, revocation, and resource-state checks are defined by risk class.
- Provider side-effect outcomes are correlated to the decision and operation evidence.
- No Gateway-only path is claimed to enforce resources it does not control.

**Owner decision:** OPEN / NOT APPROVED  
**Decision:** [ ] ACCEPT  [ ] REJECT  [ ] AMEND  [ ] DEFER  
**Owner rationale / amendment:** _Pending owner input_  
**Decision owner and date:** _Not recorded_

---

## 6. P0-04 — Delegation is monotonic; effective scope cannot widen

**Proposed normative text**

1. Effective authority MUST be no broader than the intersection of all applicable constraints: subject/task grant, actor delegation, receiving Adapter capability, resource/tenant constraints, and owner policy.
2. Every downstream delegation hop MUST preserve or narrow effective scope. No issuer, gateway, agent, or Adapter may widen authority merely by reissuing, exchanging, reformatting, or forwarding a credential or decision artifact.
3. Issuance MUST be constrained by validated authority and a defined delegation relationship; arbitrary signing or caller-selected privilege claims MUST NOT be exposed as an issuance capability.
4. Each hop MUST bind the delegated context to its intended receiver/audience and authenticated sender where the selected mechanism supports that control. A credential or decision MUST NOT be replayable across unrelated tasks, environments, resources, actions, or parameter sets.
5. Parsing and binding MUST reject duplicate keys, ambiguous or unsupported representations, schema mismatches, and other inputs for which the parties cannot derive the same typed operation meaning.
6. RFC 8785 JSON Canonicalization Scheme (JCS), if later selected, MUST be treated only as deterministic JSON serialization for its supported data model; it MUST NOT be treated as business-semantic normalization or proof that two domain operations are equivalent. The Adapter MUST derive the binding from the actual typed operation it will execute.

**Rationale and evidence basis**

- The synthesis identifies scope intersection and downstream narrowing as candidate invariants, and explicitly treats JCS as serialization rather than semantic canonicalization.
- The readiness analysis maps monotonic scope to INV-05/06, sender/audience and replay to INV-07/22, and parser/parameter binding to INV-18/19.
- The owner decision plan identifies OD-02, OD-05, OD-07, and OD-10 as relevant dependencies.
- This principle does not assert that a particular token-exchange or canonicalization mechanism has been selected or implemented.

**Boundaries — this principle does not decide**

- The formal scope algebra or exact representation of permissions.
- Token exchange, token format, sender-constraining protocol, or cryptographic algorithm.
- The final typed action/resource schema and canonicalization implementation.
- Which provider-side conditional-write or fencing mechanism is available.

**Downstream dependencies**

- OD-02 — identity/delegation protocol composition.
- OD-05 — action/resource/parameter schema and canonicalization.
- OD-07 — freshness and revocation semantics.
- OD-10 — provider conditional writes, idempotency, and outcome lookup.

**Acceptance criteria**

- Effective scope is computed as an intersection of authoritative constraints, not a union of caller claims.
- Property tests prove downstream scope cannot increase across any delegation hop.
- Unauthorized issuance, audience substitution, sender mismatch, replay, and cross-task/resource/parameter reuse are rejected.
- Strict parsing rejects duplicate/ambiguous inputs and unsupported schema/canonicalization versions.
- Golden vectors demonstrate that PDP and PEP interpret supported typed operations consistently.
- JCS is not used as a substitute for resource resolution, typed validation, or domain-semantic equivalence.

**Owner decision:** OPEN / NOT APPROVED  
**Decision:** [ ] ACCEPT  [ ] REJECT  [ ] AMEND  [ ] DEFER  
**Owner rationale / amendment:** _Pending owner input_  
**Decision owner and date:** _Not recorded_

---

## 7. Cross-principle dependency map

| Principle | Primary owner decisions | Relationship |
|---|---|---|
| P0-01 | OD-01, OD-02, OD-13 | Identity vocabulary and provenance precede protocol composition and constrained issuance |
| P0-02 | OD-03, OD-04, OD-14 | Outcome semantics precede API/PDP mapping and availability trade-offs |
| P0-03 | OD-05, OD-06, OD-07, OD-08, OD-09, OD-10, OD-11 | Enforcement depends on operation semantics, risk, freshness, approval, provider behavior, and audit |
| P0-04 | OD-02, OD-05, OD-07, OD-10 | Delegation and binding depend on identity protocol, typed operation semantics, freshness, and provider constraints |

**Sequencing rule:** Ratifying a principle does not close its dependent owner decisions. Evidence-dependent and business/governance decisions remain open until their own acceptance criteria are met.

## 8. Explicitly out of scope for Wave 0

The following remain separate decisions and MUST NOT be inferred from ratification of these principles:

- OD-01–OD-14 evidence collection and closure.
- Action risk classes, human approval authority, emergency-deny authority, and audit governance.
- Numeric freshness limits, latency/availability SLOs, and outage behavior.
- Identity/delegation protocol, token schema, PDP/API, policy engine, canonicalization implementation, database, broker, or deployment topology.
- Installation, prototype, benchmark, penetration test, deployment inspection, or production implementation.
- Any change to Stage 0/R0, VPS, DailyBot runtime, or trading code.
- Merge to `main`, PR, deployment, or real-money operation.

Stage 0 remains active and independently blocks implementation activity. The readiness analysis records 0/5 gates demonstrated as passed; that assessment is documentary and does not imply a runtime test.

## 9. Ratification record

| Principle | Decision | Rationale / amendment reference | Decision owner | Date |
|---|---|---|---|---|
| P0-01 | OPEN | — | — | — |
| P0-02 | OPEN | — | — | — |
| P0-03 | OPEN | — | — | — |
| P0-04 | OPEN | — | — | — |

**Overall Wave 0 status:** NOT RATIFIED.  
**Closure condition:** All four principles have an explicit owner disposition (ACCEPT, REJECT, AMEND, or DEFER), rationale, accountable decision owner, and date. Any AMEND disposition must produce revised normative wording and a new review. A REJECT or DEFER disposition must record the alternative control or unresolved risk and its owner.

## 10. Source records

- [Authorization Owner Decision Closure & Evidence Acquisition Plan](./AUTHORIZATION_OWNER_DECISION_CLOSURE_AND_EVIDENCE_ACQUISITION_PLAN.md) — Wave 0 sequencing and OD-01–OD-14 decision packets.
- [Authorization Contract Architecture Synthesis & Decision Readiness](./AUTHORIZATION_CONTRACT_ARCHITECTURE_SYNTHESIS_AND_DECISION_READINESS.md) — three control planes, four outcomes, Adapter enforcement, candidate invariants, and technology boundaries.
- [Authorization Implementation Readiness Gap Analysis](./AUTHORIZATION_IMPLEMENTATION_READINESS_GAP_ANALYSIS.md) — invariant traceability, evidence gaps, and Gate A–E status.
- [Master Design](../architecture/AI_ENGINEERING_PLATFORM_MASTER_DESIGN.md) — platform-wide architecture index and governance register.

**Evidence discipline:** This record is a documentary proposal. No owner decision was collected, no implementation was inspected, and no tests or runtime verification were performed.

## 11. Change log

- **2026-12-07:** Initial Wave 0 ratification packet created for P0-01 through P0-04. Added normative wording, rationale, evidence basis, scope boundaries, OD dependencies, acceptance criteria, and explicit owner disposition fields. No principle approved; no implementation or tests performed.
