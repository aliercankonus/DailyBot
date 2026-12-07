# Wave 1.1 — Owner Evidence Request Packets

**Status:** Request packets prepared for review; NOT DISPATCHED  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Wave 1 — Authoritative-Fact Evidence Acquisition Plan; Authorization Owner Decision Closure & Evidence Acquisition Plan  
**Scope:** ER-01–ER-12; no evidence acquisition or owner decision  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation only. No owner outreach, deployment inspection, source-code inspection, VPS, R0, DailyBot runtime, production access, installation, prototype, benchmark, penetration test, or trading-code changes.

---

## 1. Purpose and use

This record converts each ER item into an owner-addressable request packet. Each packet states the question, requested deliverable, minimum contents, acceptance checks, exclusions, and response fields.

**These packets are drafts.** They have not been sent to any owner. The role names are taken from the source evidence register; no individual approver or contact is inferred.

A future request may be dispatched only after:
- Stage 0 is closed;
- a separate owner-approved scope identifies the exact ER item, recipient role, permitted source, and handling location;
- any required security/privacy/legal approval is obtained.

ER-12 remains explicitly deferred because it requires source/test inventory and source-level PEP inspection.

## 2. Common request header

Use this header when a packet is later authorized for dispatch:

| Field | Required value |
|---|---|
| Request ID | ER-xx |
| Request title | Exact title from the packet |
| Requested from | Accountable source-owner role |
| Decision dependencies | Only the OD mappings in the source register; ER-04 OD-24/25 remains unresolved |
| Scope/environment | Must be explicitly supplied by the approving owner; never infer production scope |
| Requested as-of date | Set at dispatch time |
| Evidence return location | Must be explicitly approved; do not assume this research repository is suitable for sensitive evidence |
| Request status | DRAFT / NOT DISPATCHED |
| Security/privacy handling | Redact secrets and minimize personal/customer data |

## 3. Individual request packets

### ER-01 — Workload identity issuance, task assignment binding, and revocation

**Requested from:** Identity/orchestrator owner  
**Decision dependencies:** OD-01, OD-02

**Request question:** Which authoritative systems establish a workload's identity, assign that workload to a task, bind the assignment to the identity presented downstream, and revoke or invalidate that relationship?

**Requested deliverables**
1. Current identity registration and issuance flow, with component roles.
2. Task creation/assignment source-of-truth contract and relevant schema/API references.
3. Explicit mapping from workload identity to task assignment.
4. Disablement, reassignment, task cancellation, and revocation lifecycle.
5. Trust assumptions for orchestrator, Gateway, Issuer, and any registry.

**Minimum contents:** authoritative owner per fact; identity and assignment identifiers (redacted or synthetic where needed); lifecycle transitions; version/revision semantics; credential expiry/revocation source; known bypass or delegated assertion paths.

**Acceptance checks**
- Identity and task assignment have explicit, independently identifiable authorities.
- Issuer validation does not depend solely on untrusted caller-supplied identity/task claims.
- Reassignment, disablement, cancellation, and replay cases are described.
- Any unresolved trust assumption is marked UNKNOWN, not silently assumed.

**Do not provide:** live tokens, credentials, personal data, or secret configuration.

**Owner response:** ACCEPT AS ACCURATE / AMEND / UNAVAILABLE / OUT OF SCOPE. Identify source artifacts, versions/dates, limitations, and accountable reviewer.

### ER-02 — Gateway, Issuer, Adapter trust topology and service authentication

**Requested from:** Platform/security engineering  
**Decision dependencies:** OD-02, OD-13

**Request question:** What are the actual trust boundaries and authenticated service-to-service relationships among Gateway, Issuer, Adapters, and protected resources within the explicitly approved scope?

**Requested deliverables**
1. Versioned trust-boundary and service-topology diagram.
2. Service-authentication contract per hop.
3. Redacted configuration or policy excerpts that substantiate the diagram.
4. Audience, peer identity, trust-anchor, and bypass-path description.

**Minimum contents:** component identity; caller/receiver; authentication mechanism category; certificate/key owner role; audience binding; network boundary; alternate paths; configuration version/date.

**Acceptance checks**
- Every hop has an identified authenticated peer and receiving audience.
- The diagram distinguishes intended architecture from current deployed configuration.
- Direct/bypass paths to Adapter or protected resources are represented.
- Configuration corroborates the diagram without exposing secret values.

