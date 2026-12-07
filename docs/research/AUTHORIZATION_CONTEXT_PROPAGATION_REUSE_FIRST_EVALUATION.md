# Authorization Context Propagation — Reuse-First Evaluation

**Status:** Research / candidate evaluation; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-VPS / Docker-first initial deployment  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology decision:** OPEN — no protocol or token format approved  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

## 1. Purpose

Evaluate how a trusted authorization context should travel from the Tool Gateway to downstream Tool Adapters and Memory Access without:
- losing the identity of the originating agent/workload;
- confusing the Gateway's service identity with the agent's identity;
- allowing caller-supplied claims to become trusted;
- allowing a credential for one service to be replayed at another;
- silently widening privileges during delegation;
- turning a signed token into a general-purpose bearer capability.

This evaluation follows the previous architecture decisions:
- Workload Authentication and Task Credential are distinct.
- Tool Gateway is the agent-facing ingress and PEP.
- Tool Adapters and Memory Access are candidate downstream PEPs.
- One authoritative policy contract is preferred; enforcement occurs at protected boundaries.
- No implementation or technology is approved.

## 2. Problem statement

A request begins at an authenticated agent and passes through one or more platform services:

Agent → Tool Gateway → Tool Adapter → external tool

Agent → Tool Gateway → Memory Access → protected data store

At each hop, the receiving service needs to know:
1. Which service is calling this hop?
2. Which original workload initiated the task?
3. Which project/task/role/environment context applies?
4. Which action and resource are being requested?
5. Which policy/approval decision applies to this exact operation?
6. Is the presented context authentic, intended for this service, fresh, and not revoked/replayed?

These are related but separate facts. The downstream service must authenticate the immediate caller and validate the delegated task context. It must not infer the original agent identity from a caller-controlled header.

## 3. Identity and context vocabulary

| Element | Meaning | Trust source |
|---|---|---|
| Calling service identity | Immediate platform service making this network call (e.g. Tool Gateway) | Service-to-service authentication (candidate: mTLS) |
| Originating workload identity | Agent workload that initiated the user/task request | Previously authenticated ingress identity, propagated through trusted platform context |
| Task context | Project, task, role, environment, task status, coarse scopes | Platform task/assignment registry and validated Task Credential |
| Target service | Exact receiving service / audience | Platform service registry and receiving service configuration |
| Action/resource | Exact requested operation and target object | Canonicalized by PEP from request and server-side resource ownership |
| Authorization decision | Allow / Deny / Require Approval plus obligations | Authoritative policy decision function |
| Approval evidence | Human approval bound to an exact action, parameters, target, task and expiry | Approval service / owner-controlled record |

**Important:** Service identity is not delegated user/workload identity. Gateway may call Memory Access as itself while carrying validated context that Agent A initiated the task. Memory Access must retain both facts.

## 4. Reuse-first discovery

### 4.1 OpenID AuthZEN Authorization API 1.0

**Source:** OpenID Foundation, Authorization API 1.0, published 11 January 2026.  
https://openid.net/specs/authorization-api-1_0.html

The standard defines a common API by which PEPs communicate authorization requests to PDPs. It standardizes request/decision exchange without requiring either side to know the other's internal policy implementation.

Relevant characteristics:
- The PEP sends Subject, Resource, Action, and Context information.
- The PDP returns an authorization decision (true/false) and may return additional context/obligations.
- The PEP remains responsible for enforcing the decision.
- The HTTPS binding is defined.
- The PDP should authenticate the PEP.
- The PEP-PDP connection needs integrity and confidentiality protection.
- The standard explicitly assumes the PDP trusts the PEP to send correct attributes.
- Policy language, architecture, and state management are outside the specification.
- A PDP may sign its decision response, but signed responses are optional in the specification.

**Evaluation:** AuthZEN is a useful candidate for standardizing PDP↔PEP decision exchange if multiple PEPs or policy engines/providers emerge. It does not define how Gateway securely propagates the original agent's identity or task context to Tool Adapter / Memory Access. It is not a token propagation standard and does not authenticate the originating agent.

