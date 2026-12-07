# Wave 1.5 — Decision Dependency Sequencing & Critical-Path Closure Plan

**Status:** Dependency-aware closure plan prepared; no evidence acquisition or owner decision activity performed  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Authorization Owner Decision Closure & Evidence Acquisition Plan; Wave 1 authoritative-fact evidence plan; Wave 1.2 evidence ledger; Wave 1.3 evidence sufficiency matrix; Wave 1.4 owner decision briefs and residual-risk register; Wave 0 ratification record; implementation readiness gap analysis  
**Scope:** OD-01–OD-14, ER-01–ER-12, P0-01–P0-04, Gate A–E  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation only. No owner outreach, evidence acquisition, source/deployment inspection, VPS, R0, DailyBot runtime, production access, installation, prototype, benchmark, penetration test, or trading-code changes.

---

## 1. Purpose and planning boundary

Wave 1.5 turns the existing source decision graph, ER-to-OD register, Wave 1 evidence priority, and Wave 1.3 sufficiency conditions into an actionable *future* closure sequence. It identifies which work can proceed in parallel, which decisions are downstream of other decisions, and where the process must stop.

This is a sequencing plan, not an authorization to dispatch requests, collect evidence, inspect systems, approve risk, select technology, or implement controls. It does not change the source OD/ER register, priority labels, decision owners, or acceptance criteria.

### 1.1 Planning invariants

- Source-register ER mappings are authoritative. Do not infer direct ER links from an OD dependency.
- The source OD dependency graph is preserved; this plan adds operational sequencing, not new dependencies.
- Wave 0 ratification remains a separate owner action. Its packet being prepared does not mean P0-01–P0-04 are ratified.
- Evidence sufficiency, owner disposition, and implementation readiness remain separate gates.
- Evidence acquisition can run in parallel only where owners and evidence sources are independent; dependent decisions remain gated.
- ER-12 remains deferred until Stage 0 closure and separate explicit source/test inspection approval.
- ER-04's OD-24/25 references remain unresolved invalid cross-references; no OD-24/25 decision is created.
- No numeric TTL, SLO, latency, retention, risk, or performance threshold is introduced.

## 2. Canonical source dependencies

The following edges reproduce the source decision graph. An arrow means the upstream decision is a prerequisite for the downstream decision; it does not assert that the upstream decision is already accepted.

| Upstream | Downstream | Dependency meaning |
|---|---|---|
| OD-01 | OD-02 | Authoritative workload/task provenance informs delegation composition |
| OD-13 | OD-02 | Key custody/recovery and trust authority constrain protocol composition |
| OD-05 | OD-06 | Action/resource/parameter semantics precede risk classification |
| OD-06 | OD-08 | Risk class informs approval policy |
| OD-06 | OD-07 | Risk class informs freshness requirements |
| OD-11 | OD-12 | Audit governance informs emergency-deny authority and review |
| OD-02 | OD-03 | Identity/delegation context constrains PDP interoperability boundary |
| OD-05 | OD-03 | Action/resource semantics constrain PDP contract boundary |
| OD-03 | OD-04 | Interoperability/contract decision precedes PDP selection |
| OD-07 | OD-14 | Freshness requirements inform availability/latency policy |
| OD-06 | OD-10 | Risk and action semantics inform provider execution controls |
| OD-10 | OD-09 | Provider capabilities constrain in-flight cancellation/reconciliation policy |
| OD-08 | OD-09 | Approval policy/revocation semantics inform in-flight behavior |
| OD-07 | OD-09 | Freshness/revocation policy informs in-flight behavior |

**Important:** The source dependency graph does not itself specify every evidence prerequisite. ER evidence mappings and Wave 1.3 cross-request checks remain separate inputs to each decision gate.

## 3. Evidence acquisition sequence — planning priority only

Wave 1 source plan defines the following order. It is a proposed future acquisition order, not permission to collect. Independent owners may respond in parallel after a later authorization, but no downstream decision may be treated as ready until all its material claims satisfy Wave 1.3.

