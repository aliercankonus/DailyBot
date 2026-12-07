# Wave 1.4 — Owner Decision Brief Packets & Residual-Risk Register

**Status:** Decision brief templates prepared; no evidence or owner dispositions recorded  
**Date:** 2026-12-07  
**Branch:** `claude/handoff-continuation-4dg4ec`  
**Inputs:** Authorization Owner Decision Closure & Evidence Acquisition Plan; Wave 1 authoritative-fact evidence plan; Wave 1.1 request packets; Wave 1.2 evidence response ledger; Wave 1.3 evidence sufficiency and decision gate matrix; Wave 0 ratification record  
**Scope:** OD-01–OD-14 and P0-01–P0-04  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Stage 0 boundary:** Documentation only. No owner outreach, evidence acquisition, source/deployment inspection, VPS, R0, DailyBot runtime, production access, installation, prototype, benchmark, penetration test, or trading-code changes.

---

## 1. Purpose and decision authority

This record converts the OD-01–OD-14 decision register into bounded owner-facing brief templates and maintains a residual-risk register. It is designed to make future decisions reviewable without turning research recommendations into approvals.

**No brief below is currently decision-ready on actual evidence.** The Wave 1.2 ledger contains zero owner responses, zero evidence artifacts, zero independently verified claims, and zero recorded conflicts. The options and research-supported directions below are copied or condensed from the source decision packets; they are not new recommendations or owner decisions.

Decision classes retain their source meanings:
- **D — Design ratification:** owner ratifies, rejects, or amends a research-supported principle.
- **E — Evidence-dependent:** source-of-truth evidence is supplied and independently reviewed.
- **B — Business/governance:** accountable owner chooses risk appetite, policy, authority, compliance, or SLO.
- **T — Technical selection:** comparative choice only after semantic, evidence, and business prerequisites.

A decision may span multiple classes. Technical selection must not precede its prerequisites.

## 2. How to use each brief

Each brief has six separate fields:

1. **Decision question and class:** exact decision to be made.
2. **Options:** alternatives from the source decision register; no option is preselected.
3. **Research position:** the source plan's current research-supported direction, explicitly treated as a hypothesis/proposal where stated.
4. **Evidence required:** direct ER mappings and material acceptance criteria from Wave 1.3.
5. **Unknowns and residual risk:** gaps that remain until evidence or policy decisions exist.
6. **Owner disposition:** intentionally blank until the authorized decision owner records ACCEPT / REJECT / AMEND / DEFER, rationale, scope, authority, and date.

A brief may move to **READY_FOR_OWNER_DECISION** only under the Wave 1.3 sufficiency rules. A completed brief is not an approval. A DEFER decision must identify excluded scope, accountable owner, rationale, and review trigger.

## 3. Decision brief packets

### OD-01 — Authoritative source of originating workload identity and task provenance

- **Class / priority:** E + D / P0
- **Decision owner:** Platform owner
- **Evidence owner:** Platform identity/orchestration owner
- **Decision question:** What system is authoritative for originating workload identity and the assignment linking that workload to a task?
- **Options in source register:**
  - A. Orchestrator-issued workload/task attestation, independently validated by Issuer.
  - B. Gateway-authenticated workload identity plus authoritative task lookup, with Gateway explicitly treated as an attester whose compromise limits are accepted.
  - C. Workload-held task credential bound to workload proof-of-possession, with Issuer validating assignment and token provenance.
  - D. Hybrid: orchestrator/identity registry establishes workload; task authority establishes assignment; Gateway transports but does not authoritatively invent either fact.
- **Research position:** D is described by the source as the strongest separation-of-responsibilities design hypothesis, not an accepted decision.
- **Evidence required:** ER-01 and ER-04; authoritative identity and task sources; assignment binding; lifecycle, reassignment, cancellation, replay; component compromise assumptions.
- **Acceptance checks:** one authoritative source per provenance field; Issuer validates assignment without free-form Gateway claims; lifecycle and replay are addressed; residual authority after component compromise is explicit.
- **Unknowns / residual risk:** Current identity/task authorities, assignment binding, revocation path, and deployment trust boundaries have not been inspected. Gateway assertion alone may be insufficient if Gateway compromise is in scope.
- **Dependencies:** OD-02, OD-13, OD-07.
- **Readiness:** BLOCKED — no evidence supplied.
- **Owner disposition:** PENDING — no decision recorded.
- **Owner rationale / scope / date:** _Pending authorized owner input._

