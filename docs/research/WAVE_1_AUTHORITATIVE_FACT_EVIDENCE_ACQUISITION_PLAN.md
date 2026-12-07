# Wave 1 — Authoritative-Fact Evidence Acquisition Plan

**Status:** Documentation-only acquisition plan; no evidence request dispatched and no owner decision approved  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Scope:** ER-01–ER-12 from the Authorization Owner Decision Closure & Evidence Acquisition Plan  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** No deployment inspection, live evidence collection, source-code inspection, installation, prototype, benchmark, penetration test, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Objective and decision boundary

Wave 1 converts the existing evidence-request register into a controlled acquisition protocol. It defines what evidence would be admissible, who is accountable by role, how provenance and freshness should be checked, how sensitive material should be minimized, and how gaps or conflicts should be recorded.

This record does **not**:
- assert that any requested artifact exists or reflects a current deployment;
- dispatch requests to owners or collect evidence;
- approve any OD-01–OD-14 decision;
- select an identity protocol, PDP, policy engine, token format, key-management product, broker, TTL, SLO, or provider execution pattern;
- authorize access to deployment, VPS, R0, production, source code, or DailyBot runtime;
- authorize implementation, testing, merge, PR, or deployment.

Wave 1 is a plan for later, separately authorized acquisition. While Stage 0 is active, only this documentary planning is in scope.

## 2. Source baseline and discrepancy register

### 2.1 Source baseline

The authoritative request inventory inspected for this plan is Section 6 of:
[Authorization Owner Decision Closure & Evidence Acquisition Plan](AUTHORIZATION_OWNER_DECISION_CLOSURE_AND_EVIDENCE_ACQUISITION_PLAN.md).

It contains exactly twelve request identifiers: ER-01 through ER-12. The request descriptions, owner roles, validation methods, and mapped decisions are reproduced and operationalized below without asserting that any artifact has been supplied.

### 2.2 Discrepancies requiring explicit reconciliation

| ID | Observed discrepancy | Wave 1 treatment | Closure required |
|---|---|---|---|
| D-01 | Master Design previously referred to “ER-01/ER-13”, while the source register contains ER-01–ER-12 only | Treat ER-13 as an unsupported reference; do not invent a thirteenth request | Master Design sequence corrected to ER-01–ER-12 |
| D-02 | ER-04 maps to OD-01, OD-07 and “OD-24/25 dependencies”, but the decision packet contains OD-01–OD-14 | Preserve ER-04 as a valid state-ownership evidence request; mark OD-24/25 as unresolved invalid cross-references, not valid dependencies | Source owner to confirm intended OD mapping in a later documentation amendment |
| D-03 | The source plan's “Do now” text says request ER-01–ER-11, omitting ER-12 | Wave 1 includes ER-12 in the inventory but keeps it deferred because it requires future, separately approved source/test inspection | Amend source plan to say ER-01–ER-12, with ER-12 collection explicitly gated |
| D-04 | Source plan's “Next loop” still names Wave 0 ratification, although Wave 0 record now exists | Treat Wave 0 as completed as a packet, not ratified; Wave 1 is the next research loop | Update source plan's next-loop text to Wave 1 |

These are documentary consistency findings. They do not prove anything about deployed systems.

## 3. Evidence request acquisition matrix