| Evidence tranche | ER requests | Direct source-register OD mapping | Why it is sequenced here | Stop condition |
|---|---|---|---|---|
| A — Trust, provenance and state foundations | ER-01, ER-02, ER-03, ER-04 | ER-01 → OD-01/02; ER-02 → OD-02/13; ER-03 → OD-13; ER-04 → OD-01/07 (OD-24/25 invalid refs excluded) | Establish identity/task authority, trust topology, key custody, and authoritative state ownership before protocol/freshness decisions | Stop affected ODs if authority, scope, revision, key custody, or provenance cannot be verified |
| B — Action and risk foundations | ER-05, ER-07 | ER-05 → OD-05/06/08; ER-07 → OD-06/08/09 | Establish representative operation semantics and business impact before approval, risk and execution decisions | Stop affected ODs if domain owners, action inventory, tenant binding, or impact/reversibility remain unknown |
| C — Provider execution evidence | ER-06 | ER-06 → OD-09/10 | Establish provider/operation-specific conditional-write, idempotency, cancellation and outcome semantics | Stop provider-dependent decisions if only generic or unversioned capability claims exist |
| D — Governance and runtime constraints | ER-08, ER-09, ER-10, ER-11 | ER-08 → OD-11; ER-09 → OD-12; ER-10 → OD-07/14; ER-11 → OD-03/04/11/12 | Establish audit/legal governance, emergency authority, SLO/degraded modes, and policy lifecycle | Stop affected ODs if policy authority, jurisdiction/scope, measurement window, or lifecycle authority is absent |
| E — Source/test enforcement inventory | ER-12 | Readiness evidence only; no OD mapping in source register | Later traceability of design to source-level PEP enforcement and tests | Prohibited during active Stage 0; requires Stage 0 closure and separate explicit source/test inspection approval |

The grouping above is an operational view of the Wave 1 plan's priority sequence. It does not change the individual ER request definitions, owners, admissible artifacts, or validation methods.

## 4. Decision closure waves

This table reconciles the source plan's four closure waves with the canonical dependency graph. “Can begin” means documentation/evidence planning only within the current authorization boundary; it does not authorize outreach or system access.

| Closure wave | Decisions | Entry prerequisites | Required closure output | Downstream gate |
|---|---|---|---|---|
| 0 — Ratify semantics | P0-01–P0-04 | Existing research and Wave 0 ratification packet; accountable Platform Owner and required security review | Attributable ACCEPT / REJECT / AMEND / DEFER per principle, scope and rationale | Principles remain OPEN until owner record exists; no implementation follows automatically |
| 1 — Establish facts | OD-01, OD-13, OD-11, OD-10, and authoritative owners for OD-07 | Later evidence authorization; ER-01/02/03/04/06/08/11 as relevant; provenance and independent review | Evidence pack with artifact IDs, versions, dates, source owners, claim statuses and conflicts | OD-02, OD-07, OD-12, OD-03/04 and execution choices remain gated by their dependencies |
| 2 — Define business policy | OD-05, OD-06, OD-08, OD-12, OD-09 | Relevant facts from Wave 1; ER-05/07/08/09/11; accountable domain/business/governance owners | Approved action/schema/risk/approval/emergency/in-flight policy decisions | OD-07/14 and provider execution decisions require these policy constraints |
| 3 — Set runtime constraints | OD-07, OD-14 | OD-06 risk mapping; state-owner evidence ER-04; SLO evidence ER-10; OD-08/09 implications | Per-state/per-risk freshness, outage, degraded-mode and availability decisions | Protocol/implementation design must respect freshness and fail-closed boundaries |
| 4 — Select mechanisms | OD-02, OD-03, OD-04 | OD-01 and OD-13 facts; OD-05 schemas; OD-06/07/08/11/14 semantics and policy; ER-02/03/11 evidence | Comparative decision records and, only if separately approved, controlled evaluation proposal | No production implementation or technology commitment without separate readiness and authorization |

### 4.1 Sequencing clarifications

- **OD-05 is a prerequisite for OD-06** in the source dependency graph. Although the source closure-wave table groups OD-05 with Wave 2, OD-05 must be completed early enough to inform OD-06; it must not be postponed until after risk classification.
- **OD-10 precedes OD-09** because provider capabilities constrain the in-flight policy. OD-09 also requires OD-08 approval semantics and OD-07 freshness/revocation rules.
- **OD-11 precedes OD-12** because emergency-deny governance depends on audit/authority controls; ER-09 remains the direct evidence request for OD-12.
- **OD-01 and OD-13 precede OD-02**; protocol selection cannot compensate for unknown identity provenance or key custody.
- **OD-02 and OD-05 precede OD-03; OD-03 precedes OD-04.** Do not select a PDP before the contract/interoperability requirement and operation semantics are stable.
- The source closure waves are a coarse planning order. Where their grouping and graph edges differ in apparent timing, the graph's prerequisite edge governs.