**Reuse outcome:** REUSE AS A FUTURE INTEROPERABILITY CANDIDATE; not required for the first single-platform policy contract unless multi-PEP interoperability justifies it.

### 4.2 OAuth 2.0 Token Exchange — RFC 8693

**Source:** IETF RFC 8693, January 2020.  
https://www.rfc-editor.org/rfc/rfc8693.html

RFC 8693 defines an STS-style protocol for exchanging one security token for another. It includes:
- `subject_token`: identity on whose behalf the request is made;
- optional `actor_token`: identity of the acting party;
- `audience` / `resource`: intended target service;
- `scope`: requested rights at that target;
- `requested_token_type`: requested output token type.

The RFC explicitly distinguishes:
- **Delegation:** actor A acts on behalf of subject B while remaining a distinct identity.
- **Impersonation:** actor A is treated as subject B within the granted context.

The RFC notes that token exchange itself does not establish a general deployment trust model. Validation, allowed delegation, token contents, sender-constraining, and revocation propagation depend on deployment-specific policy and profiles. A compromised token can be exchanged into further tokens if the STS permits unauthenticated or insufficiently authorized callers.

**Evaluation:** Token Exchange is a strong standards-based candidate if the platform needs a service (Gateway) to obtain a narrowly scoped downstream credential for a specific Tool Adapter or Memory Access service. Delegation semantics are preferable to impersonation for this architecture because the downstream audit should preserve both the originating agent/task and the acting platform service.

However, adopting RFC 8693 is not a substitute for defining:
- which Gateway identity may exchange which input context;
- which task/project scopes can be delegated;
- which target audiences are permitted;
- whether scopes can only narrow;
- how approval and revocation state propagate;
- how the resulting token is sender-constrained;
- how the resource server validates the actor/subject chain.

**Reuse outcome:** ADAPT / EVALUATE if a standard STS interaction is justified. Do not introduce an STS solely to create one extra internal token hop.

### 4.3 OAuth mTLS — RFC 8705

**Source:** IETF RFC 8705, February 2020.  
https://www.rfc-editor.org/rfc/rfc8705.html

RFC 8705 defines OAuth client authentication using X.509 client certificates and certificate-bound access tokens. A protected resource validates that the certificate on the current mutually authenticated TLS connection matches the certificate to which the token is bound.

Relevant characteristics:
- The service/client proves possession of the private key associated with its certificate.
- The access token can be bound to the certificate using a certificate thumbprint.
- The protected resource checks that the current TLS client certificate matches the token binding.
- Client authentication and certificate-bound access-token semantics are distinct but complementary.

**Evaluation:** This is a strong candidate for authenticating the immediate service-to-service caller and binding a downstream access token to that service's certificate. It does not, by itself, preserve or prove the original agent/task delegation context. That context must be represented and validated separately.

**Reuse outcome:** ADAPT as a service identity / sender-constraining option if mTLS is selected for internal service authentication. Do not mistake mTLS service identity for task authorization.

### 4.4 DPoP — RFC 9449

**Source:** IETF RFC 9449, September 2023.  
https://www.rfc-editor.org/rfc/rfc9449.html

DPoP is an application-level proof-of-possession mechanism. A client signs a proof JWT using a private key. The proof is bound to the HTTP method and target URI, includes a timestamp and unique identifier, and can include a hash of the access token. The protected resource checks that the proof key matches the key bound to the token.

Important limitations:
- DPoP is not itself a client authentication method.
- It does not directly ensure request body or general header integrity.
- A stolen DPoP proof can be replayed at the same endpoint during its validity window unless the server applies replay controls such as tracking `jti`.
- If attacker code runs in the client's execution context, it may be able to create new proofs even without exporting the key.

**Evaluation:** DPoP is useful in some OAuth client environments, but it does not automatically solve service identity or trusted task-context propagation. For a platform-controlled internal service mesh, mTLS may be operationally more natural if service certificates and keys can be managed safely. DPoP should not be added merely because the platform uses JWTs.

