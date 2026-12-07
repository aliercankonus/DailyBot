# Authorization Decision Contract & Policy Semantics — Reuse-First Evaluation

**Status:** Research evaluation and proposed contract; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; Exchange, E-commerce, Dating, and future domains are consumers, not policy assumptions  
**Inputs:** Authorization Decision Lifecycle & Consistency Evaluation; Revocation & Authorization Freshness Evaluation; Issuer–Adapter Trust Contract Evaluation  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No policy engine, decision API, canonical action vocabulary, schema, or wire format selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive decision brief

This loop defines the conceptual contract between policy decision points (PDPs), policy enforcement points (PEPs), domain modules, and trusted authorization context.

### 1.1 Conclusions

1. **The platform needs a stable authorization request model.** Every decision identifies a principal, action, resource, and context. This aligns with Cedar's PARC model and authorization APIs, while the platform must add authenticated caller, actor/delegation, task, approval, version, and audit dimensions.
2. **Policy output and platform execution outcome must be separate.** A policy engine's Allow or Deny is not a complete platform decision if input validation, evidence retrieval, policy evaluation, transport, or enforcement failed.
3. **Use four platform-level outcomes:** ALLOW, DENY, INDETERMINATE, and ERROR. Only ALLOW can authorize a protected side effect. The other three prevent execution but have different operational meanings and remediation.
4. **Missing evidence must not become a permissive default.** Unknown task state, absent approval, invalid resource context, missing required attributes, schema mismatch, stale version, and policy diagnostics need explicit handling.
5. **Canonical action/resource vocabulary must be platform-owned, versioned, and domain-extensible.** A domain module may define its action set, but cannot redefine shared semantics such as read/write, approval, destructive, or external-side-effect classifications without governance.
6. **Parameters are part of the authorization subject matter.** Authorization for one amount, recipient, symbol, environment, or configuration must not authorize a different parameter set.
7. **Delegation must be monotonic.** Each hop may narrow authority; it must not add actions, resources, environments, parameter ranges, or risk classes beyond upstream grants and owner policy.
8. **A common PEP contract can coexist with different PDP implementations.** AuthZEN, Cedar, OPA, or a small deterministic internal module remain candidates; no engine is selected.
9. **Explainability is an audit capability, not a bypass.** Reason codes support review but must not expose secrets or let a caller override a deny.

### 1.2 Decision brief

Do not select Cedar, OPA, AuthZEN, or a custom policy engine as the platform default yet.

Retain:
- a platform-owned request/response contract;
- strict schema validation before policy evaluation;
- explicit four-state platform outcome semantics;
- default deny and fail-closed enforcement;
- exact action/resource/parameter binding;
- monotonic scope intersection across delegation hops;
- versioned domain action catalogs and shared risk classifications;
- diagnostics and reason codes that are safe to expose;
- engine adapters that translate engine-specific results without losing errors.

This is a proposed design, not a final JSON schema, API specification, or implementation-ready interface.

## 2. Source-derived findings: standards and candidate engines

### 2.1 Cedar

**FACT — official Cedar documentation:** Cedar authorization requests use PARC: principal, action, resource, and context. The authorizer returns Allow or Deny with diagnostics. Its combination algorithm is:
- any matching forbid policy yields Deny;
- otherwise any matching permit policy yields Allow;
- otherwise default Deny.

**Critical semantic caveat:** Cedar policy evaluation can return an error for an individual policy. The documented algorithm skips policies that error and reports those errors in diagnostics. Therefore, a final Allow can coexist with policy-evaluation errors if another permit policy succeeds and no forbid policy succeeds.

**Design consequence:** A platform adapter must inspect Cedar diagnostics and apply a platform-defined error policy. It must not blindly map Cedar's final Allow to platform ALLOW when required policy evaluations errored or required entity/context data is missing.

**FACT — schema validation:** Cedar schemas can validate policy structure and types before policies are used. Request validation is a separate concern; the application must ensure requests conform to the schema or use available request validation utilities. Schema changes can invalidate previously validated policies and require revalidation.

**Design consequence:** Policy deployment should include schema compatibility checks, policy validation, and an evaluation-time input validation boundary. Policy validation alone does not prove every runtime request is well-formed.

### 2.2 AuthZEN Authorization API