## 5. OD critical-path register

| Decision | Earliest valid decision point | Critical prerequisites | Parallel work that does not bypass prerequisites | Fail-closed stop condition |
|---|---|---|---|---|
| OD-01 | After tranche A provenance/state claims verified | ER-01, ER-04; Wave 1.3 sufficiency | ER-02 and ER-03 can be gathered independently by their owners | No authoritative identity/task source or assignment binding |
| OD-13 | After key custody evidence verified | ER-02, ER-03; key owner authority | ER-01 and ER-04 work can proceed independently | Signing authority, key custody, revocation or independent recovery unknown |
| OD-11 | After governance requirements verified | ER-08, ER-11 | ER-09/ER-10 evidence can be prepared independently | No attributable retention/access/legal-hold policy owner or authoritative requirements |
| OD-10 | After provider/operation evidence verified | ER-06; operation-specific provider contracts | ER-05/ER-07 action inventory can proceed independently | Provider guarantees are generic, undocumented, stale, or not operation-scoped |
| OD-05 | After representative domain semantics verified | ER-05; domain owner input | ER-01–04 fact collection can proceed independently | No authoritative resource/tenant binding or execution parameter schema |
| OD-06 | After OD-05 and business impact evidence | OD-05, ER-07 | ER-08/09 governance evidence may proceed in parallel | Any intended action remains unclassified or business/risk owner absent |
| OD-08 | After OD-05/06 and approver authority evidence | OD-05, OD-06, ER-07, relevant ER-08 governance | ER-11 lifecycle evidence may proceed in parallel | Approver authority, separation of duties or exact-operation binding unresolved |
| OD-07 | After OD-06 and state/SLO evidence | OD-06, ER-04, ER-10; OD-08 implications | ER-06 provider facts may proceed in parallel | State owner/revision, propagation or risk acceptance unknown |
| OD-12 | After audit and emergency authority evidence | OD-11, ER-09, ER-11 | OD-13 key evidence may proceed in parallel | Emergency authority/scope/propagation/rollback not attributable |
| OD-09 | After provider and policy prerequisites | OD-10, OD-08, OD-07; ER-06/07 | Audit and policy-lifecycle work may proceed in parallel | Unknown provider outcome cannot be reconciled or action cancellation point is undefined |
| OD-14 | After freshness/risk and SLO evidence | OD-07, OD-06, OD-09 implications; ER-10 | ER-11 and OD-03 discovery can proceed in parallel | No approved SLO or risk owner for degraded/fail-closed behavior |
| OD-02 | After OD-01 and OD-13 | OD-01, OD-13, ER-02; OD-05 operation binding | OD-11 and OD-10 evidence may close independently | Caller identity, trust hop, key authority or sender/audience rules unknown |
| OD-03 | After protocol context and operation semantics | OD-02, OD-05, ER-11 | OD-11 policy lifecycle evidence can proceed independently | Consumer/interoperability requirements or stable contract unknown |
| OD-04 | After OD-03 and all listed semantic/governance prerequisites | OD-03, OD-05, OD-06, OD-11; ER-11 | Candidate market/reuse research may be documented separately, but no candidate test is authorized here | Four-state semantics, representative policies, lifecycle, runtime constraints or approval missing |

This register is a dependency interpretation of the existing OD packet and Wave 1.3 matrix. It does not change the source decision owner or priority.

## 6. Cross-request verification checkpoints

Complete the applicable Wave 1.2 consistency checks before a decision can reach READY_FOR_OWNER_DECISION:

| Checkpoint | Pair(s) | Decision impact | Required outcome |
|---|---|---|---|
| CP-01 — Provenance and authenticated hop | ER-01 ↔ ER-02 | OD-01, OD-02, OD-13 | Task/workload provenance is consistent with the authenticated service topology |
| CP-02 — Trust and signing authority | ER-02 ↔ ER-03 | OD-02, OD-13 | Authentication topology and key custody/signing permissions agree |
| CP-03 — State authority | ER-01 ↔ ER-04 | OD-01, OD-07 | Identity/task assertions align with authoritative state owners and revision semantics |
| CP-04 — Freshness and service constraints | ER-04 ↔ ER-10 | OD-07, OD-14 | State revision/propagation claims align with SLO and degraded-mode evidence |
| CP-05 — Action and approval classification | ER-05 ↔ ER-07 | OD-05, OD-06, OD-08 | Schema/action semantics align with business impact and approval rules |
| CP-06 — Provider lifecycle | ER-06 ↔ ER-07 | OD-09, OD-10 | Provider cancellation is not conflated with business compensation/reversibility |
| CP-07 — Audit and policy lifecycle | ER-08 ↔ ER-11 | OD-11, OD-12 | Retention/access requirements align with policy lifecycle and diagnostics |
| CP-08 — Emergency deny and availability | ER-09 ↔ ER-10 | OD-12, OD-14 | Emergency-deny propagation expectations fit outage/degraded modes |
| CP-09 — Design-to-source traceability | ER-11 ↔ ER-12 | Readiness only | Future source/test inventory can trace lifecycle and policy controls to protected execution boundaries; ER-12 remains gated |

