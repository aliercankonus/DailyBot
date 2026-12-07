# Wave 1.7 — Evidence Handling, Provenance & Chain-of-Custody Control Specification

**Status:** Control specification proposal; NOT APPROVED for operational use  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Wave 1 authoritative-fact evidence acquisition plan; Wave 1.2 evidence response ledger and verification worksheet; Wave 1.3 evidence sufficiency and decision gate matrix; Wave 1.6 evidence acquisition authorization and readiness checklist  
**Scope:** Future handling of ER-01–ER-11 artifacts only after request-specific authorization; ER-12 remains separately gated  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation only. No artifact intake, storage-system access, repository mutation beyond this documentation, owner outreach, source/system inspection, or operational logging is authorized.

---

## 1. Purpose and status

This specification consolidates the existing Wave 1 provenance contract, sensitivity rules, Wave 1.2 artifact/claim/review/conflict ledgers, and Wave 1.6 authorization gates into one proposed control model for future evidence handling.

It defines the minimum control outcomes for:
- approved intake and custody transfer;
- artifact identity, provenance, integrity and version lineage;
- immutable preservation of originals and append-only correction history;
- sensitivity classification, minimization, redaction and storage approval;
- access and custody-event accountability;
- independent review, claim linkage and conflict preservation;
- quarantine, incident escalation, retention and disposal authority.

**This is a control specification, not an operational procedure authorization.** It does not approve any storage technology, repository, access-control system, cryptographic mechanism, retention period, logging implementation, or custodian. Those choices require owner evidence, risk review and explicit approval. It does not authorize collection or intake.

## 2. Normative handling principles

The following principles are proposed controls, not ratified platform policy:

1. **Authorization precedes custody.** No artifact may be solicited, accepted into the evidence corpus, or inspected unless the exact ER scope, source, recipient, handling location and permitted method have been approved under Wave 1.6.
2. **Artifact existence is not claim truth.** Receipt proves only that a particular artifact was received; it does not prove that the artifact is authoritative, current, complete, deployed, or accurate.
3. **Provenance is claim-scoped.** Authority, version, date, environment and scope must be evaluated against each claim, not inferred for an entire document.
4. **Originals are preserved.** An original artifact must not be silently edited, overwritten, normalized, or replaced. Corrections and redactions are separately identified derivatives linked to the original under approved handling rules.
5. **History is append-only.** Custody events, review results, conflict records and corrections add history; they do not erase prior events or dispositions.
6. **Least data, least access.** Collect only the minimum evidence required for approved claims and expose it only to approved reader/reviewer roles.
7. **No secrets in the evidence corpus.** Private keys, signing seeds, passwords, bearer tokens, session cookies, recovery codes and other raw secrets are excluded.
8. **Conflicts remain visible.** Conflicting sources and prior reviews are retained as separate records; no convenient-source selection or silent overwrite is permitted.
9. **Independent review is distinct.** Artifact authorship, source-owner assertion, evidence intake and independent verification are separate roles/events.
10. **Disposal is governed.** No artifact is deleted or retention period inferred without an authorized retention/disposal decision that accounts for legal hold and audit obligations.

## 3. Evidence object model and identifiers

Use the existing Wave 1.2 identifiers. Do not invent records or assign identifiers before the corresponding event actually occurs.

| Object | Identifier | Meaning | Creation condition |
|---|---|---|---|
| Request | ER-01–ER-12 | Source evidence request | Exists in the approved source register; ER-12 remains gated |
| Artifact | EVD-0001… | One received artifact or controlled derivative | Only after an artifact is actually received under approved scope |
| Claim | CLM-0001… | One atomic, falsifiable proposition | Only when a claim is actually evaluated |
| Review | REV-0001… | Independent claim/evidence review | Only when review is performed |
| Conflict | CON-0001… | Material conflict between claims/sources | Only when a conflict is identified |
| Custody event | Proposed event record; ID format not selected | Intake, transfer, access, derivative, quarantine or disposal event | Only if a future owner-approved custody process is adopted |

The custody-event identifier format and system of record are intentionally undecided. No new identifier namespace is added to the Wave 1.2 ledger by this proposal.

### 3.1 Artifact vs derivative