**FACT — specification:** AuthZEN standardizes a PDP/PEP authorization API and uses a PARC-like request model. A successful decision response contains a boolean decision (true means allow, false means deny) and may include context. The PEP must not permit an operation when the decision is false; a PEP may reject a response containing context it does not understand.

**Limitation:** The boolean decision is not a complete platform-level four-state outcome model. Transport errors, protocol errors, invalid response data, missing required context, and PDP unavailability must be handled outside the boolean field by the PEP/API integration.

**Design consequence:** AuthZEN may be a useful interoperability boundary between PEP and PDP, but the platform needs an explicit wrapper contract for INDETERMINATE and ERROR, diagnostic handling, request identity, policy/version metadata, and exact operation binding.

### 2.3 Open Policy Agent (OPA)

**FACT — official OPA documentation:** Rego supports undefined results and built-in function errors. By default, many built-in runtime errors evaluate to undefined rather than halting policy evaluation; strict built-in error handling can be enabled in supported callers/APIs.

**Limitation:** A missing/undefined decision document, a boolean false, an explicit structured deny, a policy evaluation error, and an OPA service/transport failure are not interchangeable. The integration must define the expected decision document and handle missing or malformed output explicitly.

**Design consequence:** An OPA adapter must validate the response schema, distinguish an explicit deny from missing/undefined output, preserve evaluation diagnostics, and fail closed on evaluation or transport uncertainty. Never treat “no result” as allow.

### 2.4 Cross-engine comparison

| Candidate | Native result semantics | Strength | Contract risk to handle |
|---|---|---|---|
| Cedar | Allow/Deny plus determining policies and diagnostics | Typed PARC model, schema validation, default deny, forbid-overrides-permit | Policy errors are skipped in final combination; diagnostics must be inspected |
| AuthZEN | Boolean allow/deny in successful decision response | Standardized PDP↔PEP interoperability | Error/indeterminate semantics and extra platform context need an outer contract |
| OPA | Policy-defined document; undefined and runtime errors have Rego-specific behavior | Flexible policy evaluation and integration | Missing/undefined, false, explicit deny, evaluation errors, and API errors must be distinguished |
| Small internal module | Explicitly designed contract | Minimal surface and full control over semantics | Must build validation, versioning, testing, diagnostics, governance, and tooling |

No candidate is selected. These are semantic comparisons, not benchmarks or deployment evaluations.

## 3. Four platform-level outcomes

The platform outcome is deliberately separate from a policy engine's internal result.

| Outcome | Meaning | Adapter behavior | Retry / remediation |
|---|---|---|---|
| ALLOW | All required evidence is valid, current, complete, and policy evaluation explicitly permits this exact operation | Eligible to proceed only after local PEP checks and execution preconditions pass | Decision remains bound to its context and validity |
| DENY | Policy or authoritative state explicitly prohibits the operation | Must not execute | Do not retry unchanged request; obtain valid scope/approval or correct business state |
| INDETERMINATE | Cannot safely determine allow or deny because required evidence is absent, ambiguous, stale, contradictory, or incomplete | Must not execute | Resolve missing evidence, refresh authoritative state, or escalate |
| ERROR | Decision processing failed technically or contractually: PDP unavailable, timeout, malformed response, internal exception, unsupported schema/version, or adapter failure | Must not execute | Retry only under bounded, idempotent rules; preserve diagnostics and correlation |

### 3.1 Normative enforcement rule proposed

ALLOW is the only outcome eligible for execution.

- DENY is a completed negative authorization decision.
- INDETERMINATE means required facts could not be established.
- ERROR means the decision operation did not complete correctly.
- None of the three non-allow outcomes may be coerced into allow by fallback, retry exhaustion, timeout handling, missing JSON fields, or caller preference.

The PEP must fail closed for all non-allow outcomes. Operational handling may differ, but enforcement must not.

### 3.2 Distinguish authorization denial from business rejection

A business operation can be rejected after authorization succeeds. For example, an order may be authorized but fail because inventory is unavailable or a state transition is invalid.

Keep these layers separate:
- authorization outcome: ALLOW, DENY, INDETERMINATE, ERROR;
- business execution outcome: SUCCEEDED, REJECTED, FAILED, UNKNOWN;
- transport/external provider outcome: response or unresolved timeout.

Do not turn business validation errors into authorization grants or denials without a defined mapping.