### OD-02 — Identity/delegation protocol composition

- **Class / priority:** E + T / P0
- **Decision owner:** Platform owner with security review
- **Evidence owner:** Platform identity/security engineering
- **Decision question:** Which mechanism authenticates the immediate caller, proves delegated context, binds sender/audience, and transports task authority?
- **Options in source register:**
  - A. Minimal internal delegation contract over authenticated service-to-service transport.
  - B. RFC 8693 token exchange plus explicit sender/audience constraints and platform task validation.
  - C. Workload identity credential plus proof-of-possession and separate authorization context.
  - D. Hybrid composition selected by trust boundary and deployment capability.
- **Research position:** Keep semantics independent of protocol. RFC 8693 is a candidate exchange mechanism, not the source of task or approval truth.
- **Evidence required:** ER-01 and ER-02, plus OD-13 key evidence and OD-05 operation-binding prerequisite; actual service authentication, topology, key custody, runtime/library interoperability, Adapter audience and sender-binding capabilities.
- **Acceptance checks:** authenticate immediate caller independently of body claims; explicit issuer/audience/subject/actor/scope/sender-binding per hop; constrain signing; document replay, rotation, revocation, compromise.
- **Unknowns / residual risk:** Actual workload identity mechanism, transport topology, key custody, sender-binding support, and protocol compatibility are unknown.
- **Dependencies:** OD-01, OD-13; OD-05 for operation binding.
- **Readiness:** BLOCKED — current topology and key evidence absent.
- **Owner disposition:** PENDING — no protocol selected.
- **Owner rationale / scope / date:** _Pending authorized owner input._

### OD-03 — AuthZEN interoperability API vs internal PDP contract

- **Class / priority:** D + T / P1 for bounded internal evaluation; P0 if external interoperability is a launch requirement
- **Decision owner:** Platform owner
- **Evidence owner:** Platform architecture/product integration
- **Decision question:** Is cross-product/third-party PDP interoperability required now, or is an internal platform contract sufficient?
- **Options in source register:**
  - A. Internal versioned request/response contract; adapters can be added later.
  - B. AuthZEN as external PDP/PEP interoperability boundary, with platform context and error wrapper.
  - C. Internal contract first, with AuthZEN adapter only when a concrete integration requires it.
- **Research position:** C is the conservative default hypothesis in the source plan; not an approved selection.
- **Evidence required:** ER-11; current/future PDP consumers, integrations, external conformance obligations, cross-administrative-domain requirements, policy lifecycle and diagnostic requirements.
- **Acceptance checks:** preserve platform four-state outcomes and diagnostics; preserve independent identity/task provenance validation; keep protocol semantics out of domain action definitions.
- **Unknowns / residual risk:** No consumer/interoperability inventory or external mandate has been supplied.
- **Dependencies:** Stable semantic contract; OD-04.
- **Readiness:** BLOCKED — consumer inventory absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending authorized owner input._

### OD-04 — PDP selection

- **Class / priority:** T / P1 for synthetic contract exercise; P0 before real policy implementation
- **Decision owner:** Platform owner after security/engineering recommendation
- **Evidence owner:** Security architecture and platform engineering
- **Decision question:** Which policy engine, if any, meets stable contract, language/runtime, authoring, diagnostics, and operational requirements?
- **Options in source register:**
  - A. Cedar.
  - B. OPA.
  - C. Another existing engine found through requirements-led evaluation.
  - D. Defer engine selection and use a fake PDP only in a future isolated contract-conformance exercise.
