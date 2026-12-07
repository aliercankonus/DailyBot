# Adversarial Authorization Contract & Policy Evaluation

**Status:** Documentary adversarial review; proposed tests and mitigations, not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; no live deployment or domain runtime tested  
**Inputs:** Authorization Decision Contract & Policy Semantics Evaluation; Authorization Decision Lifecycle & Consistency Evaluation; Revocation & Authorization Freshness Evaluation  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No PDP, canonicalization algorithm, token schema, PEP implementation, or policy runtime selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, penetration test, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive adversarial assessment

This review treats the proposed four-state contract, PARC-derived request model, parameter binding, monotonic delegation, policy diagnostics, and PEP enforcement as attack surfaces.

### 1.1 Main findings

1. **Identity confusion is a first-order risk.** A request may contain a valid actor, sponsor, task, or principal identifier while the authenticated immediate caller is a different workload. PEPs must bind body claims to authenticated transport identity and a verified delegation chain.
2. **Resource authorization must use canonical identity, not display names or loosely normalized paths.** Aliases, tenant boundary confusion, alternate encodings, case folding, path traversal, and stale object references can make the PDP authorize one object while the Adapter accesses another.
3. **RFC 8785 JCS is not a complete semantic canonicalizer.** It provides deterministic JSON serialization under I-JSON constraints, but does not normalize Unicode strings; it requires duplicate property names to be absent and uses IEEE-754 binary64 number serialization. High-precision monetary/quantity fields should not be casually represented as JSON numbers.
4. **A digest is not a substitute for validation or trusted binding.** If the caller controls both the parameters and digest, or if the Adapter hashes different semantic inputs from those it executes, the digest does not protect the operation.
5. **Scope intersection must be performed on typed, normalized constraints.** String concatenation, wildcard expansion, default environment values, or ambiguous numeric bounds can accidentally widen delegated authority.
6. **Policy-engine results require adapter-level scrutiny.** Cedar can skip individual policy evaluation errors and still return a final Allow when another permit matches; diagnostics therefore matter. AuthZEN's successful decision is boolean and leaves additional context semantics to implementations. OPA's undefined/error behavior must not be conflated with explicit deny or allow.
7. **Schema/version skew is a security boundary.** If PDP and PEP interpret action fields, defaults, parameter types, or resource identifiers differently, a valid decision may authorize a different operation.
8. **Decision replay is prevented by binding, not merely by signature.** A signed decision must be constrained to intended PEP/audience, task, actor, action, resource, parameter digest, environment, policy/evidence versions, expiry, and freshness checks.
9. **Domain modules are not trusted policy authorities by default.** They may provide business metadata and domain action definitions within governance, but cannot redefine shared platform security semantics or self-assign lower risk classifications.
10. **No present vulnerability is established.** This is a threat model for the proposed architecture. No implementation or deployment was inspected or tested.

### 1.2 Decision brief

Keep the four-state contract as a candidate, but add explicit adversarial requirements:
- authenticate the immediate caller independently of request-body claims;
- bind actor/sponsor/task context to issuer-validated assignment and delegation;
- resolve resources through authoritative typed identifiers and tenant ownership;
- reject ambiguous, duplicate, malformed, or unsupported input before policy evaluation;
- define canonicalization per action schema; do not assume generic JSON canonicalization captures domain semantics;
- have the Adapter recompute the operation binding from the exact execution payload;
- intersect typed scopes at every delegation hop;
- treat relevant policy diagnostics and missing attributes as non-permissive;
- pin schema, action-catalog, policy, and evidence versions;
- bind each decision to its intended PEP and exact operation;
- independently govern shared action semantics and emergency-deny precedence.

No engine or canonicalization scheme is selected.

## 2. Threat model and trust assumptions

### 2.1 Adversary capabilities considered

The adversary may:
- control an agent or domain module;
- submit malformed, ambiguous, or adversarially encoded request fields;
- supply false actor/sponsor/task/resource identifiers;
- replay a previously valid decision artifact;
- exploit differences between parsers, serializers, PDP, and Adapter;
- trigger policy errors or exploit diagnostic suppression;
- cause delayed, duplicated, reordered, or missing state-change events;
- exploit a compromised but authenticated Gateway or Adapter;
- attempt to widen authority through nested delegation;
- exploit schema/action-catalog version skew.

This review does not assume the attacker controls host root, the Issuer signing keys, or the policy authority. Those remain separate catastrophic trust-anchor compromise scenarios and require independent incident controls.