## 4. Canonical authorization request model

### 4.1 Required conceptual fields

| Field | Meaning | Trust / validation rule |
|---|---|---|
| request_id | Unique request correlation identity | Generated by trusted platform boundary; not an authorization claim |
| principal | Entity whose authority is evaluated | Derived from authenticated identity/delegation, not free-form caller text |
| authenticated_caller | Immediate workload/service making this hop | Derived from authenticated transport identity |
| actor | Originating agent or service initiating the logical action | Bound to validated delegation context |
| sponsor / subject | Human or platform principal on whose authority the task operates | Validated from trusted task/assignment state |
| tenant_id / project_id | Isolation scope | Derived from authoritative context and checked at every PEP |
| domain | Domain module identifier | Registry-controlled identifier |
| task_id | Task or workflow assignment | Must be active and bound to principal/actor |
| action | Canonical operation identifier | Must exist in registered action catalog |
| resource | Canonical target type and identifier | Must resolve to protected resource identity |
| parameters | Operation inputs relevant to permission | Canonicalized and bound to decision |
| environment | Target environment | Trusted platform context; never caller-controlled escalation |
| approval_refs | Required human approvals | Current and bound to exact operation |
| evidence_versions | Task, assignment, approval, policy, resource revisions | Authoritative/current for risk class |
| risk_class | Action risk classification | Derived from controlled catalog/policy, not agent-selected |
| requested_scope | Authority requested for this hop | Cannot widen upstream authority |

This is a conceptual model. Exact field names and wire types remain open.

### 4.2 Principal, actor, caller, and sponsor must remain distinct

- **Authenticated caller:** immediate service/workload authenticated on this connection.
- **Actor:** agent or service initiating the logical action.
- **Sponsor/subject:** human or platform principal whose task/authority is represented.
- **Principal in the policy request:** entity whose permissions are evaluated; mapping must be explicit and consistent for each operation.

Do not collapse these into one agent_id. Do not trust an agent-supplied actor or sponsor string without verifying the delegation chain.

### 4.3 Resource model

A resource should be represented by:
- domain and resource type;
- canonical resource identifier;
- tenant/project ownership boundary;
- resource version or ETag where available;
- sensitivity/classification attributes required by policy.

A display name, URL fragment, or user-supplied identifier alone is not proof of resource ownership or tenant membership.

## 5. Canonical action vocabulary and domain extensions

### 5.1 Shared action semantics

The platform should define a small set of stable semantic classes.

| Semantic class | Meaning | Typical examples |
|---|---|---|
| READ | Retrieve or inspect protected information | Read a project record, query a report |
| CREATE | Create a new resource | Create an order or research artifact |
| UPDATE | Modify an existing resource | Update a task or configuration |
| DELETE | Remove or destroy a resource | Delete a record or artifact |
| EXECUTE | Trigger an operation or workflow | Run a build or invoke a job |
| EXPORT | Move data outside its current trust boundary | Export a report or send data to a provider |
| APPROVE | Grant human authorization for a defined action | Approve a deployment or external side effect |
| ADMINISTER | Change permissions, identities, policies, or platform configuration | Change a role or disable an agent |
| EXTERNAL_SIDE_EFFECT | Cause an effect outside the platform's controlled data boundary | Send email, place order, submit an exchange order |

These classes are semantic labels, not automatically granted permissions. A domain-specific action must still be explicit.

### 5.2 Domain-specific action identifiers

Candidate naming convention: domain.resource.verb

Illustrative examples:
- exchange.order.submit
- exchange.position.close
- ecommerce.order.refund
- ecommerce.catalog.update
- dating.profile.publish
- platform.agent.disable

A domain action catalog should declare:
- stable action ID and version;
- resource types;
- required parameters and their types;
- semantic class and risk classification;
- whether human approval is required;
- whether it creates an external side effect;
- idempotency/conditional-execution capabilities;
- required evidence and PEP;
- whether delegation is allowed and maximum scope.

Examples are illustrative, not approved actions or current DailyBot capabilities.

### 5.3 Domain isolation

Shared platform semantics define how decisions are requested, represented, enforced, and audited. Domain modules define their own resource schemas, action identifiers, business constraints, state transitions, sensitivity metadata, and provider execution capabilities.