- **Research position:** D until semantic and integration requirements stabilize; neither Cedar nor OPA is selected.
- **Evidence required:** ER-11 direct mapping; OD-03, OD-05, OD-06, OD-11 prerequisites; representative policies/action schemas, lifecycle workflow, runtime constraints, candidate-specific conformance evidence in an approved test environment.
- **Acceptance checks:** map explicitly to ALLOW/DENY/INDETERMINATE/ERROR; malformed/undefined/missing/diagnostic-error cases non-permissive; versioning, rollback, testing, independent review; approved conformance suite passes.
- **Unknowns / residual risk:** No engine, policy language, operational model, or candidate conformance evidence exists. No candidate testing is authorized in this wave.
- **Dependencies:** OD-03, OD-05, OD-06, OD-11.
- **Readiness:** DEFERRED in source plan; no engine selection.
- **Owner disposition:** PENDING — no deferral decision newly recorded by this brief.
- **Owner rationale / scope / date:** _Pending authorized owner input._

### OD-05 — Action/resource/parameter schema and canonicalization

- **Class / priority:** D + E + T / P0
- **Decision owner:** Platform owner; domain owners approve domain schemas
- **Evidence owner:** Domain owners and platform architecture
- **Decision question:** What is the typed semantic contract for action identifiers, resource identity, tenant ownership, operation parameters, and canonical binding?
- **Options in source register:**
  - A. Platform-owned shared action vocabulary with versioned domain-specific action catalogs and typed schemas.
  - B. Domain-owned action catalogs constrained by platform-enforced semantic/risk metadata.
  - C. Hybrid: platform owns shared semantics and governance; domain modules contribute namespaced action/resource schemas.
- **Research position:** C. JCS may be a deterministic serialization layer for compatible JSON payloads; it is not domain-semantic normalization.
- **Evidence required:** ER-05; representative operations across intended domains, resource/tenant ownership, precision, null/absent/default/array semantics, Unicode/opaque IDs, Adapter-to-provider input mapping.
- **Acceptance checks:** immutable/versioned namespaced action IDs; domain cannot downgrade shared risk; authoritative tenant/resource resolution; typed parameters and canonicalization version; Adapter recomputes binding from actual execution inputs; cross-language golden vectors.
- **Unknowns / residual risk:** No representative domain schemas, tenant ownership contracts, or execution-input binding evidence has been supplied.
- **Dependencies:** OD-06, OD-08, OD-10.
- **Readiness:** BLOCKED — no representative schemas.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending platform and domain owner input._

### OD-06 — Class 0/1/2 action boundaries

- **Class / priority:** B + D / P0
- **Decision owner:** Platform owner with domain/business owners
- **Evidence owner:** Each domain owner; security/risk reviewer
- **Decision question:** Which actions are read-only/low impact, reversible writes, or high-impact/irreversible?
- **Options in source register:**
  - A. Central platform risk taxonomy with domain mapping and owner approval.
  - B. Domain risk labels under platform-defined minimum floors and non-downgrade rules.
  - C. Hybrid: platform defines mandatory risk floors and domains may raise, never lower, the class.
- **Research position:** C as a governance pattern, not an accepted risk policy.
- **Evidence required:** ER-05 and ER-07; action inventory, impact, reversibility, residual effect, financial/data/privacy/security consequence, recovery/compensation, regulatory constraints and approval needs.
- **Acceptance checks:** explicit risk class and rationale per action; domain cannot downgrade platform minimum; class drives approval/freshness/outage/audit/conditional execution; unclassified action remains non-executable.
- **Unknowns / residual risk:** No owner-reviewed action inventory or business impact mapping exists. Misclassification could understate required controls.
- **Dependencies:** OD-05, OD-07, OD-08, OD-14.
- **Readiness:** BLOCKED — business/risk mapping absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending platform and domain/business owner input._

### OD-07 — Maximum staleness per state dimension and risk class

