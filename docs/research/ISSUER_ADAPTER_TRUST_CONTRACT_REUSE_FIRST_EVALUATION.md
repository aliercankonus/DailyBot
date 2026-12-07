# Issuer–Adapter Trust Contract — Reuse-First Evaluation

**Status:** Research and logical contract evaluation; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-host / Docker-first is an initial evaluation context only  
**Inputs:** End-to-End Tool Call Trust Boundaries & Security Invariants; Authorization Context Propagation Reuse-First Evaluation; Workload Authentication Options; Tool Gateway Reference Monitor Verification  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** RFC 8693, AuthZEN, mTLS, and an internal contract remain candidates; none selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive conclusion

The Issuer–Adapter contract must solve two separate trust questions:

1. **Who is the immediate caller at the Adapter?** This is established by service/workload authentication (for example, mTLS or a verified local OS principal).
2. **On whose behalf, for which task and permitted operation, is that caller acting?** This is established by independently validated delegated context and an authorization decision.

The strongest reuse-first direction is to avoid inventing a new token protocol before demonstrating a gap. RFC 8693 is a standards-track candidate for delegated token exchange, RFC 8705 is a candidate for service authentication and certificate-bound tokens, and AuthZEN 1.0 is a candidate for PDP↔PEP decision exchange. These standards solve different parts of the problem and do not compose themselves into a secure system automatically.

**No final architecture is selected.** The key unresolved issue is the trustworthiness of the subject/task context supplied to the Issuer and the evidence the Adapter can independently validate before a side effect.

## 2. Trust contract: facts the Adapter must establish

Before executing an operation, the Adapter must be able to establish all applicable facts below. The exact wire representation is intentionally unspecified.

| Contract element | Meaning | Trusted evidence | Must not be trusted |
|---|---|---|---|
| Immediate caller | Service/workload making this Adapter request now | Authenticated transport identity mapped to a platform registry | Caller-supplied service name or header |
| Originating workload | Agent that initiated the task | Previously authenticated workload identity preserved through validated delegation | Agent ID copied from request body |
| Actor / delegator | Service currently acting on behalf of the originating subject | Authenticated caller plus explicit delegation semantics | Unverified `act`-like field |
| Subject | Principal whose task context is being exercised | Validated task credential / authoritative task registry | Arbitrary subject claim supplied by Gateway |
| Task / project / domain / environment | Work scope and isolation boundary | Authoritative task assignment state | Agent-supplied project/task/role |
| Audience | Exact Adapter receiving the request | Issuer-controlled service registry and Adapter configuration | Broad or caller-selected audience |
| Action / resource | Actual operation and target | Adapter canonicalization and resource-side identifiers | A string copied from an untrusted request |
| Scope | Allowed operations / constraints | Issuer policy derived from task assignment and owner-approved policy | Requested scope without authorization |
| Approval | Required human authorization for a high-impact action | Approval record bound to exact operation, parameters, resource, task, and expiry | Boolean `approved=true` from agent |
| Freshness | Whether task, role, approval, and policy are still valid | Revocation/status lookup or bounded decision artifact | Token expiry alone for high-risk actions |
| Audit identity | Who called, on whose behalf, and why | Authenticated caller plus validated delegation chain and correlated event IDs | Agent-authored log attributes |

The Adapter must distinguish the **caller service identity** from the **originating agent identity**. A request authenticated as Tool Gateway is not proof that the Gateway's claims about an agent or task are true.

## 3. Reuse-first options

### Option A — Minimal internal contract + service authentication

The Gateway authenticates to the Adapter using an established service-authentication mechanism. It forwards a constrained task-context artifact. The Adapter validates the artifact's issuer, audience, type, expiry, task state/freshness, and binding to the authenticated caller/delegation. The Adapter then enforces the exact operation, optionally using a shared policy decision contract.

**Potential advantages**
- Small conceptual surface for a single platform and a small number of services.
- Avoids introducing a full STS if there is only one constrained delegation path.
- Can reuse existing platform service authentication and application middleware.
- Leaves policy implementation independent from token protocol.