**Do not provide:** private keys, passwords, bearer tokens, raw secret values, or unrestricted infrastructure exports.

**Owner response:** ACCEPT AS ACCURATE / AMEND / UNAVAILABLE / OUT OF SCOPE, with evidence IDs and known deployment drift.

### ER-03 — Key custody, signing permissions, rotation, revocation, and recovery

**Requested from:** Security/key owner  
**Decision dependencies:** OD-13

**Request question:** Which roles and controlled systems can request, perform, approve, rotate, revoke, and recover signing-key operations, and what are the documented compromise procedures?

**Requested deliverables**
1. Approved key-management/custody policy.
2. Role and permission matrix for signing and lifecycle operations.
3. Rotation, revocation, backup, and recovery procedures.
4. KMS/HSM capability documentation where applicable.
5. Dual-control and compromise-response requirements.

**Minimum contents:** key purpose/class; custody boundary; permitted operations; approval separation; rotation/revocation triggers; recovery authority; audit trail; documented recovery limitations.

**Acceptance checks**
- No individual or workload can silently obtain unrestricted signing authority.
- Signing, rotation, revocation, and recovery authorities are explicit.
- Key export restrictions and compromise response are documented.
- Procedure documentation is not misrepresented as a demonstrated recovery test.

**Do not provide:** private keys, seeds, recovery codes, key backups, credentials, or live signing material. No key export or recovery exercise is requested.

**Owner response:** ACCEPT AS ACCURATE / AMEND / UNAVAILABLE / OUT OF SCOPE. State whether procedures are approved, current, and tested; distinguish each status.

### ER-04 — Authoritative state ownership and revision semantics

**Requested from:** Relevant service owners  
**Decision dependencies:** OD-01, OD-07. The source register also contains invalid OD-24/25 cross-references; those remain unresolved and are not dependencies.

**Request question:** Which service is authoritative for each task, assignment, approval, policy, workload, and resource state dimension, and how are changes/revocations versioned and observed?

**Requested deliverables**
1. State ownership/RACI matrix.
2. API/schema contracts for authoritative reads and writes.
3. Revision/version/ETag semantics, if defined.
4. Event/change notification contract and reconciliation mechanism.
5. Revocation and deletion lifecycle per state dimension.

**Minimum contents:** state dimension; authoritative owner; read/write authority; stable identifier; version monotonicity/ordering; update and revocation semantics; event delivery guarantees; reconciliation source.

**Acceptance checks**
- Each state dimension has a clear source of truth or an explicitly documented split authority.
- Consumers can distinguish stale state from current state using defined version semantics.
- Event delivery is not presented as the sole correctness mechanism where authoritative reconciliation is required.
- OD-24/25 mapping is left unresolved until source owner supplies a corrected mapping.

**Do not provide:** live customer records or unrestricted production database dumps.

**Owner response:** ACCEPT AS ACCURATE / AMEND / UNAVAILABLE / OUT OF SCOPE. For each disputed state dimension, identify competing authorities and escalation owner.

### ER-05 — Domain action, resource, and parameter examples

**Requested from:** Domain owners  
**Decision dependencies:** OD-05, OD-06, OD-08

**Request question:** What representative typed actions and resources are needed to define exact authorization scope, tenant ownership, parameter binding, and risk metadata?

**Requested deliverables**
1. Small representative action/resource catalog.
2. Typed parameter schemas and resource identity/tenant ownership rules.
3. Synthetic examples including high-precision numeric values.
4. Proposed cross-language golden vectors for null/absent/default, arrays, Unicode, opaque identifiers, and numeric precision.
5. Adapter-input to provider-request mapping for representative operations, if documented.

**Minimum contents:** namespaced action ID and version; resource type/identity; tenant resolution; parameter type/constraints; canonicalization assumptions; risk metadata source; expected binding behavior.

**Acceptance checks**
- Examples are synthetic or otherwise approved and minimized.
- Action/resource/tenant identity is unambiguous.
- High-precision values are not silently coerced or rounded.
- Null, absent, default, and array semantics are explicit.
- Domain examples do not imply authority to downgrade platform risk floors.

**Do not provide:** production payloads, customer data, secrets, or real transaction identifiers.