- **Class / priority:** B + E / P1 after risk mapping; P0 for high-impact execution design
- **Decision owner:** Platform owner and business risk owner
- **Evidence owner:** Owners of task, approval, identity, policy, and resource state; SRE/platform operations
- **Decision question:** How stale may workload, task, assignment, approval, policy, key, and resource evidence be at execution?
- **Options in source register:**
  - A. Synchronous authoritative read for every protected operation.
  - B. Risk-tiered policy: bounded cache for low-risk reads; near-execution checks for writes; synchronous/conditional controls for high-impact actions.
  - C. Event-driven invalidation plus bounded cache, with authoritative version confirmation for sensitive operations.
  - D. Hybrid selected independently per state dimension and action class.
- **Research position:** D; source documents support no numeric TTL/SLA.
- **Evidence required:** ER-04 and ER-10; authoritative state owners/revision semantics, state-change and revocation propagation, maximum tolerable stale-positive window by consequence, SLOs, API availability, cache invalidation/reconciliation.
- **Acceptance checks:** maximum age or mandatory synchronous check per state dimension; explicit outage behavior per risk class; positive cache respects token/decision expiry and freshness bound; event loss/reordering recoverable.
- **Unknowns / residual risk:** No state-owner map, measured propagation, approved freshness limits, or SLO evidence. Stale-positive authorization window is unquantified.
- **Dependencies:** OD-06, OD-08, OD-14, OD-10.
- **Readiness:** BLOCKED — evidence and risk acceptance absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending platform and business risk owner input._

### OD-08 — Approval-required actions and approval authority

- **Class / priority:** B / P0 for any action requiring approval
- **Decision owner:** Authorized human owner/governance authority
- **Evidence owner:** Business/domain owners and governance/compliance
- **Decision question:** Which actions require human approval, who can approve, and what exact operation is approved?
- **Options in source register:**
  - A. Platform-defined mandatory approval classes plus domain-specific stricter requirements.
  - B. Domain-defined approval rules subject to platform minimum controls and non-downgrade policy.
  - C. Hybrid with a central approval authority/registry and domain-specific approval policy.
- **Research position:** A and C are compatible; owner governance is required to choose.
- **Evidence required:** ER-05 and ER-07; action/risk catalog, approver roles and separation of duties, approval revocation/expiry/delegation/reuse semantics, evidence/retention requirements.
- **Acceptance checks:** verifiable approver authority; requester/approver separation where required; approval binds actor, task, action, resource, exact parameters, environment, validity; missing/ambiguous approval non-executable.
- **Unknowns / residual risk:** No approved authority matrix or approval policy. Approval replay, over-broad approval, or unauthorized approver risk cannot be assessed.
- **Dependencies:** OD-05, OD-06, OD-07, OD-11.
- **Readiness:** BLOCKED — authority and policy evidence absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending authorized governance owner input._

### OD-09 — In-flight operations after revocation/cancellation

- **Class / priority:** B + E / P1
- **Decision owner:** Domain/business owner with platform risk approval
- **Evidence owner:** Integration/provider owner and domain operations
- **Decision question:** What happens when task/approval/identity/policy is revoked after authorization while an external operation is in flight?
- **Options in source register:**
  - A. Best-effort cancellation if provider supports it, followed by outcome reconciliation.
  - B. Allow already-submitted operation to complete but mark as in-flight-at-revocation and trigger remediation.
  - C. Hold/queue before irreversible commit and revalidate at commit boundary.
  - D. Per-action policy based on provider cancellation and business consequence.
- **Research position:** D; a generic promise that revocation cancels an already-submitted external request is unsafe.
- **Evidence required:** ER-06 and ER-07; provider acceptance/completion/cancellation lifecycle, outcome lookup/idempotency, compensation/reversal, queue/worker cancellation.
- **Acceptance checks:** action-specific cancellation point and irreversible boundary; reconcile unknown outcome before retry; audit residual effects; no false cancellation guarantee.
- **Unknowns / residual risk:** Provider and operation-specific cancellation/compensation capabilities are unknown. Duplicate or irreversible side effects may remain possible without reconciliation.
- **Dependencies:** OD-06, OD-07, OD-10, OD-11.
- **Readiness:** BLOCKED — provider evidence and business policy absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending domain/business owner input._

### OD-10 — Provider conditional writes, idempotency, and outcome lookup