**Risks / gaps**
- The internal context artifact can become a custom token protocol if it defines signing, claims, exchange, revocation, key rotation, replay, and delegation semantics itself.
- A Gateway-signed or Gateway-authored context can be forged or widened if the Gateway is compromised.
- A plain signed bearer artifact is replayable if stolen unless sender binding and audience controls are designed.
- Adapter must know which issuer and schema versions to trust and how to obtain current revocation/task state.

**Assessment:** Candidate only if the existing platform already provides trusted task state, strong service authentication, constrained issuance, and a maintainable validation library. Do not invent cryptographic envelope semantics casually.

### Option B — RFC 8693 Token Exchange + service authentication

Gateway authenticates as an OAuth client to a trusted Security Token Service / Authorization Server and requests a downstream token for a specific Adapter audience. The exchange may carry a subject token representing the originating task principal and an actor token representing the acting service. The issuer decides whether the exchange is allowed and what claims/scope are issued.

**Potential advantages**
- Standard request/response model for token exchange.
- Explicit subject and actor token concepts support delegation representation.
- Audience/resource and scope request parameters support per-service, constrained credentials.
- Avoids inventing a custom token-exchange protocol.

**Risks / gaps**
- RFC 8693 defines the exchange protocol, not the platform's authorization policy. A permissive STS can issue over-broad tokens.
- The standard does not decide whether a caller is authorized to exchange a particular subject token or whether scope is a subset of the task grant.
- The Issuer must authenticate the exchange client and validate subject/actor tokens and their intended use.
- If the Gateway can assert originating agent/task claims without independent evidence, token exchange can faithfully mint a signed false context.
- Subject-token sender binding creates a protocol question: if the original task token is bound to the Agent's key, what proof is required when the Gateway performs exchange on the Agent's behalf?
- Token issuance, key custody, expiry, revocation/freshness, and audit become operational responsibilities.

**Assessment:** Strong candidate if there are multiple services or a genuine need for standardized delegation and per-service token issuance. Not automatically justified for a single-host/small-service deployment.

### Option C — AuthZEN PDP↔PEP + separate context mechanism

Gateway and Adapter act as PEPs and communicate with a PDP using AuthZEN Authorization API 1.0. The PDP evaluates subject, resource, action, and context. Workload authentication and delegated task context are provided separately.

**Potential advantages**
- Standardizes authorization request/decision exchange between PEP and PDP.
- Keeps policy engine implementation separate from PEPs.
- Decision context can convey reasons, obligations, or advice for enforcement.

**Risks / gaps**
- AuthZEN assumes the PDP trusts the PEP to submit correct attributes; it does not independently authenticate the originating agent/task provenance.
- AuthZEN is not a token issuance, token exchange, or delegation-chain protocol.
- PEP remains responsible for enforcing the decision.
- Unknown decision obligations/context must not be silently ignored if they affect safe enforcement.
- Adding AuthZEN introduces an API boundary and availability dependency; the platform still needs deterministic policy semantics and failure handling.

**Assessment:** Reuse candidate for interoperable PDP↔PEP communication, particularly if multiple PEPs or PDP implementations emerge. Not a substitute for the Issuer–Adapter trust contract.

### Option D — Combine RFC 8693 + mTLS + AuthZEN

- mTLS authenticates the immediate service caller and may sender-constrain the access token.
- RFC 8693 issues an audience-specific delegated token with actor/subject semantics.
- AuthZEN standardizes PEP↔PDP authorization requests and decisions.
- Adapter remains an enforcement point and validates the actual operation/resource.

**Potential advantages**
- Uses established standards for distinct security responsibilities.
- Explicitly separates caller identity, delegated context, and policy decision.
- Supports future service growth and interoperability.

**Risks / gaps**
- Highest operational and integration complexity.
- More issuers, keys, trust stores, policies, APIs, failure modes, and observability requirements.
- Standards do not define the platform's authoritative task assignment, scope monotonicity, approval binding, or revocation SLAs.
- More components do not automatically mean more security; incorrect composition increases attack surface.

**Assessment:** Plausible future composition, but likely premature unless multi-service, multi-host, or interoperability requirements justify it.

## 4. Comparative matrix