### 2.2 Assets

- tenant/project and domain isolation;
- workload identity and delegation provenance;
- task/assignment/approval state;
- policy and action-catalog integrity;
- decision artifact integrity and audience binding;
- resource identity and ownership;
- exact operation parameters;
- external side effects and business records;
- audit evidence and revocation state.

### 2.3 Security objectives

- No caller may impersonate another principal or task.
- No decision may be replayed for another operation, resource, task, audience, or environment.
- No normalization or parsing ambiguity may widen scope.
- No missing/failed policy evidence may result in ALLOW.
- No domain module may self-elevate its permissions or reduce its risk classification.
- The Adapter must execute only the operation actually authorized.
- Every allow/deny and resulting side effect must be attributable and auditable.

## 3. Adversarial scenarios

Severity is a qualitative design priority, not an observed risk score.

| ID | Attack | Adversarial path | Potential impact | Required control / expected outcome |
|---|---|---|---|---|
| ADV-AUTH-01 | Principal/actor substitution | Agent places another actor or sponsor ID in request body | Confused deputy; action attributed to wrong principal | Bind claims to authenticated workload and trusted delegation; reject mismatch |
| ADV-AUTH-02 | Task substitution | Valid actor pairs their request with another active task ID | Cross-task authority reuse | Verify assignment and task ownership; task is bound into decision and PEP |
| ADV-AUTH-03 | Caller/actor conflation | PEP treats actor string as authenticated caller | Unauthenticated workload gains delegated authority | Keep immediate caller and logical actor distinct; transport identity is authoritative for caller |
| ADV-AUTH-04 | Resource aliasing | Alternate ID, display name, path, URL encoding, case, or alias resolves to a different object | BOLA/IDOR or cross-tenant access | Resolve to canonical resource ID and tenant owner; Adapter uses same resolved identity |
| ADV-AUTH-05 | Tenant boundary confusion | Resource ID is valid but belongs to another tenant/project | Cross-tenant data access or mutation | Enforce ownership in authoritative resource lookup and PEP; tenant scope part of binding |
| ADV-AUTH-06 | Duplicate JSON properties | Parser and downstream component select different values for duplicate keys | Signature/decision ambiguity | Reject duplicate property names before canonicalization and authorization |
| ADV-AUTH-07 | Numeric representation mismatch | PDP sees rounded binary number while Adapter executes higher-precision value | Amount/quantity limit bypass | Typed decimal/integer representation per schema; reject unsupported precision and coercion |
| ADV-AUTH-08 | Unicode/identifier normalization mismatch | One component normalizes or case-folds an ID while another preserves it | Identity/resource collision or bypass | Domain-defined normalization only; consistent resolver; reject ambiguous identifiers |
| ADV-AUTH-09 | Parameter digest substitution | Caller supplies digest for approved payload but Adapter executes changed payload | Unauthorized parameter mutation | Adapter recomputes digest from exact execution payload using pinned schema/canonicalizer |
| ADV-AUTH-10 | Canonicalization version skew | PDP and Adapter use different canonicalization/schema versions | Same payload interpreted differently | Pin version in decision; reject unsupported or mismatched version |
| ADV-AUTH-11 | Nested scope widening | Intermediate agent adds wildcard/resource/environment or widens numeric bounds | Privilege escalation | Typed set/range intersection; downstream scope must be subset; reject incomparable constraints |
| ADV-AUTH-12 | Risk-class downgrade | Domain module labels external side effect as low-risk READ/UPDATE | Approval and freshness controls bypassed | Risk class derived from governed action catalog and platform semantics, not caller/module assertion |
| ADV-AUTH-13 | Cedar diagnostic suppression | Permit matches while another relevant policy evaluation errors; adapter ignores diagnostics | Incorrect ALLOW under incomplete policy evaluation | Define diagnostic severity policy; required evaluation errors force INDETERMINATE/ERROR |
| ADV-AUTH-14 | OPA undefined treated as permit | Missing/undefined decision document or runtime error mapped to truthy/default value | Fail-open authorization | Require exact response schema and explicit boolean/effect; undefined/malformed is non-allow |
| ADV-AUTH-15 | AuthZEN boolean ambiguity | Transport/protocol failure or missing response is conflated with decision=false/true | Incorrect error handling or fail-open | Separate protocol success from decision boolean; errors map to platform ERROR |
| ADV-AUTH-16 | Permit/forbid shadowing | Broad permit and unexpected forbid/permit interaction changes intended policy | Overbroad or unexpectedly denied access | Static policy tests, policy simulation, review, immutable version and precedence tests |
| ADV-AUTH-17 | PDP/PEP schema skew | PDP accepts field/default that Adapter ignores or interprets differently | Decision/execution semantic mismatch | Shared versioned schema; compatibility checks; reject unknown critical fields |
| ADV-AUTH-18 | Decision replay | Valid signed decision reused for another task, Adapter, environment, or operation | Reuse of authority outside approved context | Exact request binding, audience/PEP binding, expiry, task/evidence freshness and replay controls |
| ADV-AUTH-19 | Domain catalog self-modification | Domain plugin adds action or changes shared semantic/risk metadata | Privilege escalation through metadata | Signed/reviewed catalog release; platform-owned shared semantics; separation of author and approver |
| ADV-AUTH-20 | Approval laundering | Approval reference from a different action/amount/resource is reused | Human approval bypass | Approval bound to canonical action, parameters, resource, task, environment, and expiry |
| ADV-AUTH-21 | Unknown-field smuggling | Agent adds an unrecognized field that one layer ignores and another interprets | Parser differential / hidden authority | Reject unknown security-relevant fields; strict schema and content type |
| ADV-AUTH-22 | Stale policy/evidence replay | Decision is validly signed but policy/task/approval version has advanced | Stale authorization | Check evidence versions/freshness at PEP according to risk class |
| ADV-AUTH-23 | Emergency-deny override | Ordinary permit rule or domain module overrides emergency restriction | Continued operation during incident | Emergency deny in higher-trust platform layer; cannot be overridden by domain policy |
| ADV-AUTH-24 | Diagnostics/log injection | Malicious reason/context strings inject log content or leak policy internals | Audit confusion, secret disclosure | Structured logging, escaping, bounded/sanitized diagnostics, no secrets |
| ADV-AUTH-25 | Cache-key omission | Cache key omits actor, tenant, parameter, or environment | Cross-context permit reuse | Dependency-complete key and version checks; negative test every dimension |
| ADV-AUTH-26 | Approval TOCTOU | Approval withdrawn after PDP evaluation but before Adapter side effect | Unapproved operation executes | Adapter revalidation immediately before action; conditional execution where possible |
| ADV-AUTH-27 | Policy rollback/replay | Older signed policy/catalog version is reactivated or replayed | Reintroduction of known-bad grants | Monotonic activation generation, explicit rollback authorization, audit and emergency deny |
| ADV-AUTH-28 | Cross-domain semantic collision | One domain reuses another domain's action/resource identifiers with different meaning | Policy confusion across modules | Namespaced IDs, registry ownership, explicit schema/domain binding |

