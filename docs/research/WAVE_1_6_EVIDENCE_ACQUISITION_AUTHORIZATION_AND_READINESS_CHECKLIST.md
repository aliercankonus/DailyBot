# Wave 1.6 — Evidence Acquisition Authorization & Readiness Checklist

**Status:** Pre-flight checklist prepared; acquisition NOT AUTHORIZED  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Wave 1 authoritative-fact evidence plan; Wave 1.1 owner request packets; Wave 1.2 evidence response ledger; Wave 1.3 evidence sufficiency and decision gate matrix; Wave 1.5 decision dependency and critical-path plan; Wave 0 ratification record; source OD/ER register  
**Scope:** ER-01–ER-11 pre-flight controls; ER-12 separately gated; P0-01–P0-04 and Stage 0 boundaries  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation only. This checklist does not dispatch requests, collect evidence, grant access, or authorize inspection of any system, repository, environment, or deployment.

---

## 1. Purpose and non-authorization statement

This checklist defines the approvals, scope controls, safe handling conditions, and stop rules that must be satisfied *before* any future evidence acquisition. It separates:

1. documentary artifacts that may be supplied through an approved, non-system-access channel;
2. evidence that requires separately approved access to a named source or system;
3. activities prohibited while Stage 0 remains active; and
4. ER-12 source/test inspection, which requires its own later approval even after Stage 0 closes.

**This document is not an approval form and cannot authorize itself.** Completing, reviewing, committing, or checking boxes in this document does not authorize outreach, collection, system access, source inspection, or execution. No current acquisition permission is inferred from earlier research or from the existence of draft request packets.

The Wave 1.1 dispatch prerequisites remain controlling: Stage 0 must be closed; a separate owner-approved scope must identify the exact ER item, recipient role, permitted source, and handling location; and required security/privacy/legal approvals must be obtained.

## 2. Authorization model

Authorization is request-specific and capability-specific. Approval for one ER item, source, environment, reader, or handling location does not authorize adjacent work.

### 2.1 Required approvals before any ER-01–ER-11 dispatch

| ID | Pre-flight requirement | Required accountable authority | Evidence of approval | Current state |
|---|---|---|---|---|
| AUTH-01 | Stage 0 formally closed under its own exit criteria | Stage 0 owner / authorized platform owner | Attributable closure decision and closure evidence | NOT SATISFIED — Stage 0 active |
| AUTH-02 | Exact ER IDs approved; no blanket approval for ER-01–ER-11 | Platform owner / scope approver | Written scope naming each approved ER ID and exclusions | NOT SATISFIED |
| AUTH-03 | Recipient roles and accountable source owners identified; no inferred individuals | Platform owner with relevant service/domain owners | Approved recipient-role list and owner confirmation | NOT SATISFIED |
| AUTH-04 | Permitted source and acquisition method named for each ER | Source owner and scope approver | Source-specific authorization: document, official provider reference, approved interview, or named system | NOT SATISFIED |
| AUTH-05 | Environment and temporal scope explicit | Platform owner and source owner | Environment/system, version, effective period, as-of date, and boundaries | NOT SATISFIED |
| AUTH-06 | Evidence return location approved for the artifact sensitivity | Security/privacy owner and repository/data custodian | Approved storage location, reader roles, retention/handling conditions | NOT SATISFIED |
| AUTH-07 | Security, privacy, and legal review completed where applicable | Relevant security/privacy/legal authority | Attributable review record and conditions | NOT SATISFIED |
| AUTH-08 | Independent reviewer assigned, separate from artifact author/owner | Platform/security review owner | Reviewer role and independence recorded | NOT SATISFIED |
| AUTH-09 | Request packet version and acceptance criteria frozen for the approved scope | Evidence program owner | Exact packet revision, ER-to-OD mapping and acceptance checklist | NOT SATISFIED |
| AUTH-10 | Stop/escalation contact and scope-change process defined | Platform owner / incident or governance owner as applicable | Named accountable role, escalation path, re-approval trigger | NOT SATISFIED |

No dispatch may occur unless every applicable prerequisite is explicitly satisfied and recorded. A missing approval is a BLOCKED state, not implied consent.

### 2.2 What an approval must not be interpreted to permit