**Owner response:** ACCEPT AS REPRESENTATIVE / AMEND / UNAVAILABLE / OUT OF SCOPE. Identify missing domain coverage and schema owner.

### ER-06 — Provider conditional write, idempotency, cancellation, outcome lookup, and retry

**Requested from:** Integration/provider owners  
**Decision dependencies:** OD-09, OD-10

**Request question:** For each intended provider operation, what guarantees are documented for conditional writes, idempotency, cancellation, outcome lookup, and retries?

**Requested deliverables**
1. Provider API documentation with version/date.
2. Operation-specific capability matrix.
3. Idempotency scope, key retention, and duplicate-response semantics.
4. Conditional-write/version precondition semantics.
5. Cancellation/abort lifecycle and operation outcome lookup.
6. Retry/rate-limit/partial-failure documentation.

**Minimum contents:** provider and API version; operation; capability; documented guarantee; constraints; retention window; failure/unknown-outcome behavior; source URL/document revision.

**Acceptance checks**
- Claims are operation-specific, not generalized from a provider-wide feature label.
- Documented guarantees are distinguished from observed behavior.
- Unknown outcome is treated separately from confirmed failure.
- Unsupported capabilities and residual race conditions are explicit.

**Do not provide:** live API keys, account secrets, production requests, or perform provider calls.

**Owner response:** ACCEPT AS DOCUMENTED / AMEND / UNKNOWN / OUT OF SCOPE. Attach authoritative documentation references and note version mismatch.

### ER-07 — Business impact, reversibility, and human approval policy

**Requested from:** Domain/business owners  
**Decision dependencies:** OD-06, OD-08, OD-09

**Request question:** What are the business consequences and recovery characteristics of representative domain actions, and which actions require human approval?

**Requested deliverables**
1. Owner-reviewed action inventory.
2. Impact and reversibility/compensation matrix.
3. Human approval policy and authority roles.
4. Separation-of-duties requirements.
5. Residual-effect and remediation expectations.

**Minimum contents:** action; business owner; impact dimensions; reversibility; compensation path; irreversible boundary; approval requirement; approver role; exception process.

**Acceptance checks**
- Every in-scope action has an accountable business owner and impact rationale.
- Approval requirements are explicit and not inferred by engineering.
- Reversibility distinguishes true cancellation from compensating action.
- Unclassified actions remain unresolved and cannot be treated as low risk by default.

**Do not provide:** personal employee records or confidential customer data.

**Owner response:** ACCEPT / AMEND / DEFER / OUT OF SCOPE. Record decision owner, rationale, effective date, and review trigger.

### ER-08 — Compliance, privacy, audit, retention, integrity, and legal hold

**Requested from:** Compliance/privacy/security governance  
**Decision dependencies:** OD-11

**Request question:** Which approved governance requirements apply to authorization and execution audit evidence, including access, integrity, retention, deletion, and legal hold?

**Requested deliverables**
1. Approved compliance/privacy/security requirements record.
2. Audit retention schedule and access policy.
3. Integrity/tamper-evidence requirements.
4. Legal-hold and deletion-exception rules.
5. Data minimization and disclosure constraints.

**Minimum contents:** jurisdiction and scope as defined by owner; data categories; purpose; access roles; retention trigger/period; deletion rules; legal-hold precedence; integrity controls; review authority.

**Acceptance checks**
- Requirements are tied to an approved authority and applicable scope.
- Retention periods are supplied by governance, not invented by engineering.
- Legal hold, deletion, and access conflicts have an explicit precedence owner.
- No compliance conclusion is inferred from this request packet.

**Do not provide:** raw audit logs, personal data, customer content, or legal advice outside the approved process.

**Owner response:** ACCEPT AS CURRENT / AMEND / UNAVAILABLE / OUT OF SCOPE. Identify authoritative policy and effective date.

### ER-09 — Emergency-deny authority and incident procedure

**Requested from:** Security governance/incident response  
**Decision dependencies:** OD-12

**Request question:** Who is authorized to invoke emergency deny, what can it affect, how is propagation verified, and who can reverse it?

**Requested deliverables**
1. Approved emergency authority matrix.
2. Incident runbook and escalation path.
3. Scope/targeting and propagation-confirmation procedure.
4. Rollback/reversal authority and safeguards.
5. Audit and false-positive handling requirements.