| Criterion | A: Minimal internal contract | B: RFC 8693 exchange | C: AuthZEN + separate context | D: Combined standards |
|---|---|---|---|---|
| Standardized delegation protocol | No, unless existing platform supplies one | Yes | No | Yes |
| Caller service authentication | Separate mechanism | Separate mechanism; can use mTLS | Separate mechanism | mTLS candidate |
| Subject/actor representation | Custom or existing context model | Explicit protocol concepts | PDP input attributes | Token + PDP attributes |
| Per-Adapter audience | Must be designed | Native exchange parameter | Separate context mechanism | Native exchange parameter |
| PDP↔PEP interoperability | Internal | Independent choice | Yes | Yes |
| Issuer policy still custom | Yes | Yes | Yes | Yes |
| Adapter enforcement required | Yes | Yes | Yes | Yes |
| Operational complexity | Low–medium if existing controls reused | Medium–high | Medium | High |
| Custom protocol risk | Medium–high if envelope invented | Lower protocol invention; policy remains custom | Lower PDP API invention; context still separate | Lower standards invention; highest composition burden |
| Fit for one small deployment | Candidate if strong existing primitives | May be excessive | May be excessive | Likely excessive initially |
| Current decision | OPEN | ADAPT / EVALUATE | REUSE CANDIDATE | DEFER unless justified |

## 5. Standards-derived constraints

### 5.1 RFC 8693 — Token Exchange

RFC 8693 defines an HTTP/JSON Security Token Service protocol and distinguishes delegation from impersonation. Its request model includes subject and optional actor tokens, as well as target audience/resource and scope concepts.

Design consequences:
- Prefer delegation semantics where the acting service remains distinct from the subject.
- Issuer must independently authenticate the exchange client and validate the subject and actor evidence.
- Requested scope is not authorization by itself; the Issuer must derive the issued scope from authoritative task and policy state.
- Per-service audience must be constrained and verified by the receiving Adapter.
- A token exchange endpoint must not become a generic sign-arbitrary-claims API.

### 5.2 RFC 8705 — mTLS and certificate-bound access tokens

RFC 8705 defines OAuth client authentication using mutual TLS and certificate-bound access tokens. Certificate binding makes a token usable only by a party that can prove possession of the corresponding private key at the protected resource.

Design consequences:
- mTLS authenticates the immediate network peer; it does not identify the original agent if Gateway is the peer.
- Certificate-bound tokens reduce bearer-token replay risk but do not protect against a compromised workload that can use its own private key.
- Key uniqueness, custody, rotation, certificate validation, and TLS termination boundaries must be explicit.
- A proxy-terminated TLS connection creates a separate trust boundary for forwarding client certificate identity.

### 5.3 AuthZEN Authorization API 1.0

AuthZEN defines the PEP↔PDP authorization request/decision API. A decision includes a required boolean and may include context such as reasons, obligations, or advice. The PEP enforces the decision.

Design consequences:
- Authenticate PEP→PDP calls and protect the channel.
- PDP must trust the PEP's supplied attributes; therefore PEP input construction is security-critical.
- Gateway and Adapter should not submit agent/task attributes merely copied from untrusted request fields.
- If the PEP does not understand decision context needed for enforcement, it may reject the decision; platform policy should define strict handling of unknown obligations.
- AuthZEN does not issue or propagate delegated identity credentials.

### 5.4 RFC 9700 — OAuth 2.0 Security BCP

RFC 9700 recommends sender-constrained access tokens (such as mTLS or DPoP) and audience restriction to reduce stolen-token misuse and replay across resource servers. It also recommends least-privilege token scopes.

Design consequences:
- Broad multi-service audience tokens are disfavored.
- Bearer-only credentials must not be described as replay-resistant.
- Sender binding and audience validation must be enforced at the resource server, not merely encoded in a token.
- Token confidentiality and handling remain operational security requirements.

## 6. Critical trust questions — unresolved

These are the decisive issues before choosing Option A or B.

### Q1 — Who can attest to the originating agent?

Possible evidence paths:
1. Gateway authenticated the agent directly (for example, mTLS or a controlled UDS identity) and records that identity from the transport, not from request fields.
2. Agent presents a task credential cryptographically bound to its workload key, and the Issuer verifies both the token and proof of possession.
3. A trusted orchestrator issues a workload/task credential after verifying task assignment and workload identity.