A conflict, stale artifact, unverifiable owner assertion, or missing provenance reopens the affected checkpoint and blocks dependent readiness. Do not resolve contradictions by silently choosing the most convenient source.

## 7. Critical path and parallelism

### 7.1 Main dependency chains

The source graph produces several connected chains rather than one linear queue:

1. **Identity/trust chain:** OD-01 + OD-13 → OD-02 → OD-03 → OD-04.
2. **Action/risk/approval chain:** OD-05 → OD-06 → OD-08.
3. **Action/risk/freshness chain:** OD-05 → OD-06 → OD-07 → OD-14.
4. **Provider/in-flight chain:** OD-05/OD-06 → OD-10 → OD-09, with OD-08 and OD-07 also required by OD-09.
5. **Governance/emergency chain:** OD-11 → OD-12.

These chains converge: OD-04 needs OD-03 plus OD-05/06/11; OD-09 needs OD-10/08/07; OD-14 needs OD-07 and risk/availability evidence.

### 7.2 Parallelizable evidence work

After a future, explicit evidence-acquisition authorization, these evidence streams may be worked in parallel where their accountable owners are independent:

- ER-01/ER-02/ER-03/ER-04: identity, trust, key, and state-owner facts.
- ER-05/ER-07: domain operation semantics and business risk inventory, with cross-review before OD-06/08.
- ER-06: provider capability inventory, independent of governance artifact collection.
- ER-08/ER-09/ER-10/ER-11: governance, emergency response, SLO, and policy lifecycle.

Parallel collection does not mean parallel decision closure. Cross-request checkpoints and OD dependencies must be satisfied before the affected decision is marked READY_FOR_OWNER_DECISION.

## 8. Global gates and stop conditions

| Gate | Required condition | Stop condition | Current state |
|---|---|---|---|
| G0 — Scope and authority | Stage 0 boundary respected; any later evidence/source access separately approved | Request dispatch, system inspection, or access outside current authorization | ACTIVE RESTRICTION — documentation only |
| G1 — Evidence provenance | Source owner, authority, version/date, scope, retrieval and integrity recorded as applicable | Missing provenance or source not authoritative for claim | NOT STARTED — 0 artifacts |
| G2 — Claim verification | Atomic material claims independently reviewed and cross-source checks complete | UNVERIFIED/STALE/DISPUTED material claim | NOT STARTED — 0 verified claims |
| G3 — Decision owner | Correct decision owner and required security/business reviewers identified | Authority unclear or owner disposition absent | OPEN — 0 owner decisions |
| G4 — Dependency closure | Every upstream OD prerequisite resolved or explicitly bounded by an owner-approved deferral that excludes dependent scope | Any unresolved mandatory dependency | OPEN — no OD ready on evidence |
| G5 — Implementation readiness | Gate A–E and separate implementation authorization satisfied | Any gate blocked or Stage 0 not closed | NOT ASSESSABLE — 0/5 demonstrated passed |

### 8.1 Decision-specific stop behavior

- Missing or conflicting identity/task provenance blocks OD-01 and downstream OD-02.
- Missing key custody/recovery evidence blocks OD-13 and downstream OD-02.
- Missing action schema/resource/parameter binding blocks OD-05 and downstream OD-06/08/03/04/10.
- Missing risk classification blocks high-impact freshness, approval, provider and availability decisions.
- Missing provider cancellation/outcome semantics blocks OD-09; unknown outcomes must not be assumed cancelled or safe to retry.
- Missing audit authority/governance blocks OD-11 and OD-12.
- Missing state-owner/revision or SLO evidence blocks OD-07 and OD-14.
- Missing consumer/interoperability requirements or stable semantics blocks OD-03/04.
- Missing ER-12 does not automatically block unrelated documentary owner decisions, but all source-level enforcement claims remain NOT ASSESSABLE.
- Stage 0 active means no source/test inspection, prototype, benchmark, or implementation activity.