An approval for a documentary ER request does not automatically permit:
- browsing a live system, cloud console, deployment, production account, VPS, R0 environment, or source repository;
- requesting or receiving secrets, private keys, tokens, credentials, personal/customer data, or unredacted production payloads;
- running commands, tests, scripts, probes, exports, scans, or benchmarks;
- changing configuration, permissions, policy, code, infrastructure, trading strategy, or runtime state;
- using the research repository as a storage location for confidential or regulated artifacts without explicit approval;
- dispatching other ER packets or expanding the request to adjacent services.

Any scope expansion requires a new explicit decision before the expanded activity begins.

## 3. Evidence channel classification

The categories below describe possible *future* channels. They are not currently open.

### 3.1 Category A — Documentary artifacts through an approved non-system-access channel

These are candidate artifact types that an accountable owner may provide after the applicable dispatch authorization. Receipt of a document is not independent verification.

| ER | Candidate documentary material | Minimum channel/handling boundary | Important limitation |
|---|---|---|---|
| ER-01 | Versioned architecture/sequence diagrams; identity and task API/schema contracts; approved lifecycle procedure | Owner-provided, approved document channel; redact identifiers where needed | A diagram alone does not prove deployed behavior or authoritative runtime state |
| ER-02 | Versioned trust-boundary diagram; service-authentication contracts; redacted configuration excerpts; deployment topology document | Owner-provided approved documents; no console browsing or secrets | Intended topology must be distinguished from actual deployed configuration |
| ER-03 | Approved key-management policy; role/permission matrix; rotation/revocation/recovery runbooks; KMS/HSM capability documentation | Policy and capability documents only; no key export or recovery exercise | Documented process is not proof of effective permissions or successful recovery |
| ER-04 | Ownership/RACI matrix; API/schema contracts; version/revision semantics; event contract documentation | Owner-provided, redacted contracts and ownership records | Must identify authoritative owner, read/write authority, revision model and revocation path |
| ER-05 | Synthetic, non-sensitive schemas, typed API contracts, example fixtures and proposed golden vectors | Synthetic examples only unless separate data approval exists | Synthetic fixtures do not establish completeness of a production domain catalog |
| ER-06 | Official provider API documentation with version/date; provider contract references; operation capability matrix | Public/official documents or owner-provided contracts through approved channel | Generic marketing claims do not prove operation-specific conditional/idempotency guarantees |
| ER-07 | Owner-reviewed action inventory; impact/reversibility matrix; approved approval policy | Business/domain owner-provided documents | No risk class or approval authority may be inferred from informal examples |
| ER-08 | Approved compliance/privacy requirements; retention schedule; legal-hold and access policy | Approved governance records only; storage sensitivity checked first | Do not infer jurisdiction, retention periods, or legal basis |
| ER-09 | Approved incident runbook; authority matrix; escalation and rollback procedure | Approved governance documents | No emergency-deny exercise or live propagation test |
| ER-10 | Existing approved SLO/SLI records; dependency map; incident summaries; documented degraded-mode policy | Existing records only; no new benchmark or measurement | Target SLO and observed performance must remain distinct |
| ER-11 | Policy lifecycle/process documents; role matrix; redacted review/activation records; rollback procedure | Approved process documents and redacted samples | No live policy access, activation, rollback, or privileged diagnostic access |

**ER-06 note:** The Wave 1 plan identifies public provider documentation review as a later approved research step. This checklist does not independently authorize web research, provider contact, or contract access. Any such research must be included in the future approved scope.

### 3.2 Category B — Evidence requiring separate source/system access approval

These activities are not permitted by a general documentary request. Each requires a separate explicit access decision identifying the exact source, environment, permitted actions, reader identity/role, time window, and data-handling conditions.