## 4. Canonicalization and parameter-binding review

### 4.1 RFC 8785: what it does and does not guarantee

**FACT — standard text:** RFC 8785 defines JSON Canonicalization Scheme (JCS) for invariant JSON serialization used by hashing/signing. It relies on I-JSON constraints and deterministic property sorting.

Relevant requirements and limitations:
- JSON objects MUST NOT contain duplicate property names.
- JSON strings must be Unicode and are preserved as-is; JCS does not perform Unicode normalization.
- JSON numbers must fit IEEE-754 binary64 representation. For higher precision or longer integers, RFC 8785 recommends representing them as strings.
- NaN and Infinity are invalid JSON values and must cause an error.
- The RFC is Informational, not an Internet Standards Track specification.
- The RFC's security guidance requires parsing and validating I-JSON and application-specific conventions before signature verification/use.

**INFERENCE:** JCS can standardize serialization for an agreed JSON subset. It does not define whether two business identifiers are semantically equivalent, whether an amount is within a business limit, whether a URL/path resolves to the same resource, or whether the Adapter executes the same operation.

### 4.2 Proposed canonicalization boundary

1. Parse once at a trusted boundary using a parser that detects and rejects duplicate object member names.
2. Validate against an immutable, versioned action schema.
3. Resolve resource identifiers to authoritative canonical resource identity and ownership.
4. Apply domain-defined normalization only where the domain explicitly specifies it.
5. Preserve opaque identifiers exactly; do not casually case-fold or Unicode-normalize them.
6. Represent money, rates, quantities, and high-precision integers using explicit decimal/integer schema rules; do not rely on generic binary floating-point JSON numbers.
7. Define absent, null, empty, default, and unknown fields distinctly.
8. Define whether arrays are ordered sequences or unordered sets.
9. Canonicalize only the validated, normalized, resolved execution model.
10. Include schema version and canonicalization version in the decision binding.
11. Adapter independently reconstructs the same execution model and recomputes the digest.
12. Compare both digest and critical typed fields; digest-only equality must not bypass resource ownership or state checks.