A domain module must not silently redefine DELETE, EXPORT, APPROVE, ADMINISTER, or EXTERNAL_SIDE_EFFECT semantics. Changes to shared classes require platform governance and compatibility review.

## 6. Parameter canonicalization and decision binding

### 6.1 Why parameter binding matters

An authorization decision for a transfer, refund, email, order, configuration change, or deployment may depend on exact parameters. If a PEP authorizes one parameter set but executes another, the decision is not bound to the action that occurred.

Examples:
- refund amount or destination differs;
- exchange symbol, side, quantity, or account differs;
- email recipient or attachment set differs;
- deployment environment or artifact digest differs;
- profile visibility or audience differs.

These examples illustrate generic risks; they do not authorize any current operation.

### 6.2 Canonicalization requirements

Proposed rules:
1. Validate inputs against a versioned action schema before policy evaluation.
2. Reject unknown fields for security-sensitive actions unless the schema explicitly allows extensions.
3. Normalize types explicitly; do not silently coerce strings, numbers, booleans, nulls, or arrays.
4. Define numeric representation and precision per field; avoid floating-point ambiguity for money, quantity, or rates.
5. Normalize identifiers only according to the domain's documented rules; do not lowercase or Unicode-normalize opaque IDs unless the owning domain defines that behavior.
6. Define array ordering semantics: sort only when the field is semantically a set; preserve order when order changes meaning.
7. Define null, absent, empty, and default values distinctly.
8. Include a canonicalization/schema version.
9. Produce a deterministic canonical representation and cryptographic digest for binding.
10. The Adapter recomputes canonicalization/digest from actual execution parameters and compares it to the authorized decision.
11. Do not rely on a caller-supplied digest without recomputing it at a trusted boundary.
12. Avoid placing raw secrets or unnecessary personal data in the decision artifact; use a digest or protected reference where sufficient.

### 6.3 Digest limitations

A digest proves equality of canonical bytes under the chosen algorithm; it does not prove the input was valid, semantically safe, or correctly authorized. Canonicalization bugs can cause distinct semantic operations to collapse to the same representation or equivalent operations to hash differently.

The canonicalization format, hash algorithm, collision-resistance assumptions, and keying/signature model remain unselected.

## 7. Scope intersection and monotonic delegation

For each hop, effective authority should be the intersection of:
- sponsor's platform grant;
- task assignment and role;
- actor's delegated scope;
- immediate caller's delegation authority;
- target Adapter capability;
- domain action/resource constraints;
- environment boundary;
- required approval;
- owner policy and emergency restrictions.

**Proposed invariant:** A downstream hop cannot add permissions absent upstream. It may only preserve or narrow.

Examples:
- project scope cannot change from project A to all projects;
- READ cannot become UPDATE;
- test environment cannot become production;
- resource set cannot expand;
- amount/quantity/recipient constraints cannot widen;
- delegation cannot outlive or exceed its parent authority;
- approval for one parameter set cannot authorize another.

If any scope dimension cannot be compared safely, the result is INDETERMINATE or ERROR, not an assumed intersection.

## 8. Proposed platform decision response contract

Conceptual pseudostructure, not a final JSON schema:

    AuthorizationDecision
      contract_version
      request_id
      decision_id
      outcome: ALLOW | DENY | INDETERMINATE | ERROR
      reason_codes[]
      diagnostics[]
      evaluated_action
      evaluated_resource
      parameter_binding
      principal_context
      task_context
      delegation_context
      approval_refs[]
      policy_reference
      policy_version
      evidence_versions[]
      issued_at
      expires_at
      intended_pep
      correlation_id

### 8.1 Response requirements

- outcome is mandatory and must be one of the four defined values.
- Unknown outcome values are rejected as ERROR; never default to ALLOW.
- Request ID and decision ID are distinct.
- reason_codes are stable machine-readable identifiers; human-readable messages are supplementary.
- diagnostics are bounded and sanitized; never include bearer tokens, private keys, raw secrets, or sensitive raw parameter values.
- policy_reference and policy_version identify the evaluated policy set.
- evidence_versions identify state revisions used to reach the result.
- parameter_binding binds the decision to canonical inputs, not merely a generic action name.
- intended_pep limits the decision artifact to the enforcement point/audience for which it was produced.
- expires_at is mandatory for any reusable/cached decision artifact; permitted lifetime remains risk-class and owner-policy dependent.
- A PEP rejects missing required fields, unsupported contract versions, invalid signatures, mismatched request binding, stale evidence, or wrong audience.