**Reuse outcome:** DEFER unless the platform has a concrete need for application-layer proof-of-possession independent of TLS client authentication.

### 4.5 RFC 9700 OAuth Security Best Current Practice

**Source:** IETF RFC 9700.  
https://www.rfc-editor.org/rfc/rfc9700.html

RFC 9700 recommends sender-constrained access tokens (such as mTLS or DPoP) and audience restriction to reduce misuse of stolen tokens. It also recommends restricting token privileges to the minimum required for the use case.

**Evaluation:** This reinforces the design requirement that downstream credentials be narrow, audience-specific, and sender-constrained where feasible. It does not mandate OAuth for a platform that does not otherwise need the OAuth framework.

## 5. Options for downstream authorization context

### Option A — Forward the original Task Credential unchanged

Gateway forwards the agent's original Task Credential to Tool Adapter / Memory Access.

**Advantages**
- Simple propagation; no extra token issuer/exchange flow.
- Original subject and task context remain visible.

**Risks**
- The token may have been intended only for Gateway and therefore have the wrong audience.
- It may be replayed at multiple downstream services if audience is broad.
- Downstream services must validate the original workload binding and current authorization context.
- Gateway's service identity and delegation role are not explicitly represented unless separately authenticated.
- Broad forwarding increases token exposure and makes least privilege harder.

**Assessment:** REJECT as a default pattern. It may be acceptable only if the credential is explicitly multi-audience, sender-constrained, and intended for each receiving service, but that weakens isolation and should be avoided.

### Option B — Pass original Task Credential plus authenticated Gateway identity

Gateway calls a downstream service over mTLS and forwards the original task context.

**Advantages**
- Separates immediate caller service identity from originating agent/task.
- No second signed token or token exchange protocol.
- Service-to-service mTLS authenticates Gateway; Task Credential represents task context.

**Risks**
- Original credential still needs a downstream-compatible audience and sender-binding model.
- If token was bound to agent's certificate/key, Gateway cannot present it as if it were the agent unless the binding is designed for delegation.
- Forwarding a bearer credential increases exposure and replay surface.
- Downstream service must distinguish Gateway as actor and agent as subject.

**Assessment:** Candidate for a small deployment only if the credential format explicitly supports delegated context, audience and actor semantics. Otherwise it creates ambiguous token ownership.

### Option C — Gateway obtains a downstream audience-specific delegated token (RFC 8693 style)

Gateway authenticates to an STS/Issuer as itself and presents the validated originating Task Credential as subject context. Issuer issues a short-lived token specifically for Tool Adapter or Memory Access, with explicit actor and subject/delegation semantics and narrower scopes.

**Advantages**
- Per-service audience restriction.
- Downstream token can be narrower than the original task credential.
- Explicit distinction between actor (Gateway) and subject (originating workload/task).
- Token lifetime and permissions can be bounded independently per hop.
- Fits a standard token exchange protocol if the platform needs one.

**Risks**
- Adds an Issuer/STS interaction and operational complexity.
- Incorrect exchange policy can become a privilege-escalation oracle.
- Revocation propagation and token exchange chain semantics must be designed.
- It does not remove the need for mTLS or another service authentication mechanism.
- Token exchange does not automatically enforce least privilege; the Issuer must do so.

**Assessment:** Strongest standards-based candidate for future multi-service delegation, but likely more machinery than the first single-VPS implementation needs unless service boundaries are numerous or independently deployed.

### Option D — Custom signed authorization envelope

Gateway creates a signed object containing actor, subject, task, action/resource, audience, expiry, policy version, approval reference, and request identifier. Downstream PEP verifies the signature and its exact binding.

**Advantages**
- Can be tailored to the platform's domain/task model.
- Avoids full OAuth STS protocol if only internal delegation is needed.
- Can bind the authorization result to a specific action and resource.

**Risks**
- Custom security protocol and claim semantics must be designed, reviewed, versioned, and maintained.
- Easy to omit token-type separation, audience checks, actor chain, canonicalization, replay protection, or key rotation.
- Risk of becoming a general bearer capability.
- Signature proves issuer integrity, not truth of every claim unless Issuer derives claims from trusted state.
- A signed Allow decision can become stale if task, approval, revocation, resource ownership, or policy changes.