### 4.3 JCS decision

**Do not select JCS as the platform-wide canonicalization mechanism yet.**

It is a candidate for JSON serialization where both endpoints share its exact constraints. Domain schemas may require typed decimal strings, binary artifact digests, URI/resource resolution, or non-JSON payload binding. Those need explicit composition and test vectors.

## 5. Policy-engine adversarial semantics

### 5.1 Cedar

- Cedar's documented algorithm gives forbid policies precedence over permits and defaults to deny when no permit matches.
- Individual policy evaluation errors can be skipped while other policies still determine the final result; diagnostics expose those errors.
- Therefore, the platform must decide which diagnostics are security-critical.
- Proposed conservative rule: any error in a policy required by the action's policy bundle, or any error that makes required attributes/evidence unavailable, prevents ALLOW and maps to INDETERMINATE or ERROR.
- Do not infer that every diagnostic from every unrelated policy must always deny; the policy bundle and criticality contract must identify which evaluations are required.

### 5.2 AuthZEN

- A successful Authorization API decision uses a required boolean field: true permits, false denies.
- Context is optional and its semantics are implementation-specific.
- A protocol/transport failure is not a successful boolean decision.
- PEP must reject unknown context that is required for enforcement.
- Platform wrapper must map transport/protocol failures to ERROR and missing required authorization evidence to INDETERMINATE.

### 5.3 OPA

- The integration must distinguish explicit deny from undefined/missing result, runtime evaluation error, malformed response, and service failure.
- Require a fixed decision document schema and exact expected types.
- Never interpret missing/undefined or non-boolean output as truthy.
- Preserve diagnostics and policy bundle/version identity.

### 5.4 Policy governance attacks

Policy bundles and action catalogs are executable security configuration:
- authors must not approve their own high-impact policy changes;
- immutable versions and signed provenance are required candidates;
- activation requires compatibility tests against current schemas;
- policy simulation should include adversarial and negative test cases;
- emergency deny rules must be controlled by a higher-trust authority;
- rollback must be an explicit, audited activation, not silent replay of an old artifact.

## 6. Required platform controls

| Control | Required property | Enforcement location |
|---|---|---|
| Caller authentication | Immediate caller comes from authenticated transport identity | Gateway, Issuer, Adapter |
| Delegation binding | Actor/sponsor/task claims match trusted assignment and issuer evidence | Issuer and Adapter |
| Resource resolution | Canonical resource ID and tenant ownership are authoritative | Resource resolver and Adapter |
| Strict parsing | Duplicate keys, malformed Unicode, unsupported values rejected | First trusted request boundary |
| Schema pinning | Request, action catalog, canonicalizer, and decision schema versions match | PDP adapter and PEP |
| Parameter binding | Adapter recomputes from actual execution inputs | Adapter |
| Scope intersection | Every hop preserves or narrows typed authority | Issuer and each PEP |
| Policy diagnostics | Critical errors prevent ALLOW | PDP adapter |
| Decision binding | Decision matches caller, actor, task, action, resource, parameters, environment, audience | Adapter |
| Freshness | Required task/approval/policy/resource versions remain current | Adapter |
| Emergency deny | Higher-trust deny cannot be overridden by domain policy | Platform governance/PEP |
| Audit | Decision and actual side effect are causally linked | Adapter and audit service |
| Domain catalog governance | Domain cannot self-assign shared semantics or lower risk | Platform catalog registry/review |

These are proposed controls, not evidence that current components implement them.

## 7. Proposed security invariants