| ER | Potential access-dependent evidence | Additional approval required | Prohibited shortcut |
|---|---|---|---|
| ER-01 | Current identity/task service configuration or authoritative live API state | Separate service/source access approval by system owner and security | Do not infer live truth from a design diagram |
| ER-02 | Deployed Gateway/Issuer/Adapter configuration or live topology | Separate environment and read-only access approval; secrets excluded | No cloud console, shell, or deployment browsing by implication |
| ER-03 | Effective KMS/HSM permissions, key lifecycle state, recovery controls | Security/key owner approval and explicit non-export inspection method | Never export, copy, display, or transmit private key material |
| ER-04 | Live state-owner configuration, revision metadata, event/broker state | Each relevant service owner approves exact read scope | No broad database, broker, or service access |
| ER-05 | Existing domain schemas or production payload examples | Domain/data owner plus privacy/security approval; minimize or synthesize data | No raw customer data or unnecessary production payloads |
| ER-06 | Authenticated provider account configuration or provider-specific operational evidence | Provider/integration owner and account owner approval | No live requests, writes, retries, cancellations, or account changes |
| ER-07 | Internal business policy systems or restricted action inventory | Business owner and data/governance approval | No assumption that internal policy is available to the research team |
| ER-08 | Restricted compliance records or legal-hold systems | Legal/privacy/compliance owner and data custodian approval | No access to personal or regulated data without explicit basis |
| ER-09 | Restricted incident-response systems or emergency control configuration | Security incident authority and system owner approval | No emergency switch exercise, deny propagation, or rollback test |
| ER-10 | Internal telemetry, monitoring, SLO dashboards, incident systems | SRE/service owner approval with read-only scope | No live benchmark, load test, synthetic traffic, or configuration change |
| ER-11 | Policy repositories, activation systems, decision logs or privileged diagnostics | Security/platform owner approval and redaction controls | No policy mutation, activation, rollback, or secret-bearing diagnostics |

Access must be least-privilege and read-only where possible. If the requested proof requires a write, mutation, test execution, privileged action, or broader access than approved, stop and seek a separate authorization. Read-only access is not automatically safe: it can still expose secrets, personal data, security-sensitive topology, or regulated records.

### 3.3 Category C — Prohibited while Stage 0 is active

The following remain out of scope regardless of whether an ER packet is drafted or an artifact would be useful:

- owner outreach or dispatch of ER-01–ER-11;
- ER-12 source/test inventory or source-level PEP inspection;
- source-code, repository, CI, test, or deployment inspection for the authorization platform;
- VPS, R0, DailyBot runtime, production, exchange, or trading-system access;
- shell/SSH, cloud-console, database, broker, KMS/HSM, or provider-account access;
- commands, scripts, probes, exports, tests, benchmarks, penetration tests, or runtime experiments;
- installation, prototype, implementation, configuration changes, merges, PRs, deployments, restarts, or strategy activation;
- changes to trading code, capital/risk settings, real-money mode, or operational controls.

This list preserves the Stage 0 restrictions in the Wave 1 evidence plan and Wave 1.5 critical-path plan. A later Stage 0 closure does not automatically authorize any item above; each relevant activity still requires its own scope and access approval.

## 4. ER-12 — separate future authorization gate

ER-12 covers existing authorization tests and source-level PEP enforcement inventory. It is not part of the current ER-01–ER-11 documentary dispatch scope.

ER-12 may be considered only after all of the following:
1. Stage 0 is formally closed.
2. A separate written source/test inspection scope is approved.
3. The exact repository, branch/commit, paths, test catalog, environments and permitted inspection methods are named.
4. Engineering and security owners approve the source/test inventory.
5. Any secrets, credentials, customer data, or sensitive configuration are excluded or appropriately redacted.
6. Independent verification and evidence storage arrangements are approved.

Even after approval, ER-12 inspection must distinguish:
- test exists vs test was executed;
- test passed in a stated environment/commit vs test is generally reliable;
- code contains an enforcement point vs runtime actually enforces it;
- one protected boundary inspected vs all alternate paths covered.

**Current ER-12 state:** DEFERRED — NOT AUTHORIZED. No source/test inspection has occurred.

## 5. Per-request pre-flight checklist

Complete a separate copy for each ER request only after Stage 0 closure and within a separately approved scope. Empty boxes mean not approved/not complete.

### 5.1 Scope and authority
- [ ] Stage 0 closure decision is recorded and independently checked.
- [ ] Exact ER ID is explicitly approved; no blanket approval assumed.
- [ ] Source-owner role and authorized recipient are confirmed.
- [ ] Exact source/document/system and environment are identified.
- [ ] Permitted acquisition method and prohibited actions are explicit.
- [ ] Effective/as-of date and scope boundaries are recorded.
- [ ] Any dependency or cross-request check required by Wave 1.3 is identified.