**Assessment:** DEFER / avoid until standard alternatives are shown to be unsuitable. A custom envelope is not inherently simpler or safer than RFC 8693.

## 6. Comparative matrix

| Criterion | A: Forward original credential | B: Original + mTLS Gateway | C: RFC 8693 downstream token | D: Custom signed envelope |
|---|---|---|---|---|
| Immediate service identity | Must be separately authenticated | mTLS | mTLS + exchange client auth | Must be separately authenticated |
| Originating agent/task context | Original token | Original token | Subject/delegation claims | Custom claims |
| Gateway actor identity | Not explicit by default | mTLS service identity | Explicit actor semantics | Custom actor field |
| Per-service audience | Requires original token design | Requires original token design | Native exchange parameter | Custom |
| Privilege narrowing | Difficult if token is broad | Difficult if token is broad | Explicitly policy-controlled | Custom logic |
| Standards reuse | Low | mTLS standard | High | Low |
| Operational complexity | Low initially, higher risk | Moderate | Higher | Hidden long-term complexity |
| Custom protocol risk | Medium | Medium | Lower protocol invention, deployment policy remains custom | High |
| Current recommendation | Reject as default | Candidate | Candidate for future | Defer |

## 7. Recommended logical contract (not a token schema)

Regardless of mechanism, the receiving PEP should be able to establish the following logical facts:

- `actor_service`: authenticated immediate caller (e.g. Tool Gateway).
- `originating_workload`: original authenticated agent/workload.
- `project_id`, `task_id`: trusted task context.
- `role`, `environment`: platform-resolved authorization attributes.
- `audience`: exactly the receiving service.
- `action`, `resource`: canonical operation and target being requested.
- `policy_version`: authoritative policy version used.
- `approval_reference`: exact approval record if required.
- `issued_at`, `expires_at`: bounded validity.
- `request_id`: correlation and audit identifier.
- `delegation_chain`: explicit actor/subject chain if multiple services act on behalf of one another.

This is a conceptual contract, not an approved claim schema. Do not accept these values merely because they appear in a signed object: the issuer must derive or validate them from trusted state, and the receiving PEP must verify the token's issuer, type, audience, expiry, revocation and sender binding.

## 8. Required security invariants

1. **Separate actor and subject:** The immediate calling service and originating workload remain distinct in authorization and audit.
2. **Audience per hop:** A downstream credential is valid only for the exact receiving service, not a broad platform audience.
3. **Scope monotonicity:** Delegation can only preserve or reduce the rights available to the original task; it cannot add privileges.
4. **Action/resource binding:** High-risk authorization evidence is bound to canonical action, target, parameters, task, environment and expiry.
5. **Issuer derives claims:** Agent-supplied claims cannot create or elevate task, project, role, environment, scope, or approval.
6. **Sender constraint:** Downstream token is bound to the authenticated immediate caller where feasible (e.g. certificate-bound token); bearer-only use is not silently treated as equivalent.
7. **No arbitrary signing:** Issuer/STS offers constrained exchange, not a generic sign-this-payload endpoint.
8. **Freshness:** High-risk decisions re-check task status, revocation, approval, and relevant resource ownership before execution.
9. **Fail closed:** Invalid or unavailable trust/decision state denies protected operations.
10. **Audit continuity:** Every hop records actor, subject, audience, action/resource, decision, policy version, approval reference, and request ID without logging secrets.
11. **No privilege amplification:** A downstream service identity cannot be used to access resources beyond the delegated task context.
12. **No impersonation by default:** Delegation is preferred; impersonation semantics require explicit justification and approval.

## 9. Adversarial review

### Challenge 1 — A signed token proves the claims are true

**Rejected.** A signature proves the token was signed by a trusted key and has not been modified. It does not prove that the issuer derived the claims correctly. If the issuer signs untrusted agent input, it can sign a perfectly valid but false authorization context.