1. Authenticated caller identity is never accepted from an untrusted request-body field.
2. Actor, sponsor, principal, task, and immediate caller remain distinct identities.
3. Delegation provenance is validated at every trust boundary.
4. A task identifier cannot be substituted without assignment validation.
5. Resource authorization uses canonical resolved identity and tenant ownership.
6. Display names, URL fragments, and untrusted aliases are not authorization identities.
7. Duplicate JSON property names are rejected before canonicalization.
8. Unsupported Unicode, numeric, and serialization inputs are rejected according to the selected schema/canonicalizer.
9. Canonicalization preserves opaque identifiers unless domain rules explicitly define normalization.
10. Money/quantity/high-precision values use explicit decimal/integer semantics.
11. The Adapter recomputes operation binding from the actual execution payload.
12. Schema/canonicalization version mismatch is non-executable.
13. Downstream scope is a typed subset of upstream scope.
14. Scope comparison failure is non-permissive.
15. Risk class is platform-governed and cannot be lowered by a domain module.
16. Critical Cedar diagnostics prevent ALLOW.
17. AuthZEN transport/protocol errors are not converted into boolean permits.
18. OPA undefined/missing/malformed outputs are never treated as allow.
19. Decision artifacts are bound to exact task, action, resource, parameters, environment, audience, and evidence versions.
20. A signed decision is not reusable across PEP audiences or tasks.
21. Approval is bound to the exact operation and parameter set.
22. PDP and PEP must agree on action catalog, schema, and canonicalization versions.
23. Emergency deny has precedence over ordinary permit rules.
24. Domain action catalogs cannot redefine shared platform security semantics.
25. Policy/catalog activation is versioned, reviewed, and auditable.
26. Audit diagnostics are structured, bounded, and sanitized.
27. Authorization outcome and business execution outcome remain separate.
28. No current implementation is described as compliant without independent evidence.

## 8. Proposed acceptance tests

No tests have been executed. These are future design-level cases.

| ID | Scenario | Expected result |
|---|---|---|
| AACP-01 | Request body actor differs from authenticated delegation actor | Reject; no decision ALLOW |
| AACP-02 | Authenticated workload attempts to use another task ID | Reject after assignment check |
| AACP-03 | Same resource display name maps to two tenant resources | Canonical resolver preserves tenant boundary |
| AACP-04 | Alternate URL/path encoding targets a different resource | Adapter resolves and binds exact canonical resource |
| AACP-05 | Duplicate JSON member names contain conflicting values | Parser rejects before policy evaluation |
| AACP-06 | JSON number exceeds exact binary64 precision needed by action | Schema rejects or uses explicit decimal-string representation |
| AACP-07 | Decimal string and numeric value represent similar-looking amounts | Schema applies one defined representation; no implicit equivalence |
| AACP-08 | Unicode normalization variants used as opaque resource IDs | Values remain distinct unless domain rules explicitly normalize |
| AACP-09 | PDP digest matches but Adapter execution parameters differ | Adapter recomputation detects mismatch and denies |
| AACP-10 | PDP and Adapter use different canonicalization versions | Reject decision |
| AACP-11 | Nested delegation adds wildcard resource scope | Reject scope widening |
| AACP-12 | Nested delegation widens numeric amount bound | Reject scope widening |
| AACP-13 | Domain module labels an external side effect as READ | Platform catalog overrides/rejects classification |
| AACP-14 | Cedar returns Allow with a critical required-policy diagnostic | Platform outcome is non-allow |
| AACP-15 | Cedar forbid and permit policies both match | Deny |
| AACP-16 | AuthZEN endpoint times out | ERROR; no execution |
| AACP-17 | AuthZEN response omits required decision boolean | ERROR; no execution |
| AACP-18 | OPA decision document is undefined or absent | INDETERMINATE/ERROR; never allow |
| AACP-19 | OPA returns wrong type for decision field | ERROR; no execution |
| AACP-20 | PDP schema vN and Adapter schema vN+1 interpret a field differently | Reject incompatible decision |
| AACP-21 | Decision replayed to another Adapter audience | Reject |
| AACP-22 | Decision replayed for another task or resource | Reject |
| AACP-23 | Decision replayed in production after test approval | Reject environment mismatch |
| AACP-24 | Approval reference reused with changed amount/recipient/resource | Reject approval binding |
| AACP-25 | Domain plugin attempts to register a shared action semantic without governance | Reject catalog update |
| AACP-26 | Old policy/catalog version replayed after emergency update | Reject stale generation |
| AACP-27 | Emergency deny conflicts with a valid domain permit | Emergency deny wins |
| AACP-28 | Reason code contains control characters or secrets | Sanitized before logs/caller output |
| AACP-29 | Cache key omits tenant or actor | Test detects unsafe cross-context reuse |
| AACP-30 | Policy evaluation returns an error for required attributes | INDETERMINATE/ERROR; never allow |
| AACP-31 | Same logical action represented with different default/absent/null values | Schema defines equivalence; no parser differential |
| AACP-32 | Resource ownership changes after PDP decision | Adapter freshness/conditional check rejects stale authorization |
| AACP-33 | A domain catalog uses another domain's action identifier | Namespace/registry validation rejects collision |
| AACP-34 | Audit record is missing the actual Adapter operation digest | High-impact operation fails audit acceptance |