- **Class / priority:** E + T / P1
- **Decision owner:** Platform/domain architecture after evidence review
- **Evidence owner:** Integration owner/provider owner
- **Decision question:** Which providers support resource-version preconditions, idempotency keys, cancellation, and operation outcome lookup?
- **Options in source register:**
  - A. Native provider conditional write/ETag/version and idempotency support.
  - B. Adapter-side serialization/locking where provider lacks native support, with residual race documented.
  - C. Workflow reservation/fencing and reconciliation where provider validates fencing/version tokens.
  - D. Per-provider hybrid; do not claim atomicity where provider cannot enforce it.
- **Research position:** D; local lock/lease alone does not close remote TOCTOU.
- **Evidence required:** ER-06; provider/API version, conditional request semantics, idempotency scope/retention/duplicate behavior, cancellation/outcome lookup, rate limits/retry/partial failures.
- **Acceptance checks:** provider- and operation-specific capability matrix; unsupported capability has compensating control and residual risk; retry cannot duplicate irreversible side effects; conditional operation binds authorized resource version where supported.
- **Unknowns / residual risk:** No provider capability inventory. Local serialization may leave a remote race; guarantees cannot be generalized across providers.
- **Dependencies:** OD-05, OD-06, OD-09.
- **Readiness:** BLOCKED — provider inventory absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending platform/domain architecture input._

### OD-11 — Audit retention, integrity, and access model

- **Class / priority:** B + E / P1
- **Decision owner:** Governance/compliance authority and platform owner
- **Evidence owner:** Security operations, compliance/privacy, domain owners
- **Decision question:** What authorization and execution evidence must be retained, for how long, protected from whom, and accessible to which roles?
- **Options in source register:**
  - A. Central append-only audit service with restricted writers/readers.
  - B. Domain-local audit plus central correlation index.
  - C. Hybrid: central security event ledger plus domain-specific business records.
- **Research position:** C is plausible separation of security and business evidence; retention, immutability and access require owner/compliance input.
- **Evidence required:** ER-08 and ER-11; applicable legal/compliance obligations, retention/legal-hold/access rules, data minimization, audit reader/writer roles, tamper evidence/key custody, incident investigation/export needs.
- **Acceptance checks:** link decision, policy version, actor/task, operation binding, Adapter request, provider outcome and correlation ID; redact secrets/unnecessary sensitive payloads; explicit retention/deletion/legal hold/access; independent integrity/access review.
- **Unknowns / residual risk:** Jurisdiction, data categories, retention period, legal hold and reader/writer authority are not established. No retention period is proposed here.
- **Dependencies:** OD-08, OD-12, OD-13.
- **Readiness:** BLOCKED — approved governance requirements absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending governance/compliance owner input._

### OD-12 — Emergency-deny authority and precedence

- **Class / priority:** B / P1
- **Decision owner:** Authorized platform/security owner
- **Evidence owner:** Security governance/incident response
- **Decision question:** Who can activate emergency deny, which scopes can it cover, and how is activation/revocation governed?
- **Options in source register:**
  - A. Central platform security authority with audited break-glass process.
  - B. Separate security authority plus designated business owner co-approval for broad scopes.
  - C. Automated emergency deny triggers within tightly bounded, pre-approved conditions plus human review.
- **Research position:** Emergency deny must be higher-trust than ordinary permits and domain policy; exact authority and separation of duties remain owner decisions.
- **Evidence required:** ER-09 and ER-11; governance/on-call matrix, scope, activation/propagation, recovery/rollback, policy precedence and audit requirements.
- **Acceptance checks:** emergency deny cannot be overridden by ordinary permit/domain policy; authority/scope/reason/expiry/review/revocation explicit; fail-safe under partial outage; every use audited and independently reviewed.
- **Unknowns / residual risk:** No authority matrix, on-call ownership, propagation confirmation or rollback procedure has been supplied.
- **Dependencies:** OD-11, OD-13, OD-07.
- **Readiness:** BLOCKED — authority and scope absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending authorized platform/security owner input._

