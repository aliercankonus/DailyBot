# Wave 1.9 — Verification Methodology & Evidence Acceptance Protocol

**Status:** Proposed reviewer methodology; not ratified and not operational  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Wave 1.2 Evidence Response Ledger & Verification Worksheet; Wave 1.3 Evidence Sufficiency & Decision Gate Matrix; Wave 1.7 Evidence Handling, Provenance & Chain-of-Custody Specification; Wave 1.8 Evidence-to-Claim Traceability & Verification Coverage Matrix; authoritative-fact evidence plan; authorization readiness gap analysis  
**Scope:** Future verification of ER-01–ER-11 evidence and claims, with ER-12 remaining separately gated; OD-01–OD-14, INV-01–INV-30, P0-01–P0-04, Gate A–E  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Authorization boundary:** This is a documentation-only methodology. It does not authorize evidence requests, artifact intake, owner outreach, source/test inspection, runtime observation, test execution, system access, implementation, or deployment.

---

## 1. Purpose and relationship to prior waves

Wave 1.9 defines how an independent reviewer should evaluate whether an actual, separately authorized artifact supports a specific claim. It turns the existing Wave 1.2 verification worksheet and Wave 1.3 sufficiency rules into a repeatable acceptance protocol.

It does not:
- change the ER-01–ER-12 source register or OD-01–OD-14 decision register;
- create EVD-ID, CLM-ID, REV-ID, or CON-ID records in the absence of real evidence/review/conflict;
- approve any owner decision or ratify P0-01–P0-04;
- convert proposed verification cases into executed tests;
- authorize ER dispatch or ER-12 source/test inspection;
- establish that any current platform invariant is implemented.

The core unit of review is the **claim**, not the document. One artifact may support several claims with different statuses; one claim may require multiple artifacts. Artifact receipt or integrity verification alone does not establish claim truth.

## 2. Normative source rules and vocabulary

### 2.1 Preserve canonical identifiers

Use the existing Wave 1.2 identifiers:
- ER-01–ER-12: source evidence requests;
- EVD-ID: accepted evidence artifact, assigned only after authorized receipt and intake;
- CLM-ID: atomic claim actually evaluated;
- REV-ID: independent review actually performed;
- CON-ID: actual material conflict;
- OD-01–OD-14 and P0-01–P0-04: existing decision/principle identifiers;
- INV-01–INV-30: candidate invariant identifiers.

No placeholder IDs are assigned by this methodology.

### 2.2 Claim types

| Type | Meaning | Reviewer treatment |
|---|---|---|
| FACT | Directly supported proposition about a defined source/artifact/system state | Identify direct evidence, scope, time and method |
| INFERENCE | Conclusion derived from one or more facts | Preserve premises and reasoning; do not relabel as directly observed fact |
| HYPOTHESIS | Plausible proposition awaiting evidence | Keep explicitly unverified; define falsification path |
| UNKNOWN | Proposition cannot currently be established | State missing source/claim boundary; do not infer a negative |

### 2.3 Evidence statuses

| Status | Acceptance meaning | Permitted decision use |
|---|---|---|
| VERIFIED | Exact claim independently checked against suitable, authoritative, in-scope evidence; all material acceptance checks passed | May support the corresponding factual acceptance criterion within stated scope |
| PARTIALLY_VERIFIED | Some claim elements are supported, but a material scope, provenance, temporal, completeness or corroboration gap remains | Bounded discussion only; cannot satisfy a material criterion while the unresolved portion matters |
| DISPUTED | Credible evidence sources conflict, or accountable source owners provide materially inconsistent positions | Blocks readiness for the affected claim unless an owner is explicitly asked to decide with conflict and residual risk fully disclosed |
| UNVERIFIED | Evidence absent, inadmissible, insufficient, not independently checked, or unable to establish the claim | Cannot satisfy a material factual gate |
| STALE | Evidence was applicable at an earlier time but is not demonstrated to represent the decision-relevant current state | Cannot satisfy a current-state criterion without refresh or explicit bounded historical use |

Status is assigned to a **claim in a defined scope/time window**, not globally to a document or system.

### 2.4 Decision-readiness states remain unchanged