**Minimum contents:** invoking role; eligible trigger; scope; precedence; propagation expectations; confirmation source; rollback authority; dual control (if required); audit record.

**Acceptance checks**
- Invocation and reversal authority are attributable.
- Scope and precedence are unambiguous.
- Propagation confirmation is not assumed from command acceptance.
- False positives, partial propagation, and rollback failure have documented handling.

**Do not provide:** operational credentials or invoke/modify any live emergency control.

**Owner response:** ACCEPT AS CURRENT / AMEND / UNAVAILABLE / OUT OF SCOPE. Identify policy/runbook version and unresolved incident risks.

### ER-10 — Workload SLOs, authoritative-service availability, latency, and degraded modes

**Requested from:** SRE/business owners  
**Decision dependencies:** OD-07, OD-14

**Request question:** What approved service objectives and measured operational evidence constrain authorization freshness, availability, latency, and degraded behavior?

**Requested deliverables**
1. Approved SLO/SLI definitions and measurement windows.
2. Service dependency/critical-path map.
3. Relevant incident summaries or error-budget records, if approved for sharing.
4. Degraded-mode policy by action/risk class.
5. Existing latency budget allocation.

**Minimum contents:** objective vs measured result; percentile/window; dependency; error budget; outage/degradation behavior; owner; review date.

**Acceptance checks**
- Targets are distinguished from observed measurements.
- Measurement period and percentile are explicit.
- No numeric TTL or latency target is invented from incomplete data.
- Degraded behavior is linked to risk and business impact, not convenience alone.

**Do not provide:** raw telemetry exports or customer-identifying traces unless separately approved and minimized.

**Owner response:** ACCEPT AS CURRENT / AMEND / UNAVAILABLE / OUT OF SCOPE. Identify SLO owner and data limitations.

### ER-11 — Policy authoring, review, activation, rollback, and diagnostics

**Requested from:** Security/platform engineering  
**Decision dependencies:** OD-03, OD-04, OD-11, OD-12

**Request question:** What is the current approved lifecycle for authoring, reviewing, testing, activating, diagnosing, and rolling back authorization policy?

**Requested deliverables**
1. Policy lifecycle/process documentation.
2. Role/separation-of-duties matrix.
3. Versioning and activation provenance contract.
4. Rollback procedure.
5. Redacted examples of review/activation evidence and diagnostic output.

**Minimum contents:** author/reviewer/approver roles; policy identity/version; test gate; activation authority; propagation/rollback; diagnostics access; sensitive-data handling.

**Acceptance checks**
- Authoring, approval, and activation responsibilities are distinguishable.
- Policy versions and activation provenance are traceable.
- Rollback semantics and failure modes are documented.
- Diagnostics do not expose secrets or sensitive policy context to unauthorized agents.

**Do not provide:** unredacted policies containing secrets, production decision logs, or privileged credentials.

**Owner response:** ACCEPT AS CURRENT / AMEND / UNAVAILABLE / OUT OF SCOPE. Identify policy owner and authoritative process revision.

### ER-12 — Existing authorization tests and source-level PEP enforcement inventory

**Requested from:** Engineering/security owners  
**Decision mapping:** Readiness evidence only; source register assigns no OD mapping.

<badge>DEFERRED — NOT REQUESTED</badge>

**Request question:** After Stage 0 closure and separate source-inspection approval, which existing tests and source-level enforcement points substantiate authorization at each protected boundary?

**Potential future deliverables (only if separately authorized)**
1. Source/test inventory limited to approved repositories and paths.
2. Protected-resource/PEP mapping to code locations and tests.
3. Bypass-path and negative-test catalog.
4. Test execution evidence with exact commit, command, environment, and result.
5. Traceability from candidate invariants to implementation and tests.

**Acceptance checks**
- Every in-scope protected boundary is mapped to enforcement and bypass coverage.
- Test existence is distinct from a passing test run.
- Source-level enforcement is distinct from effective runtime enforcement.
- Results identify exact commit and environment.
- No production inspection or runtime change is implied.

**Current disposition:** DEFERRED. No source paths, repositories, test suites, or systems are authorized for inspection in this wave.

**Owner response (future only):** ACCEPT SCOPE / AMEND / UNAVAILABLE / OUT OF SCOPE. Must include separate approval reference before any inspection.