- **Original artifact:** exact bytes/content received, preserved without content mutation after intake.
- **Controlled derivative:** redacted, extracted, rendered, normalized for review, or otherwise transformed copy. It must reference the original EVD-ID, describe the transformation, identify the responsible role and date, and carry its own integrity reference where available.
- **Evidence note:** reviewer-authored interpretation or summary. It is not the original artifact and cannot replace it.
- **Claim record:** atomic proposition linked to one or more EVD-IDs and exact scope/time.

A derivative must never be represented as the unmodified original. If redaction must occur before transfer because the source artifact contains secrets or personal data, the source owner should provide an appropriately minimized/redacted artifact through an approved channel; the unredacted source must not be copied into the research corpus.

## 4. Intake boundary and custody transfer

### 4.1 Preconditions

Before intake, all applicable Wave 1.6 controls must be satisfied:
- Stage 0 closure is formally recorded;
- exact ER ID, recipient role, source, environment, time scope and acquisition method are approved;
- security/privacy/legal review is complete where applicable;
- storage location and permitted reader/reviewer roles are approved for the artifact sensitivity;
- independent reviewer and escalation path are assigned;
- ER-12 has its separate source/test authorization if relevant.

A completed checklist or an empty intake form is not evidence that these approvals exist.

### 4.2 Intake sequence

For a future, separately authorized artifact, the proposed sequence is:

1. **Pre-authorize:** validate the exact request scope and approval records before the source sends the artifact.
2. **Receive through approved channel:** record who supplied it, their source-owner role, when and by what approved method it was received.
3. **Screen before corpus admission:** check for secrets, credentials, personal/customer data, unrelated payloads, and scope mismatch. Do not reproduce sensitive values in notes or chat.
4. **Quarantine if uncertain:** if sensitivity, integrity, authority, scope or handling location is uncertain, do not admit or distribute the artifact; follow the approved quarantine/escalation process.
5. **Assign EVD-ID:** only after the artifact passes intake and is accepted into an approved evidence location.
6. **Capture provenance metadata:** populate the Wave 1 fields and the Wave 1.2 artifact register.
7. **Capture integrity reference:** calculate or obtain an approved checksum/immutable revision reference where available; record method and verification status.
8. **Preserve original:** store the received original as a non-overwritable evidence object under the approved custody policy.
9. **Link claims:** create CLM-IDs only for atomic claims actually assessed; do not infer claims from request wording.
10. **Review independently:** create a REV-ID when a reviewer other than the artifact author/owner performs the defined checks.
11. **Record limitations:** state exactly what the artifact and review do not establish, including deployment drift and runtime behavior.
12. **Update decision impact:** link affected OD items without changing their owner disposition.

### 4.3 Rejection and quarantine before admission

If an artifact fails intake:
- do not assign an EVD-ID as though it were accepted evidence;
- record a minimal intake exception without copying the sensitive content;
- restrict access to the material through the approved channel/process;
- notify the responsible security/data owner;
- obtain an explicit disposition from the authorized custodian;
- record whether the source must resubmit a redacted/minimized version.

The precise quarantine location, access-control mechanism, incident workflow and evidence-retention treatment are owner decisions and are not selected here.

## 5. Provenance metadata contract

Every accepted artifact must carry the Wave 1 provenance fields. Missing values are recorded as UNKNOWN, never guessed.

| Field | Required content | Validation question |
|---|---|---|
| EVD-ID | Stable artifact identifier | Was it assigned only after actual authorized receipt? |
| ER mapping | One or more exact ER IDs | Is each mapping supported by the source register? |
| Claim mapping | CLM-ID(s), when claims are evaluated | Does each claim refer to the exact artifact and scope? |
| Source authority | Owner role and authoritative system/document/repository | Is this source authoritative for the fact asserted? |
| Artifact identity | Title/path/API/schema/policy identifier | Can the exact artifact be distinguished from similar records? |
| Version/revision | Document revision, commit, API version, policy ID or equivalent | Is the version explicit and retrievable? |
| Temporal metadata | Created/updated, effective, retrieval and known expiry/review dates | Does the evidence apply to the decision time window? |
| Scope | Environment, domain, service, operation, tenant class and deployment/version scope as applicable | Is the scope sufficient and bounded? |
| Acquisition method | Approved owner-provided export, document retrieval, official provider reference, or approved interview corroborated by artifacts | Was the method within the authorization? |
| Integrity | Checksum or immutable revision identifier; method and verification status | Can later alteration be detected within the stated trust assumptions? |
| Sensitivity | Classification, minimization, redactions and handling restrictions | Is the storage location approved for this sensitivity? |
| Custody | Supplier, receiver, transfer/access events and timestamps under approved policy | Is custody attributable without exposing sensitive data? |
| Reviewer | Reviewer role, date, validation steps, limitations and result | Is the reviewer independent of artifact authorship? |
| Limitations | Known exclusions, missing fields, stale status and non-proven claims | Are the boundaries of inference explicit? |