### OD-13 — Issuer/policy signing-key compromise trust and recovery

- **Class / priority:** E + B + T / P0 before trusted token issuance
- **Decision owner:** Security owner/platform owner
- **Evidence owner:** Security/key-management owner
- **Decision question:** How are Issuer and policy-signing keys protected, compromised, revoked, replaced, and recovered?
- **Options in source register:**
  - A. Managed KMS/HSM with constrained signing permissions and audited rotation.
  - B. Dedicated signing service with key isolation and dual control.
  - C. Hybrid key custody with offline/root recovery authority and online constrained signing.
  - D. Existing organization-standard key management if it meets the threat model.
- **Research position:** Key custody must be separated from arbitrary application execution; full Issuer compromise is a trust-anchor failure requiring independent recovery authority.
- **Evidence required:** ER-02 and ER-03; key custody/signing path, invocation permissions, issuer configuration authority, backup/recovery/rotation, trust-store distribution/emergency revocation, audit and separation of duties.
- **Acceptance checks:** Issuer cannot sign arbitrary caller-controlled claims; key use constrained/authenticated/auditable; compromised key/issuer trust can be disabled across Adapters; recovery independent of compromised component; rotation overlap/rollback explicit.
- **Unknowns / residual risk:** Current key custody, signing authority, recovery independence and trust-store propagation are unverified. No key material should be exported for this review.
- **Dependencies:** OD-01, OD-02, OD-11, OD-12.
- **Readiness:** BLOCKED — key custody evidence absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending security/platform owner input._

### OD-14 — Availability/latency trade-off for synchronous high-impact checks

- **Class / priority:** B + E / P1; P0 if synchronous checks are required for initial protected actions
- **Decision owner:** Platform owner and business risk owner
- **Evidence owner:** SRE/platform operations and business/domain owners
- **Decision question:** What availability and latency cost is acceptable when high-impact actions require current task, approval, policy, and revocation state?
- **Options in source register:**
  - A. Fail closed whenever authoritative checks are unavailable.
  - B. Narrow, explicitly approved degraded mode for selected low-risk actions only.
  - C. Per-action policy: high-impact actions fail closed; low-risk safe functions remain available.
  - D. Cached evidence for a bounded interval with explicit residual-risk acceptance.
- **Research position:** C is consistent with the distinction between fail-closed and fail-stop; no protected action should inherit a generic fail-open fallback.
- **Evidence required:** ER-10; workload SLOs/latency budgets, authoritative service availability/dependency topology, business impact of denial/delay, risk acceptance for degraded/cached path, recovery/alerting objectives.
- **Acceptance checks:** outage behavior explicit per action/risk class; high-impact uncertainty never grants permission; degraded mode narrow, measurable, time-bounded and owner-approved; performance claims supported by approved measurements.
- **Unknowns / residual risk:** No approved SLO, measured availability/latency, business impact analysis, or degraded-mode risk acceptance.
- **Dependencies:** OD-06, OD-07, OD-09.
- **Readiness:** BLOCKED — SLO and risk acceptance absent.
- **Owner disposition:** PENDING.
- **Owner rationale / scope / date:** _Pending platform and business risk owner input._

## 4. Residual-risk register

The entries below are **open risk themes**, not assessed likelihood/severity ratings. No numeric score is assigned because no approved risk methodology or evidence is present.