## 4. Standard owner response and disposition template

For each ER packet, an owner response must use this structure:

| Field | Owner response |
|---|---|
| Request ID | ER-xx |
| Disposition | ACCEPT AS CURRENT / AMEND / UNAVAILABLE / UNKNOWN / OUT OF SCOPE / DEFER |
| Accountable owner role | |
| Named approver (if applicable) | |
| Authoritative source/artifact | |
| Version/revision/API version | |
| Effective date and retrieval date | |
| Scope/environment | |
| Claims supported | |
| Claims not supported / limitations | |
| Conflicting evidence | |
| Sensitivity/redactions applied | |
| Follow-up owner and trigger | |
| Approval/reference ID (if required) | |

**Important distinctions**
- ACCEPT AS CURRENT means the owner asserts the artifact accurately represents the stated scope; it is not independent verification.
- VERIFIED is assigned only after independent review against the provenance and acceptance checks.
- UNAVAILABLE or UNKNOWN does not satisfy a decision gate.
- AMEND requires a revised artifact and version; do not silently edit the owner's evidence.
- DEFER must name the missing prerequisite and a review trigger.
- No response, silence, or elapsed time is not approval.

## 5. Cross-request consistency checks

When a future authorized acquisition returns multiple packets, review these cross-links before marking any claim VERIFIED:

1. ER-01 ↔ ER-02: workload identity and task assignment claims must align with the authenticated service topology.
2. ER-02 ↔ ER-03: service-authentication configuration must align with key custody and signing permissions.
3. ER-01 ↔ ER-04: identity/task provenance must align with authoritative state ownership and revision semantics.
4. ER-04 ↔ ER-10: freshness and degraded-mode claims must be supportable by authoritative-service objectives and revision behavior.
5. ER-05 ↔ ER-07: action schema and risk/approval classifications must describe the same action identifiers and versions.
6. ER-06 ↔ ER-07: cancellation/reversibility claims must distinguish provider cancellation from business compensation.
7. ER-08 ↔ ER-11: audit retention/access requirements must align with policy lifecycle and diagnostic access.
8. ER-09 ↔ ER-10: emergency-deny propagation expectations must be compatible with service availability/degraded-mode behavior.
9. ER-11 ↔ ER-12: documented policy lifecycle must later be traceable to approved implementation/tests; ER-12 remains gated.

A mismatch creates a DISPUTED or PARTIALLY_VERIFIED claim; it is not resolved by choosing one source without owner clarification.

## 6. Dispatch readiness checklist

A packet may be dispatched later only when all are true:
- [ ] Stage 0 closure is explicitly recorded.
- [ ] Separate owner approval identifies this exact ER ID and scope.
- [ ] Recipient role and accountable individual (if applicable) are confirmed by the owner.
- [ ] Approved evidence return location and access controls are defined.
- [ ] Privacy/security/legal review is complete where required.
- [ ] Requested artifacts are minimized and secret-free.
- [ ] ER-12 has a separate source/test inspection approval and is not bundled into a general evidence request.

No packet in this document currently satisfies dispatch authorization.

## 7. Current status and decision boundary

| Area | Status |
|---|---|
| ER-01–ER-11 request packets | DRAFTED / NOT DISPATCHED |
| ER-12 | DEFERRED / NOT AUTHORIZED |
| Owner responses | NONE |
| Evidence artifacts received | NONE |
| Independent evidence verification | NOT STARTED |
| OD-01–OD-14 | OPEN unless separately dispositioned by attributable owner |
| Technology selection | NONE |
| Implementation readiness | NOT ASSESSABLE |
| Stage 0 operational boundary | UNCHANGED |

No owner decision is accepted by creating or reviewing these request packets.

## 8. Next loop

Wave 1.2 ledger and verification worksheet are prepared in [Wave 1.2 — Evidence Response Ledger & Verification Worksheet](WAVE_1_2_EVIDENCE_RESPONSE_LEDGER_AND_VERIFICATION_WORKSHEET.md). It is intentionally empty: no owner response, evidence artifact, claim verification, or conflict is recorded. Next documentation-only loop: Wave 1.3 — Evidence Sufficiency & Decision Gate Matrix. No request dispatch, owner outreach, or live evidence collection is authorized.