## 9. Residual risks and limitations

- A compromised trusted Issuer or policy authority can issue misleading but cryptographically valid decisions; standards cannot repair a compromised trust anchor.
- A compromised Adapter can bypass its own PEP unless the external resource or another independent control enforces the same boundary.
- A resource provider may not expose canonical IDs, conditional writes, idempotency, or outcome lookup.
- Parameter digests cannot prove that the Adapter's downstream SDK serialized or transmitted the same semantics unless the binding is checked at the final adapter boundary.
- Unicode and identifier equivalence are domain-specific; a generic global normalization rule can itself introduce collisions.
- A four-state contract does not automatically make policy logic correct; policy authoring, review, testing, and activation governance remain necessary.
- No live attack simulation, fuzzing, differential parser test, or penetration test was performed.
- No current deployment or code path was inspected in this loop.

## 10. Decision brief and reuse-first recommendation

**INFERENCE / provisional direction:** Retain the platform-owned four-state contract, but do not freeze a wire schema or canonicalization algorithm until the following are resolved:
1. action schema and domain resource identity rules;
2. numeric precision and canonical parameter model;
3. critical versus non-critical policy diagnostic taxonomy;
4. decision artifact audience/replay semantics;
5. catalog and policy signing/approval governance;
6. PDP/PEP compatibility and upgrade strategy.

Use RFC 8785 JCS only as a candidate serialization layer for compatible JSON payloads, not as the complete semantic canonicalization contract. Its duplicate-key, Unicode-preservation, and binary64 constraints must be explicitly tested and may require domain-specific representations.

The leading architecture remains policy-engine-agnostic: trusted context → versioned policy evaluation → platform four-state result → Adapter-side exact binding and enforcement. No PDP or implementation choice is approved.

## 11. Evidence ledger

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| RFC 8785 defines deterministic JSON canonical serialization for cryptographic use | FACT | VERIFIED against RFC 8785 | Informational RFC |
| JCS requires no duplicate JSON object property names | FACT | VERIFIED against RFC 8785 | I-JSON input constraint |
| JCS preserves Unicode strings as-is and does not normalize them | FACT | VERIFIED against RFC 8785 | All components must preserve string data |
| JCS uses IEEE-754 binary64 JSON numbers and recommends strings for higher precision/long integers | FACT | VERIFIED against RFC 8785 | Numeric representation constraint |
| JCS alone provides semantic equivalence for domain actions/resources | INFERENCE | REJECTED | Serialization is not domain resource/parameter validation |
| AuthZEN successful decision uses boolean allow/deny | FACT | VERIFIED against Authorization API 1.0 | Errors/protocol handling are outside successful boolean field |
| Cedar may skip individual policy errors and report diagnostics while other policies determine result | FACT | VERIFIED against official Cedar docs in prior loop | Adapter diagnostic policy required |
| Current platform is vulnerable to any listed attack | UNKNOWN | NOT ESTABLISHED | No implementation or deployment tested |
| JCS is the best platform canonicalization scheme | UNKNOWN | NOT ESTABLISHED | No prototype or cross-language test |
| Four-state contract is sufficient without further controls | INFERENCE | REJECTED | Needs identity, binding, freshness, PEP, and policy governance |

## 12. Next loop

Next, perform an **Authorization Contract Architecture Synthesis & Decision Readiness Review**:
- reconcile the trust-boundary, issuer-adapter, revocation, consistency, contract, and adversarial records;
- identify duplicated, conflicting, or underspecified invariants;
- separate accepted principles from owner decisions and implementation candidates;
- produce one coherent end-to-end authorization contract decision record;
- define the minimum evidence required before a later implementation proposal;
- identify remaining blockers and a Stage 0-safe path to eventual implementation readiness.

Do not implement, install, benchmark, or run live security tests. Stage 0 and operational guardrails remain unchanged.

---

## Change log

- **2026-12-07:** Initial adversarial review created. Defined 28 attack scenarios, reviewed JCS limitations, Cedar/AuthZEN/OPA semantic risks, principal/actor/resource/parameter binding, scope widening, schema skew, decision replay, domain catalog governance, 28 proposed invariants, 34 proposed acceptance tests, residual risks, evidence ledger, and next loop. No tests, installation, prototype, benchmark, penetration test, deployment inspection, or implementation performed.