| Risk ID | Risk theme / affected decisions | Current evidence state | Potential consequence if unresolved | Required treatment before relevant decision |
|---|---|---|---|---|
| RR-01 | Unauthoritative workload/task provenance — OD-01/02 | UNKNOWN; ER-01/04 not collected | Caller or task context may be misattributed; downstream authorization may rely on forged or stale context | Establish authoritative identity/task owners, binding, lifecycle and compromise boundaries |
| RR-02 | Trust topology and sender/audience binding gaps — OD-02/13 | UNKNOWN; ER-02 not collected | Credential may be accepted by unintended hop or presented by an untrusted caller | Verify each hop, authenticated peer, audience, sender-binding and bypass paths |
| RR-03 | Key custody and recovery dependency — OD-13 | UNKNOWN; ER-03 not collected | Issuer/key compromise may permit unauthorized issuance or prevent trustworthy recovery | Verify constrained signing, independent recovery authority, revocation and trust-store propagation |
| RR-04 | Action/resource/parameter ambiguity — OD-05/06/08 | UNKNOWN; ER-05/07 not collected | Authorization may not bind to the actual resource, tenant, risk class or executed parameters | Approve typed schemas, ownership resolution, risk mapping and Adapter recomputation |
| RR-05 | Stale authorization state — OD-07/14 | UNKNOWN; ER-04/10 not collected | Revoked task, approval, identity, policy or resource state may remain effective | Establish state owners/revisions, propagation facts, approved freshness and outage rules |
| RR-06 | Approval authority or scope ambiguity — OD-08 | UNKNOWN; ER-05/07 not collected | Unauthorized, replayed or over-broad approval may authorize an operation | Approve authority, separation of duties, exact-operation binding and lifecycle semantics |
| RR-07 | External side-effect uncertainty — OD-09/10 | UNKNOWN; ER-06/07 not collected | Duplicate, late, uncancelled or irreversible provider operation may occur | Verify provider-specific idempotency, cancellation, outcome lookup and compensation; define action-level policy |
| RR-08 | Audit/privacy governance gap — OD-11 | UNKNOWN; ER-08/11 not collected | Inability to investigate or prove decisions; excessive sensitive data retention/access | Obtain approved retention, legal-hold, access, integrity and minimization requirements |
| RR-09 | Emergency-deny authority/propagation gap — OD-12 | UNKNOWN; ER-09/10/11 not collected | Emergency control may be unavailable, mis-scoped, or improperly overridden | Approve authority, scope, propagation confirmation, rollback and independent review |
| RR-10 | PDP semantics/diagnostics and selection uncertainty — OD-03/04 | UNKNOWN; ER-11 not collected | Engine-specific errors or undefined results may be misinterpreted; premature selection may lock in unsuitable semantics | Establish consumers and lifecycle requirements; stabilize contract; later approved conformance evaluation |
| RR-11 | Implementation enforcement remains unverified — P0-03 and all relevant ODs | ER-12 deferred / not authorized | Documented controls may not exist or may be bypassable in actual source/runtime | After Stage 0 closure, obtain separate source/test inspection approval; trace protected boundaries and verify bypass tests |
| RR-12 | Normative principles not ratified — P0-01–P0-04 | OPEN / NOT APPROVED | Architecture may proceed on assumptions that lack owner authority | Obtain explicit platform-owner ratification with security review |
| RR-13 | Operational readiness and Stage 0 dependency — Gate E | Stage 0 active; no implementation authorization | Platform work could interfere with existing reliability work or bypass operational gates | Preserve documentation-only scope; separate future implementation decision after Stage 0 closure |

### 4.1 Residual-risk acceptance rule

- Evidence reviewers may describe risk and its uncertainty; they cannot accept risk on behalf of an owner.
- Risk acceptance must identify the authorized owner, affected scope/action/domain/environment, rationale, compensating controls, expiry or review trigger, and date.
- A risk accepted for a synthetic/non-production exercise is not accepted for production or real external side effects.
- A DEFER decision is not a risk acceptance unless the source decision owner explicitly records the bounded residual risk and authority.
- No risk is considered closed because it appears in this register.

## 5. P0 principle ratification briefs

All four principles remain **OPEN / NOT APPROVED**. These short briefs do not replace the Wave 0 ratification record.

| Principle | Proposed principle | Primary OD dependencies | Current disposition |
|---|---|---|---|
| P0-01 | Identity is not authorization | OD-01, OD-02, OD-13 | OPEN / NOT APPROVED |
| P0-02 | Four-state authorization result; only ALLOW is executable | OD-03, OD-04, OD-14 | OPEN / NOT APPROVED |
| P0-03 | Enforcement at protected execution boundary (PEP/Adapter) | OD-05–OD-11 | OPEN / NOT APPROVED |
| P0-04 | Delegation is monotonic; effective scope cannot widen | OD-02, OD-05, OD-07, OD-10 | OPEN / NOT APPROVED |