Wave 1.3 states remain authoritative: BLOCKED, EVIDENCE_INCOMPLETE, EVIDENCE_CONFLICT, READY_FOR_OWNER_DECISION, OWNER_DECISION_RECORDED, DEFERRED. A claim status does not automatically set an OD state. OD readiness is assessed against all decision-critical claims, dependencies, owner-policy choices and residual risks.

## 3. Verification independence and reviewer eligibility

### 3.1 Minimum independence

For a material claim, the reviewer must not be:
- the artifact author or person who generated the evidence;
- the accountable owner whose decision or performance is being evaluated;
- the sole person who configured, operated, or executed the behavior under review;
- a person whose approval would effectively self-certify their own work.

The reviewer may consult the artifact author/owner for clarification, but the owner does not determine the review result.

### 3.2 Independence dimensions to record

Every REV record must state:
1. reviewer role and accountable organizational boundary;
2. whether the reviewer authored, supplied, configured, operated or approved the artifact;
3. any reporting, delivery, financial or operational dependency that could impair independence;
4. specialist competence relevant to the claim (identity, cryptography, API/provider semantics, privacy, reliability, etc.);
5. any limitation requiring a second specialist or governance reviewer.

If independence is unclear or materially compromised, do not call the review independent. Record the limitation and obtain a separate reviewer before treating the claim as independently verified.

### 3.3 Separation of responsibilities

| Responsibility | Permitted role | Must not be conflated with |
|---|---|---|
| Evidence author/source owner | Supplies and explains artifact; attests to source ownership | Independent verifier |
| Evidence custodian | Performs authorized intake, provenance and custody recording | Claim truth approver |
| Independent reviewer | Evaluates exact claim, checks evidence and records limitations | Business/policy owner |
| Business/governance owner | Makes attributable policy, risk, approval or compliance decision | Technical evidence verifier |
| Platform decision owner | Records OD disposition after reviewing evidence and residual risk | Evidence author self-approval |

A reviewer can verify that an owner decision record exists and is attributable; the reviewer cannot manufacture the policy decision itself.

## 4. Universal acceptance protocol

Apply these checks to each claim in order. A failed or unknown check must be recorded; it must not be silently waived.

### V-01 — Claim atomicity and falsifiability
- Identify one proposition that can be checked.
- State component, operation, tenant/domain where relevant, environment, version and time window.
- Separate design intent, documented configuration, deployed configuration, observed behavior and runtime effectiveness.
- Split compound claims when their components could have different outcomes.

**Accept when:** the proposition and its boundaries are testable and unambiguous.  
**Insufficient when:** scope, subject, environment or meaning is unclear.  
**Reject/rewrite when:** the statement is not falsifiable or conflates materially different claims.

### V-02 — Source authority and provenance
- Identify the source system/repository and accountable owner role.
- Confirm the source is authoritative for the exact fact asserted, not merely adjacent to it.
- Record artifact identity, version/revision/API/schema version, creator, acquisition method and integrity reference where available.
- Distinguish an owner assertion from an authoritative artifact and independent corroboration.

**Accept when:** authority and provenance are attributable and appropriate to the claim.  
**Insufficient when:** source ownership or authority is unknown.  
**Reject as support when:** the source is demonstrably non-authoritative, misattributed or altered without traceable lineage.

### V-03 — Integrity and chain of custody
- Confirm the artifact passed the Wave 1.7 intake rules.
- Confirm original/derivative lineage, custody transfer and access history are adequate for its sensitivity.
- Verify integrity reference where available; record algorithm/method and what it proves.
- Do not interpret a checksum as proof of authenticity, source authority or truth.

**Accept when:** integrity/custody controls are sufficient for the evidence type and claim.  
**Insufficient when:** integrity cannot be checked and that uncertainty is material.  
**Reject as an original when:** provenance is broken or an untraceable transformation prevents reliable attribution; retain it as contextual material if appropriate.

### V-04 — Temporal applicability
- Record created/updated, effective, retrieved and expiry/review dates where available.
- Compare artifact effective period with claim time window and decision date.
- Check whether a later change, migration, incident, policy revision or API version supersedes it.
- For historical claims, use historical evidence and state the historical interval explicitly.

**Accept when:** evidence is applicable to the exact period asserted.  
**STALE when:** it was once applicable but current applicability is not established.  
**Insufficient when:** dates or version history are missing and temporal fit is material.