### 5.2 Security, privacy and handling
- [ ] Security review is complete where applicable.
- [ ] Privacy/legal/compliance review is complete where applicable.
- [ ] Evidence classification and permitted storage location are approved.
- [ ] Named reader/reviewer roles and access restrictions are recorded.
- [ ] Redaction/minimization instructions are supplied to the source owner.
- [ ] Secrets, private keys, credentials, tokens, cookies and recovery codes are excluded.
- [ ] Personal/customer data is excluded unless separately justified and approved.
- [ ] Retention/deletion/legal-hold handling is defined by the relevant authority; no period is invented.

### 5.3 Verification readiness
- [ ] Exact ER packet revision and acceptance checks are fixed.
- [ ] Independent reviewer is assigned and is not the artifact author.
- [ ] Evidence provenance fields are ready: source, owner, version/revision, effective date, retrieval date, scope, integrity reference, limitations.
- [ ] Claim-level ledger and stable identifier rules from Wave 1.2 will be used.
- [ ] Required cross-request checks from Wave 1.2/Wave 1.3 are identified.
- [ ] Escalation route exists for missing, stale, disputed, or overshared evidence.
- [ ] Owner response will be recorded separately from independent verification.

### 5.4 Dispatch decision
- [ ] All applicable approvals above are attributable and in force.
- [ ] No Stage 0 restriction is implicated.
- [ ] Dispatch is limited to the approved ER packet and recipient.
- [ ] The approving owner explicitly authorizes dispatch.

**If any applicable item is unchecked, status = BLOCKED / NOT DISPATCHED.** The checklist must not be interpreted as implied approval.

## 6. Intake after a future authorized response

If and only if a future request is validly dispatched and an artifact is received, use the Wave 1.2 ledger without inventing records:

1. Assign an EVD-ID only to an artifact actually received.
2. Record artifact title/type, ER mapping, authoritative source/owner, version/revision, effective date, retrieval date, scope/environment, integrity reference, sensitivity/redactions, approved storage reference, and limitations.
3. Preserve the original artifact immutably; amendments are new versions.
4. Create CLM-IDs only for atomic, falsifiable claims actually evaluated.
5. Record supporting and contradicting facts separately.
6. Assign a REV-ID only when an independent review actually occurs.
7. Record conflicts with a CON-ID; do not silently reconcile them.
8. Keep owner acceptance and independent verification as separate fields/events.
9. Do not mark an OD ACCEPTED merely because an artifact was received or a claim was VERIFIED.

### 6.1 Decision-readiness states

Use the Wave 1.3 states exactly:

| State | Meaning for acquisition/closure |
|---|---|
| BLOCKED | Prerequisite, authority, scope, or required source absent |
| EVIDENCE_INCOMPLETE | Some admissible evidence exists, but material claims/acceptance checks remain unsupported |
| EVIDENCE_CONFLICT | Credible sources conflict on a material claim or authority/version/scope |
| READY_FOR_OWNER_DECISION | Decision-critical claims meet sufficiency; provenance, scope, limitations, dependencies and alternatives documented |
| OWNER_DECISION_RECORDED | Authorized owner records ACCEPT / REJECT / AMEND / DEFER with rationale, scope, authority and date |
| DEFERRED | Authorized owner explicitly defers with excluded scope, accountable owner, rationale and review trigger |

Evidence reviewers cannot assign an owner disposition. No ACCEPTED state may be inferred from a readiness review.

## 7. P0 principle ratification remains separate

P0-01 through P0-04 remain OPEN / NOT APPROVED. This acquisition checklist neither ratifies nor modifies them.

| Principle | Required decision authority | Relevant evidence/decision context | Current state |
|---|---|---|---|
| P0-01 — Identity is not authorization | Platform Owner; security review required | OD-01, OD-02, OD-13; identity/task provenance | OPEN / NOT APPROVED |
| P0-02 — Four-state authorization result; only ALLOW is executable | Platform Owner; security review required | OD-03, OD-04, OD-14; outcome and error semantics | OPEN / NOT APPROVED |
| P0-03 — Enforcement at protected execution boundary (PEP/Adapter) | Platform Owner; security review required | OD-05–OD-11; action binding, risk, freshness, approval and provider lifecycle | OPEN / NOT APPROVED |
| P0-04 — Delegation is monotonic; effective scope cannot widen | Platform Owner; security review required | OD-02, OD-05, OD-07, OD-10; delegation and scope constraints | OPEN / NOT APPROVED |