**Decision owner:** Platform Owner. **Security review:** required for all four.  
**Owner disposition for each:** OPEN — no ACCEPT / REJECT / AMEND recorded.  
Business policy and technology decisions remain separate; this packet does not select a PDP, protocol, token format, workload identity mechanism, canonicalizer, storage topology, or event mechanism.

## 6. Common owner disposition record

Use one record per OD or P0 principle. Do not populate on behalf of the owner.

| Field | Required entry |
|---|---|
| Decision ID | OD-xx or P0-xx |
| Decision owner | Authorized role and attributable individual/authority |
| Scope | Domain, environment, actions/resources, exclusions |
| Evidence brief version | Exact Wave 1.2 ledger and Wave 1.3 matrix revisions |
| Evidence reviewed | EVD-ID / CLM-ID / REV-ID references; or NONE |
| Disposition | ACCEPT / REJECT / AMEND / DEFER |
| Selected option / amendment | Exact option and version, or amended wording |
| Rationale | Benefits, trade-offs, alternatives rejected, evidence basis |
| Residual risks accepted | RR-ID(s), scope, compensating controls, expiry/review trigger |
| Conditions / dependencies | Preconditions and owner(s) |
| Security/business review | Required reviewers and recorded outcomes |
| Effective date / review date | Explicit dates |
| Owner attestation | Attributable approval record/reference |

If the owner cannot decide because evidence is missing, record the item as BLOCKED or EVIDENCE_INCOMPLETE rather than creating a speculative decision. If deferring, identify the excluded scope, accountable owner, and review trigger.

## 7. Current decision and risk status

| Measure | Current state |
|---|---|
| OD decision briefs prepared | 14 templates |
| OD decisions ready on actual evidence | 0 |
| OD owner dispositions recorded in this wave | 0 |
| Evidence artifacts / verified claims | 0 / 0 |
| Open residual-risk themes | 13 |
| P0 principles ratified | 0 of 4 |
| ER-12 | Deferred / not authorized |
| Implementation readiness | NOT ASSESSABLE |
| Gate A–E demonstrated passed | 0 of 5 |
| Stage 0 | Active; restrictions unchanged |

The residual-risk entries are an inventory of unresolved exposure themes, not a probability/severity assessment or a claim that a vulnerability has been observed in a deployed system.

## 8. Exit criteria

Wave 1.4 template preparation is complete when:
- OD-01–OD-14 have bounded owner briefs that preserve source options, decision classes, owners, acceptance criteria, and dependencies;
- no research hypothesis is presented as an approved option;
- missing evidence and residual risks are explicit;
- owner disposition fields are separate from evidence verification;
- P0-01–P0-04 remain linked to the Wave 0 ratification authority;
- Stage 0, ER-12, and implementation restrictions are preserved;
- the Master Design index and next-loop sequence are updated.

**Wave 1.4 status:** BRIEF PACKETS AND RISK REGISTER PREPARED — DOCUMENTATION ONLY.  
**Actual evidence sufficiency:** NOT ASSESSABLE — no artifacts received.  
**Owner decisions:** NONE APPROVED.  
**Implementation readiness:** NOT ASSESSABLE.

## 9. Next loop

Wave 1.5 is prepared in [Wave 1.5 — Decision Dependency Sequencing & Critical-Path Closure Plan](WAVE_1_5_DECISION_DEPENDENCY_SEQUENCING_AND_CRITICAL_PATH_CLOSURE_PLAN.md). It preserves the canonical OD dependency graph and ER source mappings, reconciles the source closure waves with prerequisite edges, separates parallel evidence work from decision closure, and defines cross-request checkpoints, stop conditions, and bounded deferral rules. Evidence acquisition remains NOT STARTED / NOT AUTHORIZED. Next documentation-only loop: **Wave 1.6 — Evidence Acquisition Authorization & Readiness Checklist**. No requests are dispatched and no evidence is collected.