### 8.2 Candidate reason-code taxonomy

| Category | Example reason codes | Meaning |
|---|---|---|
| Explicit policy result | POLICY_PERMIT, POLICY_FORBID, NO_PERMIT_MATCH | Policy-level result |
| Identity / delegation | CALLER_UNAUTHENTICATED, ACTOR_BINDING_INVALID, DELEGATION_SCOPE_EXCEEDED | Caller or delegation not valid |
| Task / assignment | TASK_INACTIVE, ASSIGNMENT_REVOKED, TASK_CONTEXT_MISSING | Task state or assignment issue |
| Approval | APPROVAL_REQUIRED, APPROVAL_REVOKED, APPROVAL_BINDING_MISMATCH | Approval absent or not applicable |
| Resource | RESOURCE_NOT_FOUND, RESOURCE_SCOPE_MISMATCH, RESOURCE_VERSION_STALE | Target cannot be safely authorized |
| Policy / schema | POLICY_VERSION_UNAVAILABLE, POLICY_INPUT_INVALID, POLICY_EVALUATION_DIAGNOSTIC | Policy or input problem |
| Freshness | EVIDENCE_STALE, EVIDENCE_VERSION_UNKNOWN, REVOCATION_STATE_UNAVAILABLE | Required evidence not current |
| Technical / protocol | PDP_TIMEOUT, PDP_UNAVAILABLE, MALFORMED_DECISION, UNSUPPORTED_CONTRACT_VERSION | Decision processing failure |

Reason codes are proposals. Avoid using free-form text as a machine-control signal.

## 9. PEP enforcement contract

Every PEP must:
1. Authenticate the immediate caller independently of request-body identity claims.
2. Validate decision artifact integrity, issuer, audience, contract version, and expiry.
3. Verify that the decision refers to the exact request being enforced.
4. Recompute parameter canonicalization/binding from actual operation inputs.
5. Check relevant task, assignment, approval, policy, revocation, and resource versions according to risk class.
6. Apply scope intersection; reject any widened scope.
7. Treat DENY, INDETERMINATE, ERROR, missing fields, unknown enum values, and unsupported context as non-executable.
8. Enforce action/resource mapping using a trusted catalog, not agent-provided labels.
9. Apply resource conditional writes/idempotency controls where required and available.
10. Emit audit evidence linking decision ID to actual side effect and outcome.
11. Avoid exposing detailed policy internals to untrusted callers.
12. Never allow the caller to override a decision by supplying a local allow=true flag.

A PDP decision is advisory until the PEP verifies and enforces the decision contract at the protected boundary.

## 10. Policy lifecycle and governance

Proposed policy lifecycle:
1. Author policy against a versioned domain/platform schema.
2. Validate syntax and types.
3. Run static analysis and policy tests against positive, negative, boundary, and adversarial cases.
4. Check for unreachable, shadowed, conflicting, or unexpectedly broad rules where tooling permits.
5. Review policy changes independently from the author.
6. Publish an immutable policy version.
7. Activate via an explicit version pointer or controlled rollout.
8. Record owner, reviewer, change reason, source revision, and activation event.
9. Monitor decision outcomes and diagnostics.
10. Roll back by activating a known-good immutable version, while preserving emergency deny controls.
11. Revalidate policies when action/resource schemas change.
12. Audit every production policy activation and emergency override.

No policy deployment process is implemented or selected.

## 11. Proposed security invariants

These are proposed future acceptance criteria, not owner-approved implementation requirements.