No option is selected. A Gateway claim alone is not independent proof if Gateway is in the threat model as potentially compromised.

### Q2 — How does the Issuer prevent Gateway from widening scope?

Minimum requirements:
- Issuer retrieves task assignment from authoritative state.
- Issuer does not accept free-form role, project, environment, approval, or scope claims as authoritative.
- Issuer verifies that the authenticated Gateway is permitted to request delegation for that task and originating workload.
- Issued scope is an intersection of task grant, Gateway delegation authority, target Adapter capabilities, and owner-approved policy.
- Unknown, ambiguous, or stale task state fails closed.
- All issuance and denial events are auditable.

### Q3 — How does the Adapter know the delegated context is bound to this caller?

Candidate approaches:
- mTLS service identity plus a token with a certificate confirmation binding.
- A local UDS peer identity plus a token/context explicitly bound to the registered OS principal (only if actual UID/GID isolation is suitable).
- A short-lived signed decision artifact bound to exact caller, audience, action, resource, and request identifier.

The last option is custom and must not be introduced without a demonstrated gap. A token signature without caller binding does not stop a stolen bearer token from being replayed by another caller.

### Q4 — What is the correct authorization decision timing?

The Adapter must avoid a stale permit after task termination, approval revocation, or policy change. Options include:
- synchronous PDP evaluation immediately before execution;
- a short-lived decision artifact with a bounded revocation window;
- resource-side conditional operations / atomic checks where supported.

No maximum staleness window has been agreed. High-impact actions should not rely on an unbounded cached permit.

### Q5 — What is the trust model if the Issuer itself is compromised?

Token exchange cannot protect against a malicious or fully compromised trusted issuer that can mint arbitrary valid tokens. The architecture therefore needs:
- constrained issuance APIs and no arbitrary signing;
- independent task-state and owner-approval controls;
- key protection and rotation;
- issuance audit and anomaly detection;
- a credential revocation and emergency containment procedure;
- clear host/root compromise assumptions.

These controls reduce risk but do not make a fully compromised issuer harmless.

## 7. Recommended logical contract (not a token schema)

Regardless of implementation, the Adapter's validated request context should represent:

- authenticated immediate caller identity;
- originating workload identity and its evidence source;
- actor/delegation chain;
- subject and task assignment reference;
- project/domain/environment boundary;
- exact receiving Adapter audience;
- canonical action and resource;
- effective scope after narrowing;
- approval reference and exact binding, when required;
- issued-at / expiry and revocation or freshness evidence;
- policy identifier/version and decision reference;
- request/correlation ID.

This is a conceptual contract. It is not an approved JWT claim set, JSON schema, token format, or wire protocol. Each field needs an authoritative source and validation rule before implementation.

## 8. Proposed acceptance tests

No tests have been executed. These extend the existing T-01…T-20 matrix and should be mapped into it before implementation.

| Test ID | Attack / condition | Expected outcome |
|---|---|---|
| IA-01 | Gateway requests exchange for task belonging to another agent | Issuer rejects unless trusted task state and delegation policy explicitly permit |
| IA-02 | Gateway alters project, role, environment, approval, or requested scope | Issuer ignores untrusted claims or rejects mismatch; no broader token issued |
| IA-03 | Valid subject token supplied by an unauthenticated or unauthorized exchange client | Issuer rejects |
| IA-04 | Gateway presents a task token whose sender binding belongs to a different workload | Issuer rejects unless an explicit, policy-approved delegation proof is validated |
| IA-05 | Issued token has wrong Adapter audience | Adapter rejects before side effect |
| IA-06 | Token is replayed by a caller other than its bound service identity | Adapter rejects |
| IA-07 | Issuer issues scope broader than task grant or Adapter capability | Policy/test harness detects scope amplification; issuance fails |
| IA-08 | Token exchange endpoint receives arbitrary claims/signing payload | No generic signing path exists; request rejected |
| IA-09 | Adapter receives unknown or unsupported decision obligation | Adapter rejects rather than silently ignoring mandatory enforcement context |
| IA-10 | AuthZEN PDP receives PEP-supplied forged subject/task attributes | PEP validation tests reject the forged context before PDP request |
| IA-11 | PDP unavailable, malformed, or indeterminate | Adapter does not execute |
| IA-12 | Approval/task revoked after Gateway decision but before Adapter side effect | Adapter revalidation stops operation |
| IA-13 | Token expires or issuer key is rotated/revoked | Adapter rejects according to documented validation and rotation policy |
| IA-14 | Proxy forwards forged client identity headers | Adapter trusts only authenticated transport identity or a separately authenticated proxy assertion |
| IA-15 | Compromised Gateway requests an otherwise valid but over-broad delegated token | Issuer's independent task/policy constraints prevent widening |
| IA-16 | Audit omits actor, subject, audience, action, resource, or issuance decision | Audit validation flags the event as incomplete |