No universal age threshold is introduced here. Freshness limits must come from the relevant OD owner decision or source requirement; none are invented by the reviewer.

### V-05 — Scope and environment match
- Compare product/domain, service, tenant class, environment, deployment, region where relevant, component and operation.
- Ensure synthetic/test evidence is not used to assert production behavior.
- Ensure a configuration example is not used to assert deployed configuration.
- Record excluded components and unobserved alternate paths.

**Accept when:** the evidence scope covers the claim scope.  
**PARTIALLY_VERIFIED when:** only a bounded subset is covered.  
**Insufficient when:** environment or component identity is unknown.

### V-06 — Completeness and claim coverage
- Map each material clause of the claim to exact evidence fields, sections, records or observations.
- Check all acceptance criteria and relevant negative/exception paths.
- Identify assumptions, missing fields, omitted components and untested branches.
- A document's existence or presence does not prove its statements are deployed or enforced.

**Accept when:** every material element is supported.  
**PARTIALLY_VERIFIED when:** only identified sub-elements are supported.  
**Insufficient when:** a required criterion has no evidence.

### V-07 — Cross-source corroboration and contradiction search
- Perform applicable Wave 1.2/Wave 1.3 cross-request checks.
- Prefer independent sources with separate authority paths for critical facts.
- Compare identifiers, versions, timestamps, state owners, API semantics and scope.
- Search for contradictions; preserve conflicting artifacts and create CON-ID only when an actual conflict exists.
- Do not resolve disagreement by selecting the most convenient source.

**Accept when:** required cross-source checks are complete and no material contradiction remains.  
**DISPUTED when:** credible material conflict remains.  
**Insufficient when:** required corroborating source has not been obtained.

### V-08 — Reproducibility and method validity
- Record exact review steps, tools/versions, queries, test procedure, inputs and expected/observed outcomes when relevant.
- Separate repeatable procedure from one-off observation.
- For test evidence, inspect the test's target, setup, assertions, coverage, failure behavior, logs and provenance.
- Re-run only when explicitly authorized in an approved environment; this methodology itself grants no execution permission.

**Accept when:** method is appropriate and independently repeatable, or the evidence class has a documented alternative validation method.  
**Insufficient when:** outputs cannot be tied to the claimed procedure or target.  
**Reject as test proof when:** the test is only proposed, its execution cannot be established, or it does not assert the claim.

### V-09 — Inference discipline
- Separate direct observation from interpretation.
- List premises and reasoning for each INFERENCE.
- State alternative explanations and assumptions.
- Do not promote interview statements, design diagrams, intended behavior, test fixtures or stale documentation into current-state FACT claims.

**Accept when:** inference is logically bounded and premises are themselves sufficiently supported.  
**PARTIALLY_VERIFIED/UNVERIFIED when:** material premises remain unsupported.  
**Reject when:** conclusion exceeds the evidence scope or contradicts known facts.

### V-10 — Limitations and residual risk
- State what the evidence does not establish.
- Record unavailable evidence, blind spots, unobserved alternate paths, reliance on owner statements and unresolved dependencies.
- Link the exact OD acceptance criterion and affected invariant(s).
- Do not use a general “no issues found” statement without scope and method.

**Accept when:** limitations are explicit and the claim remains true within the bounded scope.  
**Insufficient when:** material limitations cannot be determined.  
**Escalate to owner when:** a policy/risk choice is required to proceed despite an evidence gap.

## 5. Evidence-class-specific acceptance rules

Universal V-01–V-10 checks apply to every evidence class. The following additional checks prevent one evidence type from being used to prove something it cannot establish.