### Challenge 2 — mTLS means downstream knows which agent initiated the task

**Rejected.** mTLS authenticates the immediate TLS peer. If Gateway calls Memory Access, Memory Access sees Gateway's service identity. The originating agent/task must be propagated separately and validated.

### Challenge 3 — AuthZEN solves context propagation

**Rejected.** AuthZEN standardizes PEP↔PDP authorization request/decision communication. It assumes the PDP trusts the PEP's supplied attributes and does not define a credential or delegation chain for Gateway→Tool Adapter.

### Challenge 4 — RFC 8693 automatically prevents privilege escalation

**Rejected.** Token Exchange defines a protocol and delegation/impersonation semantics. The authorization server's policy determines whether the requested exchange is allowed and what token is issued. A permissive STS can amplify privileges.

### Challenge 5 — A downstream token can be reused by every internal service

**Rejected.** Broad multi-audience tokens expand the replay surface. Prefer one audience per protected service and only the minimum required scope.

### Challenge 6 — DPoP makes request content immutable

**Rejected.** RFC 9449 binds proof to HTTP method and target URI and binds the access token, but does not directly cover request body or general headers. TLS or a separately designed request-integrity mechanism remains necessary.

### Challenge 7 — A policy decision remains valid until token expiry

**Rejected for high-risk actions.** Task termination, approval revocation, resource ownership changes, or policy changes can invalidate a previously valid decision. Define bounded staleness and revalidation.

## 10. Decision brief

| Topic | Status |
|---|---|
| Separate immediate actor service identity from originating workload/task | ACCEPTED DIRECTION |
| AuthZEN | REUSE CANDIDATE for PDP↔PEP API interoperability; not context propagation |
| RFC 8693 Token Exchange | ADAPT / EVALUATE for per-service delegated credentials |
| RFC 8705 mTLS certificate-bound token | ADAPT candidate for service identity + sender binding |
| DPoP | DEFER unless application-layer proof-of-possession need is established |
| Forward original Task Credential unchanged | REJECT as default pattern |
| Custom signed authorization envelope | DEFER; avoid custom protocol without necessity |
| Delegation vs impersonation | Delegation preferred; impersonation requires explicit justification |
| Per-hop audience restriction | REQUIRED design invariant |
| Scope monotonicity | REQUIRED design invariant |
| Exact claim schema / token format | OPEN |
| Concrete issuer/STS | OPEN |
| Revocation propagation / freshness bounds | OPEN |
| Approval evidence propagation | OPEN |
| Implementation / prototype / benchmark | NOT AUTHORIZED |

## 11. Reuse-first next loop

Before selecting RFC 8693 or any custom envelope, conduct an adversarial review of the proposed logical contract:
1. Can a compromised Gateway forge or widen the subject/task context?
2. Can a downstream service confuse Gateway's actor identity with the originating agent?
3. Can the same credential be replayed at another service or for another action?
4. Can scope accidentally widen during multiple delegation hops?
5. How are approval revocation, task termination, and emergency credential revocation propagated?
6. Does the simplest safe design require a full STS, or can one constrained issuer operation satisfy the current single-host needs?

Only after that review should the platform make a decision about token exchange vs a smaller internal contract.

## 12. Sources

1. OpenID Foundation, Authorization API 1.0 (AuthZEN), published 11 January 2026: https://openid.net/specs/authorization-api-1_0.html
2. IETF RFC 8693, OAuth 2.0 Token Exchange: https://www.rfc-editor.org/rfc/rfc8693.html
3. IETF RFC 8705, OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens: https://www.rfc-editor.org/rfc/rfc8705.html
4. IETF RFC 9449, OAuth 2.0 Demonstrating Proof of Possession (DPoP): https://www.rfc-editor.org/rfc/rfc9449.html
5. IETF RFC 9700, Best Current Practice for OAuth 2.0 Security: https://www.rfc-editor.org/rfc/rfc9700.html

---
**Final status:** Research and candidate evaluation only. No token format, protocol, issuer, or implementation selected. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes performed.