## 9. Decision brief

| Item | Status | Rationale |
|---|---|---|
| Distinguish immediate caller from originating workload and subject | ACCEPTED DIRECTION | Required for correct delegation and audit |
| Adapter-side enforcement | ACCEPTED DIRECTION | Prevents Gateway-only authorization assumption |
| RFC 8693 | ADAPT / EVALUATE | Standard delegated token exchange; issuer policy and caller binding remain custom |
| RFC 8705 | ADAPT CANDIDATE | Service authentication and sender-constrained token option |
| AuthZEN 1.0 | REUSE CANDIDATE | PDP↔PEP API interoperability, not identity propagation |
| RFC 9700 guidance | REQUIRED DESIGN INPUT | Sender constraint, audience restriction, least privilege |
| Forward original Task Credential unchanged | REJECT AS DEFAULT | Wrong audience, replay, and ambiguous actor/delegation risks |
| Generic custom signed envelope | DEFER | Avoid creating a proprietary token protocol |
| Full combined stack (RFC 8693 + mTLS + AuthZEN) | DEFER PENDING NEED | May be over-engineered for a small first deployment |
| Minimal internal contract | OPEN | Only viable if trusted task state, secure caller binding, freshness, and lifecycle are already provided |
| Issuer trust anchor and compromise response | OPEN / BLOCKING | No design is credible without this boundary |
| Exact token claims / schema / TTL / revocation SLA | OPEN | Must follow threat and operational requirements |
| Product or technology selection | NOT APPROVED | Documentation-only evaluation |

## 10. Loop outcome and next step

### What this loop establishes

- Issuer, Adapter, and PDP responsibilities are distinct.
- RFC 8693, RFC 8705, AuthZEN, and RFC 9700 address complementary concerns, not interchangeable alternatives.
- The Issuer's authoritative task-state validation and the Adapter's independent caller/context binding are the critical unresolved trust links.
- A full standards stack is not automatically preferable to a minimal composition; complexity must be justified by deployment and interoperability requirements.

### Next loop: Issuer compromise and delegation adversarial review

Before selecting a protocol, the next loop should:
1. Model a compromised Gateway attempting to mint or obtain a broader downstream credential.
2. Model a compromised Issuer and determine what independent controls still constrain side effects.
3. Trace the sender-binding problem when an agent-bound task credential is exchanged by Gateway.
4. Define task termination, approval revocation, emergency credential revocation, and maximum staleness behavior.
5. Produce a final adversarial decision brief identifying which controls can be reused and which remain platform-specific.

No implementation, installation, prototype, benchmark, or deployment inspection is implied.

## 11. Sources

1. OpenID Foundation, Authorization API 1.0 (AuthZEN), final, 11 January 2026: https://openid.net/specs/authorization-api-1_0-final.html
2. IETF RFC 8693, OAuth 2.0 Token Exchange: https://www.rfc-editor.org/rfc/rfc8693.html
3. IETF RFC 8705, OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens: https://www.rfc-editor.org/rfc/rfc8705.html
4. IETF RFC 9700, Best Current Practice for OAuth 2.0 Security: https://www.rfc-editor.org/rfc/rfc9700.html

---

**Final status:** Reuse-first research and logical contract evaluation completed for this loop. No token format, protocol composition, issuer, or implementation selected. No tests executed, no installation/prototype/benchmark, and no Stage 0 / VPS / R0 / DailyBot runtime or trading-code changes performed.