| Evidence class | May support | Additional acceptance checks | Cannot establish by itself |
|---|---|---|---|
| Versioned architecture/design document | Intended design, declared responsibilities, proposed flow | Author, approval state, version, effective date, scope, supersession history | Deployed configuration, runtime enforcement, actual behavior |
| Approved policy/governance record | Business policy, authority, risk acceptance, retention or approval rule | Attributable authorized approver, decision scope, effective date, supersession/revocation | Technical implementation or correct enforcement |
| Source/configuration snapshot | Code/configuration content at an identified revision | Repository/commit or export provenance, branch/revision, build/deployment relation, redaction, completeness | That revision is deployed, active, reachable or effective in runtime |
| Deployed configuration/state export | Configuration/state at a defined environment and time | Authoritative extraction path, environment identity, timestamp, permissions, redaction, integrity | End-to-end behavior or absence of bypass paths |
| Official provider/API documentation | Documented provider contract/capability for a version | Official publisher, URL/document version, API version, date, exact operation and plan/region scope | Actual account configuration, observed provider behavior or undocumented guarantees |
| Owner interview/attestation | Context, ownership, explanation, discovery leads | Speaker role, date, exact statement, corroborating artifact request, disagreement record | Sole proof of a fact where an authoritative artifact should exist; independent verification |
| Screenshot/chat/email | Context, visible state at capture time, communication history | Original context, sender/source, timestamp, completeness, capture lineage | Authoritative configuration, full system state, durable policy or runtime enforcement |
| Test report/log | Execution result for a defined test run | Test ID/version, target build/environment, inputs, assertions, run timestamp, runner identity, raw output, exit status, coverage and reproducibility | Untested behavior, production behavior from a synthetic harness, security of untested alternate paths |
| Runtime observation/telemetry | Observed behavior in a defined environment/time window | Approved observation method, target identity, sampling/coverage, clock/time source, instrumentation integrity, correlation IDs | Universal behavior, absence of unobserved paths, historical state outside retention |
| Independent review report | Reviewer conclusions for the exact reviewed scope | Reviewer independence/competence, evidence references, method, acceptance checks, limitations, review date | Owner policy approval or uninspected systems |
| Synthetic fixture/model | Behavior of the fixture/model under its stated assumptions | Fixture source/version, assumptions, deterministic inputs, model boundaries | Real deployment/provider behavior or production readiness |

### 5.1 Evidence combination rules

- A design document plus a source snapshot can support design-to-source consistency only if revisions and scope align; it does not prove deployment.
- A source snapshot plus a deployment manifest may support a bounded deployment mapping; runtime behavior still requires appropriate verification.
- Provider documentation plus a test report may support a documented-vs-observed comparison for the exact operation/version tested; neither generalizes to other providers or operations.
- An interview may explain an artifact but does not replace the artifact when an authoritative record should exist.
- Multiple screenshots of the same underlying source are not independent corroboration.
- Two reports derived from the same unverified export are not independent sources.

## 6. Status assignment decision rules

Apply the following order after the checks:

1. **DISPUTED** if credible, material contradictions remain unresolved.
2. **STALE** if the evidence is historically applicable but not demonstrated current for the claim's stated period.
3. **UNVERIFIED** if no suitable evidence exists, intake fails, independent review is absent, or method cannot support the claim.
4. **PARTIALLY_VERIFIED** if some material elements are supported but one or more material boundaries remain open.
5. **VERIFIED** only if all applicable V-01–V-10 and evidence-class checks pass for the exact claim scope.

If both a conflict and stale evidence exist, record both facts and use DISPUTED as the primary status while noting staleness as a limitation; do not discard the conflict. If an artifact is rejected at intake, it does not become accepted evidence merely because a reviewer can read it.

### 6.1 Rejection vs insufficient evidence

| Outcome | Use when | Record |
|---|---|---|
| REJECTED artifact as evidence | Provenance/authority is invalid, artifact is materially altered/untraceable, wrong source/target, or collection violates approved scope | Reason, affected artifact, quarantine/disposal handling, whether contextual use is allowed |
| INSUFFICIENT evidence | Artifact may be authentic but does not cover the claim, is incomplete, stale, out of scope, or lacks corroboration | Missing fields/claims, additional source needed, status UNVERIFIED or PARTIALLY_VERIFIED as applicable |
| DISPUTED | Credible sources or owners conflict on a material fact | Both sides, source authority, exact contradiction, CON-ID when actual conflict exists, owner escalation |
| VERIFIED with limitation | Claim is deliberately narrow and all checks pass within that narrow boundary | Exact bounded wording and exclusions; do not extend beyond it |

A rejected artifact is not equivalent to a false claim. An insufficient evidence state is not proof that the control is absent.

## 7. Reviewer procedure and required REV record

For each reviewed claim, follow this sequence:

1. Retrieve the exact authorized EVD-ID(s) and verify access scope.
2. Read the claim and confirm CLM-ID, claim type, environment, version and time boundary.
3. Check evidence intake and chain-of-custody status under Wave 1.7.
4. Identify source authority and provenance.
5. Apply temporal and environment/scope checks.
6. Map each claim element to exact artifact fields/sections or test assertions.
7. Apply class-specific acceptance rules.
8. Complete required cross-request corroboration.
9. Search for contradictory, superseding or stale evidence.
10. Record inference premises and alternative explanations.
11. Determine claim status and document limitations.
12. Record OD/invariant impact without changing the owner decision.
13. Obtain second specialist review when reviewer competence or independence is insufficient.
14. Preserve the review record and references; do not overwrite prior decisions—append a new review when evidence changes.

Required REV record fields (from Wave 1.2, expanded only to make the procedure explicit):

| Field | Required content |
|---|---|
| REV-ID / CLM-ID | Actual review and exact claim identifiers |
| Reviewer | Role, competence, independence declaration and conflicts |
| Review date | Date performed |
| Claim scope | System/component, environment, version, operation, tenant/domain and time window |
| Sources inspected | Exact EVD-ID, revision and source authority |
| Intake/custody | Wave 1.7 intake and lineage result |
| V-01–V-10 | Pass/fail/unknown plus concise rationale for each applicable check |
| Evidence class | One or more classes from Section 5 |
| Cross-source checks | CP-ID(s), result and exact evidence references |
| Contradictions | CON-ID(s), or NONE FOUND within stated scope |
| Status | VERIFIED / PARTIALLY_VERIFIED / DISPUTED / UNVERIFIED / STALE |
| Limitations | Exact exclusions and unsupported claims |
| OD/invariant impact | Affected OD and INV; readiness implication only |
| Follow-up | Missing artifact, owner role, review trigger or second reviewer |

Do not create a REV-ID until an actual review is performed. A blank worksheet is not a review record.

## 8. Decision-criterion acceptance and owner boundary

A claim's VERIFIED status is necessary but may not be sufficient for an OD decision. Before marking an OD READY_FOR_OWNER_DECISION:
- every material factual acceptance criterion must have supporting VERIFIED claim(s);
- INFERENCE claims must retain their type and show supported premises;
- business/policy decisions must come from an attributable authorized owner, not a technical reviewer;
- required cross-request checks must be complete;
- contradictions must be resolved or explicitly presented to the owner with residual risk;
- stale, unverified or partial claims must not silently satisfy material criteria;
- all dependencies and scope exclusions must be visible in the decision brief.

The owner may ACCEPT, REJECT, AMEND or DEFER an OD decision only through an attributable owner disposition record. A reviewer does not change OD status. An owner may decide a policy question with disclosed evidence gaps only where the decision framework permits it; this does not convert the underlying factual claim to VERIFIED.

### 8.1 Special claim classes from Wave 1.3

| Claim class | Required basis | Reviewer boundary |
|---|---|---|
| Current-state identity, topology, key custody, provider capability, state ownership, SLO or workflow fact | VERIFIED authoritative, versioned, in-scope evidence | Owner assertion alone is not independent verification |
| Cross-source consistency or technical behavior inferred from multiple artifacts | VERIFIED material input claims; inference separately labeled | Do not label the inference as directly observed fact |
| Business policy, risk appetite, approval/emergency authority, compliance requirement | Attributable owner-approved source or explicit owner decision | Reviewer cannot manufacture policy approval |
| Design direction/normative principle | Research-supported proposal | Remains OPEN until owner ratification; P0-01–P0-04 remain NOT APPROVED |
| Implementation/runtime enforcement | ER-12/source-test evidence plus appropriate approved verification | Not assessable under current Stage 0 boundary |

## 9. Cross-request and invariant coverage application

Wave 1.8 defines nine cross-request checkpoints CP-01–CP-09 and 30 invariant families. This protocol requires the reviewer to:
- execute only the documentary comparison possible within the separately authorized scope;
- mark each checkpoint NOT PERFORMED until actual source artifacts are available and compared;
- record exact EVD/CLM/REV references after real intake/review;
- avoid treating a derived OD-to-ER join as a direct source mapping;
- keep ER-12 DEFERRED / NOT AUTHORIZED until Stage 0 closure and separate explicit source/test inspection approval.