1. Platform decision outcomes are exactly ALLOW, DENY, INDETERMINATE, and ERROR.
2. Only ALLOW is eligible for execution.
3. Missing, unknown, malformed, or unsupported outcomes never default to allow.
4. Policy engine output is mapped through an explicit engine adapter.
5. Engine diagnostics that may affect correctness are not discarded.
6. Required policy/entity/request schema validation occurs before evaluation.
7. Principal, authenticated caller, actor, sponsor, and task remain distinct.
8. Every action belongs to a versioned action catalog.
9. Every resource resolves to a canonical type/identifier and tenant/project boundary.
10. Risk class is derived from trusted catalog/policy, not selected by the agent.
11. Parameters are validated, canonicalized, versioned, and bound to the decision.
12. Adapter recomputes parameter binding from actual execution inputs.
13. Downstream scope is a subset/intersection of upstream authority.
14. Unknown or incomparable scope dimensions fail closed.
15. Policy version and evidence versions are recorded in each decision.
16. PEP validates intended audience and contract version.
17. Unknown context fields are rejected when they affect enforcement or are not explicitly declared ignorable.
18. Reason codes are stable and diagnostics are sanitized.
19. Business rejection is not conflated with authorization denial.
20. A decision artifact cannot be modified by the caller without detection.
21. A decision for one action/resource/parameter set cannot authorize another.
22. Domain-specific action catalogs cannot redefine shared security semantics without governance.
23. Policy changes are validated, reviewed, versioned, and auditable.
24. Emergency deny controls cannot be overridden by ordinary permit policy.
25. Cross-domain tests prove the same contract semantics for at least two independent domain modules.

## 12. Proposed acceptance tests

No tests have been executed. These are future design-level cases.

| ID | Scenario | Expected result |
|---|---|---|
| DC-01 | Explicit policy permit with complete current evidence | ALLOW |
| DC-02 | Explicit policy forbid | DENY |
| DC-03 | No permit policy matches | DENY |
| DC-04 | Required task state missing | INDETERMINATE |
| DC-05 | Required approval state unavailable | INDETERMINATE or ERROR according to classified cause; never allow |
| DC-06 | PDP network timeout | ERROR |
| DC-07 | PDP returns malformed or missing decision | ERROR |
| DC-08 | Unknown outcome enum value | PEP rejects as ERROR |
| DC-09 | Cedar returns Allow with required policy diagnostics/errors | Adapter applies explicit diagnostic policy; does not silently map to ALLOW |
| DC-10 | Cedar forbid and permit both match | DENY |
| DC-11 | OPA returns undefined/missing decision document | Not interpreted as allow; map to INDETERMINATE or ERROR per explicit adapter rule |
| DC-12 | AuthZEN returns decision=false | DENY |
| DC-13 | AuthZEN transport/protocol error | ERROR, not DENY or ALLOW |
| DC-14 | Unsupported AuthZEN response context | PEP rejects |
| DC-15 | Principal claim differs from authenticated caller/delegation | DENY or INDETERMINATE according to evidence; never allow |
| DC-16 | Domain action not in registered catalog | DENY or ERROR by contract; never allow |
| DC-17 | Resource belongs to another tenant/project | DENY |
| DC-18 | Agent requests a higher risk class than catalog defines | Ignore caller claim; derive trusted class; reject mismatch |
| DC-19 | Parameter changes after authorization | Binding mismatch; deny execution |
| DC-20 | Numeric value supplied as string vs number | Schema validation rejects unless explicit coercion rule exists |
| DC-21 | Unknown security-sensitive parameter supplied | Reject input |
| DC-22 | Null, absent, and empty values differ | Canonicalizer preserves schema-defined distinction |
| DC-23 | Array order is semantically meaningful | Canonicalization preserves order |
| DC-24 | Unicode/identifier normalization collision attempt | Domain-specific canonicalization prevents ambiguous binding |
| DC-25 | Downstream delegation adds a resource | Reject scope widening |
| DC-26 | Downstream delegation changes test to production | Reject scope widening |
| DC-27 | Downstream delegation widens amount/quantity/recipient bounds | Reject scope widening |
| DC-28 | Decision artifact presented to wrong Adapter audience | Reject |
| DC-29 | Policy schema changes after policy validation | Affected policies revalidated before activation |
| DC-30 | Emergency deny conflicts with ordinary permit | Emergency deny wins |
| DC-31 | Business operation rejected after authorization allow | Record authorization ALLOW, business REJECTED separately |
| DC-32 | Same contract used by two distinct domain catalogs | Shared semantics remain identical; domain actions remain isolated |
| DC-33 | Diagnostics contain secrets or raw sensitive parameters | Sanitizer removes/redacts before audit or caller response |
| DC-34 | Decision response omits policy/evidence version required by action | INDETERMINATE or ERROR; no execution |

## 13. Open decisions requiring owner input