## 9. Handling deferrals and bounded synthetic scope

The source plan permits certain production facts or selections to be deferred for a possible future minimal non-production conformance evaluation, using synthetic fixtures and a fake PDP/provider. This is not authorization to run that evaluation now.

Any later deferral must:
- be recorded by the accountable owner;
- identify exact excluded capability, domain, environment and side-effect boundary;
- identify synthetic substitute and what it cannot prove;
- identify residual risks, owner, review trigger and expiry;
- explicitly prohibit extrapolation to production readiness.

A synthetic result cannot establish actual workload provenance, real key custody, provider guarantees, production SLOs, approval authority, audit compliance, or deployed PEP enforcement.

## 10. Critical-path closure outputs

The following outputs define what a future closure stage must produce. They are not claims that the outputs exist today.

| Output ID | Required output | Minimum traceability |
|---|---|---|
| OUT-01 | Ratified or explicitly amended P0 principle record | P0-ID, owner disposition, security review, scope/date |
| OUT-02 | Provenance/trust/key/state evidence pack | ER-01–ER-04, EVD-ID, CLM-ID, REV-ID, CP-01–03 |
| OUT-03 | Action schema and risk/approval policy pack | ER-05/07, OD-05/06/08, CP-05 |
| OUT-04 | Provider capability and in-flight operation pack | ER-06/07, OD-09/10, CP-06 |
| OUT-05 | Governance/emergency/SLO/policy lifecycle pack | ER-08–ER-11, OD-11/12/07/14, CP-04/07/08 |
| OUT-06 | Owner decision records for applicable OD set | OD-ID, source options, evidence/claim/review refs, disposition, residual risk |
| OUT-07 | Design-to-source enforcement traceability | ER-12 only after separate authorization; protected boundary map and test evidence |
| OUT-08 | Implementation readiness decision brief | Gate A–E evidence, Stage 0 closure evidence, separate scope/environment authorization |

## 11. Current baseline and closure status

| Measure | Current value |
|---|---|
| Source decisions | OD-01–OD-14 (14) |
| Source evidence requests | ER-01–ER-12 (12) |
| Request packets dispatched | 0 |
| Evidence artifacts received | 0 |
| Independently verified claims | 0 |
| Cross-request conflicts recorded | 0 |
| Owner decisions approved | 0 |
| P0 principles ratified | 0 of 4 |
| ER-12 | Deferred / not authorized |
| Gate A–E demonstrated passed | 0 of 5 |
| Implementation readiness | NOT ASSESSABLE |
| Stage 0 | Active; operational restrictions unchanged |

The critical path is therefore **defined but not started**. The plan does not imply any owner has supplied evidence, accepted a risk, ratified a principle, or approved a technology.

## 12. Exit criteria

Wave 1.5 planning is complete when:
- canonical OD dependency edges are reproduced without inventing links;
- ER evidence order preserves source mappings and Wave 1 priority;
- source closure waves are reconciled with graph prerequisites;
- parallel evidence work and downstream decision gates are distinguished;
- cross-request checkpoints, stop conditions, and deferral boundaries are explicit;
- ER-12, P0 ratification, Gate A–E and Stage 0 restrictions remain intact;
- the Master Design index and next-loop sequence are updated.

**Wave 1.5 status:** CRITICAL-PATH CLOSURE PLAN PREPARED — DOCUMENTATION ONLY.  
**Evidence acquisition:** NOT STARTED / NOT AUTHORIZED.  
**Owner decisions:** NONE APPROVED.  
**Implementation readiness:** NOT ASSESSABLE.

## 13. Next loop

Wave 1.6 is prepared in [Wave 1.6 — Evidence Acquisition Authorization & Readiness Checklist](WAVE_1_6_EVIDENCE_ACQUISITION_AUTHORIZATION_AND_READINESS_CHECKLIST.md). It defines ER-01–ER-11 dispatch prerequisites, documentary versus access-dependent channels, Stage 0 prohibitions, a separate ER-12 authorization gate, and intake/stop rules. It is not an authorization: no dispatch, outreach, evidence collection, or system access is approved. Next documentation-only loop: **Wave 1.7 — Evidence Handling, Provenance & Chain-of-Custody Control Specification**.