No checkpoint is considered complete merely because the matrix names it.

## 10. Review failure, escalation and re-review

Stop and escalate when:
- artifact access exceeds approved scope or exposes secrets/sensitive payloads;
- source authority is disputed or unclear;
- provenance/integrity cannot be trusted;
- evidence appears altered, incomplete or superseded;
- a material contradiction is found;
- reviewer independence or competence is inadequate;
- the claim requires source/runtime inspection not separately approved;
- a test would require execution beyond an approved environment or scope.

When new evidence arrives:
- retain the original artifact and prior REV record;
- intake the new artifact under Wave 1.7;
- create new claim/review records only as appropriate;
- preserve old statuses and explain the transition;
- do not silently rewrite prior findings or reuse IDs.

## 11. Acceptance checklist template

Use this checklist for a future real review; it is not a current review and must not be pre-checked.

| Check | Result | Evidence reference / rationale |
|---|---|---|
| Claim is atomic, falsifiable and scoped (V-01) | NOT STARTED | — |
| Source authority and provenance established (V-02) | NOT STARTED | — |
| Intake, integrity and custody acceptable (V-03) | NOT STARTED | — |
| Effective date/version fits claim period (V-04) | NOT STARTED | — |
| Environment and component scope match (V-05) | NOT STARTED | — |
| All material claim elements covered (V-06) | NOT STARTED | — |
| Required corroboration and contradiction search complete (V-07) | NOT STARTED | — |
| Method/test is valid and reproducible where applicable (V-08) | NOT STARTED | — |
| Facts and inferences are separated (V-09) | NOT STARTED | — |
| Limitations and residual risk are explicit (V-10) | NOT STARTED | — |
| Reviewer independence and competence confirmed | NOT STARTED | — |
| Owner decision boundary preserved | NOT STARTED | — |

## 12. Current state and explicit non-claims

| Measure | Current state |
|---|---|
| Evidence artifacts received | 0 |
| Claims evaluated | 0 |
| Independent reviews completed | 0 |
| Conflicts recorded | 0 |
| Cross-request checkpoints performed | 0/9 |
| Owner decisions approved | 0/14 |
| P0 principles ratified | 0/4 |
| Implementation gates demonstrated passed | 0/5 |
| ER-01–ER-11 | NOT DISPATCHED / NOT AUTHORIZED |
| ER-12 | DEFERRED / NOT AUTHORIZED |
| Runtime/source/test inspection | NOT PERFORMED / NOT AUTHORIZED |
| Stage 0 | ACTIVE |
| Implementation | NOT AUTHORIZED |

This document does not claim that any invariant is implemented, that any evidence source has been validated, or that any control is effective. It establishes only a proposed future reviewer methodology.

## 13. Exit criteria

Wave 1.9 documentation is complete when:
- universal V-01–V-10 checks are defined;
- evidence-class-specific limits are explicit;
- reviewer independence and competence are recorded;
- VERIFIED/PARTIALLY_VERIFIED/DISPUTED/UNVERIFIED/STALE decisions have consistent criteria;
- REJECTED is distinguished from INSUFFICIENT and from a false claim;
- OD owner decisions remain separate from technical evidence verification;
- Wave 1.2, Wave 1.3, Wave 1.7 and Wave 1.8 terminology and identifiers are preserved;
- no evidence IDs or review records are fabricated;
- Stage 0 and ER-12 restrictions remain unchanged.

**Wave 1.9 status:** METHODOLOGY PREPARED — PROPOSED / NOT RATIFIED.  
**Evidence coverage:** NONE — no artifacts received or claims evaluated.  
**Review execution:** NONE — no REV records created.  
**Owner decisions:** NONE APPROVED.  
**Implementation readiness:** NOT ASSESSABLE.

## 14. Next loop

Next documentation-only loop: **Wave 1.10 — Adversarial Evidence Integrity & Verification Failure-Mode Review**. Challenge this proposed methodology against forged or misattributed artifacts, stale-but-valid documents, environment substitution, correlated sources, incomplete test reports, reviewer conflicts, evidence laundering through derivatives, contradictory owner attestations, and claims that exceed their evidence. Produce explicit failure scenarios, detection controls, residual risks and revisions needed before any owner ratification. No evidence collection, test execution, source access or implementation is authorized.