| Request | Evidence sought (source register) | Accountable source role | Admissible evidence for later review | Validation / acceptance checks | Current collection status |
|---|---|---|---|---|---|
| ER-01 | Workload identity issuance/registration, task-assignment binding, revocation source | Identity/orchestrator owner | Versioned architecture/sequence diagram; authoritative identity and task API/schema contracts; approved lifecycle procedure | Identify one authoritative source per identity and assignment fact; verify issuer can validate assignment without relying on untrusted free-form claims; cover disablement, reassignment, cancellation and replay | NOT COLLECTED — Stage 0 |
| ER-02 | Gateway, Issuer, Adapter trust topology and service authentication configuration | Platform/security engineering | Versioned trust-boundary diagram; redacted configuration excerpts; service-authentication contracts; deployment topology document supplied through an approved channel | Verify each hop's authenticated peer, audience, trust anchor and bypass path; compare diagram to versioned config metadata; secrets must remain redacted | NOT COLLECTED — Stage 0 |
| ER-03 | Key custody, signing permissions, rotation/revocation and recovery procedure | Security/key owner | Approved key-management policy; role/permission matrix; rotation and recovery runbooks; KMS/HSM capability documentation | No private-key export; establish who can request/sign/rotate/revoke/recover; identify dual control and compromise response; distinguish documented procedure from demonstrated recovery | NOT COLLECTED — Stage 0 |
| ER-04 | Task, assignment, approval, policy, workload and resource state-owner map with revision semantics | Relevant service owners | Ownership/RACI matrix; API and schema contracts; version/revision semantics; event contract documentation | Every state dimension has a named authoritative service role, read/write authority, revision model and revocation path; unresolved OD-24/25 mapping remains flagged | NOT COLLECTED — Stage 0 |
| ER-05 | Representative domain action/resource/parameter examples, including high-precision values and tenant ownership | Domain owners | Synthetic, non-sensitive schemas and example fixtures; typed API contracts; proposed golden vectors | Verify immutable action identity/version, tenant/resource binding, numeric precision, null/absent/default semantics, and exact Adapter parameter binding; no production payloads required | NOT COLLECTED — synthetic examples may be prepared as documentation only |
| ER-06 | Provider conditional write, idempotency, cancellation, outcome lookup and retry semantics | Integration/provider owners | Official provider API documentation with version/date; provider contract references; operation-specific capability matrix | Verify per-operation scope, retention, duplicate behavior, conditional semantics, cancellation point and outcome lookup; distinguish documented guarantee from observed behavior | NOT COLLECTED — public documentation review requires a later approved research step |
| ER-07 | Business impact/reversibility matrix and human approval policy | Domain/business owners | Owner-reviewed action inventory; risk/reversibility matrix; approved approval policy | Each action has impact, reversibility, residual effect, approval requirement and accountable business owner; unclassified actions remain non-executable by design proposal | NOT COLLECTED — no business policy supplied |
| ER-08 | Compliance, privacy, audit retention, access, integrity and legal-hold requirements | Compliance/privacy/security governance | Approved policy/requirements record; retention schedule; legal-hold and access-control policy | Confirm jurisdiction/scope, data categories, retention/deletion exceptions, access roles, integrity requirements and legal-hold precedence; do not infer legal requirements | NOT COLLECTED — no governance record supplied |
| ER-09 | Emergency-deny authority, on-call ownership, scope, propagation and rollback rules | Security governance/incident response | Approved incident runbook; authority matrix; escalation and rollback procedure | Identify who may invoke, what scope is covered, how propagation is confirmed, who may reverse, and how false positives are handled; authority must be attributable | NOT COLLECTED — no emergency governance record supplied |
| ER-10 | Workload SLOs, authoritative-service availability, latency budgets and degraded modes | SRE/business owners | Approved SLOs/SLIs; service dependency map; incident summaries; documented degraded-mode policy | Separate target from measured performance; define measurement window, percentile, error budget and risk-specific behavior; no new benchmark in this wave | NOT COLLECTED — no SLO evidence supplied |
| ER-11 | Policy authoring, review, activation, rollback and diagnostics workflow | Security/platform engineering | Process documents; policy lifecycle contracts; redacted sample review/activation records; rollback procedure | Identify separation of duties, immutable versions, approval gates, activation provenance, rollback semantics and diagnostic leakage controls | NOT COLLECTED — no workflow artifact supplied |
| ER-12 | Existing authorization tests and source-level PEP enforcement inventory | Engineering/security owners | Later, explicitly approved source/test inventory; test catalog; architecture-to-code traceability | Map each protected boundary to enforcement and bypass tests; distinguish test existence from passing execution and code presence from effective runtime enforcement | DEFERRED — source/test inspection prohibited in current Stage 0 scope |

## 4. Evidence provenance contract

Every artifact submitted in a future authorized wave must carry the following metadata:

1. **Evidence ID:** stable identifier, separate from ER request ID.
2. **Request mapping:** one or more ER IDs and the exact claim(s) it supports.
3. **Source authority:** system/document owner role and authoritative system or repository.
4. **Artifact identity:** title/path or API/schema identifier, version, commit/revision, provider API version, or policy ID as applicable.
5. **Temporal metadata:** created/updated date, effective date, retrieval date, and known expiry/review date.
6. **Scope:** environment, domain, service, operation, tenant class, and deployment/version scope.
7. **Acquisition method:** owner-provided export, approved document retrieval, official provider documentation, or approved interview corroborated by artifacts.
8. **Integrity:** checksum or immutable revision identifier where available; record whether integrity was independently verified.
9. **Sensitivity handling:** classification, redactions, data minimization, and storage/access restrictions.
10. **Reviewer record:** reviewer role, validation steps, limitations, status, and review date.

A screenshot, chat message, or verbal statement may provide context but must not be sole proof where an authoritative, versioned artifact should exist. An artifact's presence proves only that the artifact was obtained; it does not prove that the described system matches it.

## 5. Evidence status and claim handling

Use the repository vocabulary:

- **VERIFIED:** exact claim checked against suitable, authoritative, in-scope evidence.
- **PARTIALLY_VERIFIED:** some elements supported; material scope or provenance gaps remain.
- **DISPUTED:** credible sources conflict or source owners disagree.
- **UNVERIFIED:** evidence is missing, insufficient, or not independently checked.
- **STALE:** evidence was once applicable but may no longer represent the current state.

Each claim must also be typed **FACT**, **INFERENCE**, **HYPOTHESIS**, or **UNKNOWN**. Do not promote a design intention, interview statement, old diagram, or test fixture into a current production FACT.

Conflicting artifacts are retained as conflicting evidence with their versions and dates. The reviewer must not choose the convenient source silently. Escalate to the authoritative owner and keep the affected decision OPEN until reconciled.

## 6. Safe acquisition protocol — only after authorization

When Stage 0 has closed and a separate scope/access approval exists, acquisition should follow this sequence:

1. **Authorize scope:** identify exact ER IDs, environments, repositories, systems, permitted readers, and time window. Approval for one request does not authorize adjacent inspection.
2. **Ask the accountable role:** request the artifact from its owner; do not independently browse production or infrastructure.
3. **Prefer documentary sources:** use versioned contracts, policies, architecture records and official provider documentation before requesting configuration or system evidence.
4. **Minimize collection:** request only fields needed to answer the claim. Never request private keys, live bearer tokens, passwords, raw secrets, customer payloads, or unrelated personal data.
5. **Redact and inspect metadata:** validate version, source, scope and dates without exposing secret values.
6. **Cross-check:** compare related artifacts from independent authorities where possible (for example, task authority and workload identity authority).
7. **Record limitations:** note what the artifact cannot prove, including deployment drift and runtime behavior.
8. **Review independently:** a reviewer other than the artifact author/owner validates material P0 evidence.
9. **Update the evidence ledger:** link artifact ID, claim, ER, OD, status, reviewer and unresolved gaps.
10. **Stop on scope mismatch:** if access would require VPS, R0, production, DailyBot runtime, source code, or a wider permission than approved, stop and request a separate explicit decision.

This protocol is prospective. None of these acquisition steps was performed as part of Wave 1.

## 7. Sensitivity, retention and handling rules

- No secret material is admissible in the evidence repository. Use redacted configuration and capability statements.
- Private keys, signing seeds, passwords, access tokens, session cookies and recovery codes must never be copied into research records.
- Prefer synthetic examples for ER-05; avoid production data unless a later, explicit legal/security basis and minimization plan exists.
- For ER-03, validate custody and recovery design without exporting key material or exercising recovery.
- For ER-08, the approved governance owner must define retention and legal-hold rules; this plan does not set retention periods.
- Access to collected evidence should be limited to named reviewer roles; do not assume the research repository is an approved store for regulated or confidential artifacts.
- If an artifact is overshared, quarantine/restrict it through the approved repository process and record the incident without reproducing the sensitive value.

## 8. Prioritization and dependency-aware sequence