A screenshot, chat message or verbal statement may provide context but must not be sole proof where an authoritative, versioned artifact should exist. An owner assertion is not independent verification.

## 6. Integrity, immutability and version lineage

### 6.1 Integrity references

A checksum such as SHA-256 may be used as an integrity reference if later approved, but a checksum alone does not establish:
- who created or supplied the artifact;
- whether the source was authoritative;
- whether the artifact was truthful or complete;
- whether it represented the deployed system;
- whether the checksum itself was obtained from a trusted process;
- whether the storage location prevents replacement or unauthorized access.

The algorithm, signing approach, timestamping authority, key custody and storage mechanism are not selected in this specification.

For every integrity reference, record:
- the algorithm/identifier used (or source-native immutable revision);
- the exact object/byte representation hashed or referenced;
- the time and method of calculation/receipt;
- the role/process that produced it;
- whether it was independently recomputed/checked;
- any transformation between the source artifact and the checked representation.

Do not compare hashes of differently rendered, normalized, compressed or redacted representations as if they were the same artifact.

### 6.2 Immutability and correction history

The intended control outcome is that accepted originals cannot be silently overwritten or deleted by ordinary evidence contributors or reviewers. A new revision, corrected artifact or redacted derivative receives a distinct artifact identity and links to the prior object.

The approved mechanism may be immutable/versioned storage, controlled repository revisions, or another owner-selected method. No mechanism is chosen here.

A correction event must preserve:
- prior EVD-ID and integrity reference;
- new EVD-ID and integrity reference;
- reason for correction;
- source owner and approving role;
- effective date and retrieval date;
- claims and reviews affected;
- whether previous conclusions must be revisited.

Prior reviews remain in history. If a new artifact changes a material claim, the affected claim is re-evaluated and a new review event is recorded; do not rewrite the prior review as though the new evidence had always been available.

## 7. Sensitivity classification, minimization and redaction

The Wave 1 plan explicitly prohibits secret material in the evidence repository and requires named reader roles and approved storage. This specification does not invent a classification taxonomy or legal basis.

Before transfer, the source owner and relevant security/privacy authority must determine:
- whether the artifact contains confidential, security-sensitive, personal, customer, regulated or legally restricted data;
- which exact fields are necessary for the approved claim;
- whether synthetic, aggregated, redacted or capability-level evidence can satisfy the request;
- who may access the original and any derivative;
- whether the intended evidence location is approved for the classification;
- whether retention, legal hold or deletion restrictions apply.

### 7.1 Redaction requirements

- Remove secrets and unrelated sensitive values before transfer wherever possible.
- Preserve the semantics needed for the approved claim; do not redact fields in a way that makes the artifact misleading.
- Record that redaction occurred, who/which accountable role authorized it, when, why, and which categories/fields were removed without reproducing the values.
- Label the derivative clearly and link it to the original only where the original is lawfully and safely retained by its source custodian.
- Do not store an unredacted original in the research corpus merely to preserve chain of custody.
- If redaction cannot safely preserve the required semantics, reject the artifact for this purpose and request a safer alternative or a separate legal/security decision.

For ER-03, key custody/recovery must be evaluated without exporting key material or exercising recovery. For ER-05, prefer synthetic examples. For ER-08, the approved governance owner determines retention and legal-hold requirements.

## 8. Custody and access-event accountability

If a future owner-approved custody process is established, it should record security-relevant events sufficient to reconstruct who handled which artifact, under what authority, and what changed.

Candidate event classes:
- intake offered, accepted, rejected or quarantined;
- custody transfer between approved roles/locations;
- access granted, denied, reviewed or revoked;
- artifact viewed/exported where the selected system can reliably record it;
- derivative created, redacted or transformed;
- integrity reference generated or independently checked;
- review opened, completed or superseded;
- conflict opened, updated or resolved;
- legal hold applied/released;
- disposal requested, approved and executed.