Security review is required for all four principles. This packet does not choose technology, risk classes, approval authority, emergency-deny authority, freshness limits, SLOs, or audit retention.

## 8. Relationship to implementation gates

Passing an acquisition pre-flight does not pass implementation readiness.

| Gate | Required state from existing readiness analysis | Current assessment |
|---|---|---|
| Gate A — Semantics | Approved vocabulary, outcomes, action/risk catalog, schema and parsing rules | BLOCKED |
| Gate B — Trust and protocol | Provenance, Issuer authentication, audience/sender binding, constrained issuance, replay/revocation | BLOCKED |
| Gate C — Freshness and execution | State owners, freshness/outage semantics, provider capabilities, TOCTOU/recovery | BLOCKED |
| Gate D — Verification design | Full traceability, conformance/adversarial tests, independent review | PARTIALLY DESIGNED — no tests executed |
| Gate E — Operational authorization | Stage 0 closure and separate owner approvals | BLOCKED |

**Current implementation readiness:** NOT ASSESSABLE; 0/5 gates demonstrated passed. This checklist does not change that status.

## 9. Stop, quarantine and re-approval rules

Stop the affected request immediately if:
- Stage 0 is not formally closed;
- approval, recipient, source, environment, scope, or handling location is missing;
- a source owner proposes a broader artifact or access path than approved;
- a document contains secrets, private keys, credentials, tokens, personal/customer data, or unapproved sensitive information;
- evidence provenance, authority, version, or effective date cannot be established;
- credible artifacts conflict or a source owner disputes authority;
- an activity would require live access, source inspection, execution, mutation, or testing outside the approved scope;
- an ER-12 source/test activity is proposed without its separate approval.

For overshared sensitive material, do not reproduce the value in notes or chat. Restrict/quarantine it through the approved repository process, notify the responsible security/data owner, and record only the fact and handling action without copying the secret.

A scope, source, environment, reader, storage, or method change requires re-approval before continuing. Do not use a prior approval as a standing permission.

## 10. Current pre-flight assessment

| Control | Current result |
|---|---|
| Stage 0 closure | NOT SATISFIED |
| ER-01–ER-11 dispatch authorization | NOT GRANTED |
| Owner outreach | NOT AUTHORIZED |
| Safe documentary collection | NOT AUTHORIZED; only planning/templates exist |
| System/deployment access | NOT AUTHORIZED |
| ER-12 source/test inspection | DEFERRED / NOT AUTHORIZED |
| Evidence artifacts received | 0 |
| Claims independently verified | 0 |
| Owner decisions approved | 0 |
| P0 principles ratified | 0 of 4 |
| Gate A–E demonstrated passed | 0 of 5 |
| Implementation readiness | NOT ASSESSABLE |

**Wave 1.6 status:** PRE-FLIGHT CHECKLIST PREPARED — NOT AN AUTHORIZATION.  
**Acquisition status:** NOT STARTED / NOT AUTHORIZED.  
**Stage 0:** ACTIVE; all operational restrictions unchanged.

## 11. Exit criteria

Wave 1.6 planning is complete when:
- dispatch prerequisites are explicit and consistent with Wave 1.1;
- documentary channels are distinguished from access-dependent evidence;
- Stage 0 prohibitions are explicit and remain controlling;
- ER-12 has a separate future authorization gate;
- intake follows Wave 1.2 identifiers, provenance, immutable artifacts, atomic claims and independent review;
- Wave 1.3 decision-readiness states and P0/Gate A–E statuses remain unchanged;
- the Master Design index and next-loop sequence are updated.

## 12. Next loop

Wave 1.7 is prepared in [Wave 1.7 — Evidence Handling, Provenance & Chain-of-Custody Control Specification](WAVE_1_7_EVIDENCE_HANDLING_PROVENANCE_AND_CHAIN_OF_CUSTODY_SPECIFICATION.md). It consolidates approved-intake preconditions, EVD/CLM/REV/CON lineage, immutable-original and derivative handling, integrity-reference limitations, sensitivity/redaction, custody-event accountability, conflict preservation, quarantine and disposal authority. Storage technology, retention periods, access systems and logging implementation remain unresolved owner decisions. No artifact intake or collection is authorized. Next documentation-only loop: **Wave 1.8 — Evidence-to-Claim Traceability & Verification Coverage Matrix**.