**P0 evidence first (planning priority, not authorization to collect):**
1. ER-01 — originating workload/task provenance.
2. ER-02 — trust topology and service authentication.
3. ER-03 — key custody and recovery.
4. ER-04 — authoritative state ownership and revision semantics.
5. ER-05 — action/resource/parameter semantics.
6. ER-07 — risk and approval policy, because action execution semantics cannot be responsibly evaluated without business impact.

**Next, based on the intended protected-operation scope:**
- ER-06 for provider conditional/idempotency/cancellation capabilities.
- ER-08 and ER-09 for audit/compliance and emergency-deny governance.
- ER-10 for freshness/availability trade-offs.
- ER-11 for policy lifecycle and diagnostics.
- ER-12 only after explicit source/test inspection approval; it is not part of current Wave 1 collection.

This ordering is a proposed sequence. It does not change the source register's priority labels or owner accountability.

## 9. Missing evidence and decision behavior

- Missing P0 evidence leaves dependent OD decisions **OPEN** and technical selection **DEFERRED**.
- A source owner who cannot supply an artifact must identify the authoritative source, explain the gap, and name a review trigger; absence is not evidence that a control exists.
- If only a future design exists, label it as intended design, not current-state fact.
- If a provider capability is undocumented, classify it UNKNOWN; do not infer support from a generic API feature.
- If state ownership is split or contested, record each candidate owner and keep the decision OPEN.
- If evidence is stale, request a current version only after authorization; do not refresh it by inspecting a live system.
- If ER-12 is not authorized, readiness remains NOT ASSESSABLE for source-level enforcement claims.
- No OD decision becomes ACCEPTED merely because an evidence artifact is received. Owner disposition remains a separate recorded action.

## 10. ER-to-OD traceability and unresolved mapping

The ER-to-OD mappings below are copied from the source register, except ER-04's invalid OD-24/25 reference is explicitly excluded pending correction:

| ER | Source-register mapping | Wave 1 handling |
|---|---|---|
| ER-01 | OD-01, OD-02 | Provenance and assignment facts |
| ER-02 | OD-02, OD-13 | Trust topology and authentication |
| ER-03 | OD-13 | Key custody and recovery |
| ER-04 | OD-01, OD-07; plus invalid OD-24/25 text | State ownership; OD-24/25 unresolved, no invented mapping |
| ER-05 | OD-05, OD-06, OD-08 | Domain action and parameter semantics |
| ER-06 | OD-09, OD-10 | Provider operation guarantees |
| ER-07 | OD-06, OD-08, OD-09 | Business impact and approval |
| ER-08 | OD-11 | Audit/compliance governance |
| ER-09 | OD-12 | Emergency deny governance |
| ER-10 | OD-07, OD-14 | SLO/freshness trade-offs |
| ER-11 | OD-03, OD-04, OD-11, OD-12 | Policy lifecycle |
| ER-12 | Readiness evidence; no OD mapping in source | Future source/test inspection only |

No additional OD mappings are inferred in this record.

## 11. Wave 1 exit criteria

Wave 1 planning is complete when:
- ER-01–ER-12 are represented without inventing request IDs;
- every request has an accountable owner role, admissible artifact types, provenance checks, sensitivity constraints and status;
- Stage 0 and separate-approval boundaries are explicit;
- discrepancies D-01–D-04 are visible and assigned a resolution path;
- missing/conflicting/stale evidence behavior is defined;
- the Master Design index and next-loop sequence point to this record.

**Wave 1 planning status:** DOCUMENTED.  
**Evidence collection status:** NOT STARTED.  
**Owner decisions:** NONE APPROVED.  
**Implementation readiness:** NOT ASSESSABLE.

## 12. Next loop

After this planning record is reviewed, the next documentation-only loop should be **Wave 1 evidence-request packet normalization and owner-disposition preparation**: convert ER-01–ER-12 into concise, owner-addressable request packets, preserve the unresolved ER-04 OD-24/25 mapping, and prepare explicit ACCEPT / REJECT / AMEND / DEFER fields for any owner response. Do not dispatch requests or collect live evidence without separate authorization and Stage 0 closure.