For each event, the proposed minimum metadata is:
- event identity and event type;
- EVD-ID(s) and derivative relationship;
- actor identity/role and applicable authorization reference;
- timestamp and time basis;
- source/destination custody boundary where relevant;
- action and outcome;
- reason/approval reference where required;
- integrity/provenance reference for the event record where available.

Access logs must not reproduce secrets, raw credentials, unnecessary personal data, or sensitive payload content. Event-log access itself must be restricted and reviewable.

**Not selected:** logging platform, event schema, time synchronization service, immutable log technology, retention period, alerting rules, access-review cadence or operational SLO. These require owner and security decisions.

## 9. Claim, review and conflict lineage

The Wave 1.2 ledger remains the system-of-record template for claim and review status. This specification does not replace its identifiers or statuses.

### 9.1 Claim lineage

Each CLM record must:
- state one atomic, falsifiable proposition;
- identify component/system, environment, operation and time scope where relevant;
- classify the claim FACT / INFERENCE / HYPOTHESIS / UNKNOWN;
- link exact EVD-ID(s), ER-ID(s) and affected OD item(s);
- record supporting and contradicting facts separately;
- state assumptions and exclusions;
- carry one of the defined evidence statuses: VERIFIED, PARTIALLY_VERIFIED, DISPUTED, UNVERIFIED or STALE.

Do not promote design intent, interview statements, old diagrams or test fixtures into current-state FACT claims.

### 9.2 Independent review lineage

A REV record must identify:
- exact CLM-ID;
- reviewer role and independence from artifact authorship;
- review date and scope;
- EVD-ID/revisions inspected;
- provenance and temporal checks;
- exact acceptance criteria applied;
- cross-source checks;
- contradictions and limitations;
- result, rationale and follow-up.

A successful document review does not prove deployment conformance or runtime behavior. Test existence does not prove a passing run. Source presence does not prove effective enforcement.

### 9.3 Conflict preservation

When credible sources conflict:
- preserve each artifact and its provenance separately;
- create a CON-ID only when an actual conflict is identified;
- classify the conflict as semantic, temporal, scope-related, version-related or authority-related;
- do not select the newest artifact automatically unless authority and effective date are established;
- keep affected claims DISPUTED or PARTIALLY_VERIFIED until resolved;
- seek clarification only through a separately authorized owner process;
- record resolution as a new event and retain prior reviews/history.

A resolved conflict does not automatically make every dependent OD ready; Wave 1.3 sufficiency and owner-disposition gates still apply.

## 10. Quarantine, incident handling and disposal

### 10.1 Quarantine triggers

Quarantine or restrict an artifact when:
- it contains secrets, credentials, private keys, personal/customer data or unapproved sensitive material;
- source authority, provenance, integrity, version or scope cannot be established;
- the artifact arrived through an unapproved channel or outside the approved ER scope;
- custody or integrity appears compromised;
- a material conflict or suspected tampering requires preservation;
- the approved storage location or reader permissions are uncertain.

Do not copy the sensitive value into the incident record. Record only the fact of oversharing/exception, affected artifact reference if safe, containment action and responsible authority.

### 10.2 Quarantine authority and actions

The quarantine location, authorized custodians, access restrictions, notification process, investigation authority and release criteria must be approved by the relevant security/data owner before any operational intake begins.

No researcher, artifact author or reviewer may unilaterally release quarantined material into the evidence corpus.

### 10.3 Retention and disposal

No retention period is set here. The approved governance owner must define:
- retention schedule by artifact classification and purpose;
- legal-hold precedence and release authority;
- deletion eligibility and approval roles;
- treatment of originals, derivatives, claim/review records and custody logs;
- disposal verification and audit evidence;
- handling of backups, replicas and exported copies.

Until those decisions exist, do not infer that an artifact may be deleted, or that indefinite retention is approved. Any future intake process must be blocked for artifact classes whose storage, retention or legal-hold requirements are unresolved.

## 11. Roles and separation of duties

Role labels below are proposed responsibilities derived from the existing Wave 1 plans; they do not identify individuals or appoint anyone.

| Role | Proposed responsibility | Separation constraint |
|---|---|---|
| Scope approver / Platform Owner | Approves exact ER scope and permitted acquisition | Cannot be inferred from document authorship |
| Source owner | Supplies authoritative artifact and explains its scope/version | Does not independently verify their own artifact |
| Evidence custodian | Receives, records and protects artifact under approved handling policy | Must not broaden access or scope |
| Security/privacy/legal authority | Determines handling conditions for sensitive/restricted material | Approval is specific to the stated scope |
| Independent reviewer | Verifies provenance, claim support, cross-source consistency and limitations | Not the artifact author/owner |
| Decision owner | Records OD ACCEPT / REJECT / AMEND / DEFER | Evidence reviewer cannot substitute for owner disposition |
| Quarantine/disposal authority | Approves restricted handling, release and disposal | Must be explicitly designated by governance |