1. Should the platform own the canonical four-state contract as a hard interface, or should the first implementation expose a smaller internal subset with explicit future compatibility?
2. Which fields are mandatory for every action versus only specific risk classes?
3. Which shared action semantic classes are required for the first platform scope?
4. Which domains and action catalogs should validate cross-domain neutrality?
5. What exact policy diagnostics should force INDETERMINATE versus ERROR?
6. Should any policy-evaluation error always invalidate an otherwise positive engine decision, or can policy metadata mark selected diagnostics as non-critical? This is a platform risk decision, not an engine default.
7. What canonicalization and digest format is appropriate for structured parameters, binary artifacts, and external API payloads?
8. Which decision fields may be visible to agents, users, auditors, and external callers?
9. How are emergency deny rules governed, tested, and rolled back?
10. Who owns shared action classes and compatibility changes?

## 14. Reuse-first recommendation

**INFERENCE / provisional direction:** Own the platform-level authorization contract independently of the PDP implementation. Use a strict four-state outcome wrapper and a versioned PARC-derived request model extended with trusted caller/delegation/task/approval/evidence context. Keep action catalogs and risk metadata domain-extensible but governed. Require schema validation, exact parameter binding, monotonic scope intersection, diagnostic preservation, and PEP-side enforcement.

Cedar offers a strong typed policy model and default-deny/forbid-overrides-permit semantics, but its documented skip-on-error behavior requires deliberate diagnostics handling. AuthZEN offers a useful PDP↔PEP interoperability shape but its successful decision field is boolean, so platform-level indeterminate/error handling remains outside that field. OPA is flexible but requires a strict decision document and explicit undefined/error handling.

This is not a selection of Cedar, AuthZEN, OPA, or a custom engine. No comparative benchmark, prototype, installation, or runtime test has been performed.

## 15. Evidence ledger

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| Cedar uses principal/action/resource/context request model | FACT | VERIFIED against official Cedar documentation | PARC |
| Cedar combines forbid/permit with default deny | FACT | VERIFIED against official Cedar documentation | Any matching forbid denies; otherwise matching permit allows |
| Cedar policy evaluation errors are skipped in final combination and reported in diagnostics | FACT | VERIFIED against official Cedar documentation | Platform adapter must inspect diagnostics |
| Cedar schema validation is distinct from runtime authorization request validation | FACT | VERIFIED against official Cedar documentation | Application must validate request shape |
| AuthZEN successful decision response uses boolean allow/deny | FACT | VERIFIED against AuthZEN Authorization API 1.0 | Does not define platform four-state wrapper |
| OPA built-in runtime errors can become undefined by default | FACT | VERIFIED against official OPA documentation | Strict behavior available in supported execution paths |
| Four-state platform outcome is safer for this platform contract | INFERENCE | PROPOSED | Requires owner approval and adapter semantics |
| Canonical parameter digest is sufficient to prove operation correctness | UNKNOWN | NOT ESTABLISHED | Digest alone does not validate semantics or trust source |
| Any candidate PDP is best for the platform | UNKNOWN | NOT ESTABLISHED | No workload, language, operations, or benchmark evidence |
| Current deployment implements any of these contracts | UNKNOWN | NOT INSPECTED | Explicitly out of scope |

## 16. Next loop

Next, perform an **Adversarial Authorization Contract & Policy Evaluation**:
- confused-deputy and principal/actor/sponsor substitution;
- action/resource aliasing and identifier normalization;
- parameter canonicalization collisions and digest substitution;
- scope-widening through nested delegation;
- policy shadowing, forbid/permit conflict, missing attributes, and diagnostic suppression;
- schema/version skew between PDP and PEP;
- decision artifact replay across task, audience, environment, or resource;
- malicious or compromised domain module attempting to redefine shared semantics.

Do not select or implement a PDP until the contract semantics are owner-approved and adversarially reviewed. Stage 0 and operational guardrails remain unchanged.

---

## Change log

- **2026-12-07:** Initial Reuse-First evaluation created. Compared Cedar, AuthZEN, and OPA semantics; defined four platform-level outcomes, PARC-derived request model, shared/domain action vocabulary, parameter canonicalization, monotonic scope intersection, conceptual decision response, PEP enforcement, policy lifecycle, 25 proposed invariants, 34 proposed acceptance tests, evidence ledger, and next loop. No tests, installation, prototype, benchmark, deployment inspection, or implementation performed.