A single person may hold multiple roles only if the applicable owner-approved separation-of-duties requirements permit it; this document does not decide that question.

## 12. Open design decisions — intentionally unresolved

The following are not selected and must not be silently filled in:

| Topic | Open question / required authority |
|---|---|
| Evidence repository | Which location is approved for each sensitivity class? Security/data custodian and platform owner |
| Immutability mechanism | What technical/process control prevents silent overwrite or deletion? Platform/security owner |
| Integrity algorithm/signatures | Which checksum/signature/timestamp approach is accepted, and under what trust assumptions? Security owner |
| Custody event schema/system | Which authoritative record captures transfer/access/derivative/review/disposal events? Platform/security owner |
| Access model | Which roles may read originals, derivatives, logs and restricted evidence? Data custodian/security/privacy |
| Classification taxonomy | Which existing organizational classification applies? Security/privacy/legal |
| Retention and legal hold | What periods, exceptions and hold precedence apply? Governance/legal/privacy |
| Quarantine and incident process | Who can quarantine, investigate, release and notify? Security/data owner |
| Disposal verification | Who authorizes deletion and what evidence proves completion? Governance/data custodian |
| Independent review standard | What reviewer independence and second-review thresholds apply to material P0 claims? Platform/security governance |

No storage product, database, object store, version-control mechanism, KMS, SIEM, audit platform, or retention duration is recommended in this wave.

## 13. Relationship to authorization and implementation gates

This specification does not change:
- ER-01–ER-11 dispatch status: NOT DISPATCHED / NOT AUTHORIZED;
- ER-12: DEFERRED / NOT AUTHORIZED;
- evidence artifacts received: 0;
- independently verified claims: 0;
- owner decisions approved: 0;
- P0-01–P0-04: OPEN / NOT APPROVED;
- Gate A–E: 0/5 demonstrated passed;
- implementation readiness: NOT ASSESSABLE;
- Stage 0: ACTIVE.

Evidence handling readiness is not evidence acquisition authorization. Evidence integrity is not evidence authority. Evidence sufficiency is not owner disposition. Owner disposition is not implementation readiness.

## 14. Stop conditions

Stop intake, access, review or distribution if:
- the exact ER scope or authorization is absent, expired or changed;
- Stage 0 remains active;
- the artifact contains prohibited secrets or unapproved sensitive data;
- source authority, version, effective date, scope or integrity cannot be established;
- an artifact is altered, overwritten, replaced or transferred outside the approved custody process;
- access exceeds approved reader roles;
- an event record would expose sensitive content;
- conflict, tampering, legal hold or incident status is unresolved;
- retention, quarantine or disposal authority is missing for the artifact class;
- ER-12 work is proposed without its separate authorization.

Record the stop without reproducing sensitive values. Re-entry requires resolution by the accountable authority and renewed approval if scope or method changes.

## 15. Exit criteria

Wave 1.7 specification is complete when:
- Wave 1 provenance fields are consolidated without omission;
- Wave 1.2 EVD/CLM/REV/CON identifiers and separate status dimensions are preserved;
- original/derivative and version-lineage rules are explicit;
- integrity references are correctly bounded and not misrepresented as authenticity proof;
- sensitivity, redaction, access, quarantine and disposal controls are defined as outcomes;
- unresolved technology, retention and authority choices are explicitly recorded as open;
- no operational intake or collection is implied;
- Master Design and prior-wave links are updated.

## 16. Next loop

Next documentation-only loop: **Wave 1.8 — Evidence-to-Claim Traceability & Verification Coverage Matrix**. Consolidate the existing ER-to-OD mappings, artifact/claim/review lineage, Wave 1.3 sufficiency criteria, and cross-request corroboration checks into a traceability matrix showing which evidence would be required to support each material claim and owner decision, including explicit uncovered claims and non-proven runtime assertions. It must remain an empty planning/coverage model until evidence is separately authorized and received; it must not create EVD/CLM/REV/CON records, dispatch requests, or authorize implementation.
