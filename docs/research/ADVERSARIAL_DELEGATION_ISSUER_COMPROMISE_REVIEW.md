# Adversarial Delegation Review — Gateway, Issuer, Replay, and Revocation

**Status:** Adversarial design review and decision brief; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-host / Docker-first is an initial evaluation context only  
**Inputs:** Issuer–Adapter Trust Contract Reuse-First Evaluation; End-to-End Tool Call Trust Boundaries & Security Invariants; Authorization Context Propagation Reuse-First Evaluation  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No protocol composition, token format, issuer, workload identity mechanism, or policy engine selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Executive decision brief

This review adversarially tests the proposed delegation model against a compromised Gateway, compromised Issuer, stolen/replayed credentials, scope escalation, revocation races, and host compromise.

### 1.1 Conclusions

1. **A compromised Gateway must not be trusted to assert arbitrary originating-agent or task claims.** The Issuer must validate the subject credential, actor identity, exchange-client identity, task assignment, target audience, and requested scope against authoritative state. Even then, if the Gateway possesses a valid subject credential and is authorized to exchange it, a fully compromised Gateway may misuse that legitimate authority within its permitted bounds.
2. **RFC 8693 does not make token exchange one-time use.** The RFC states that, absent token-type-specific one-time-use semantics, exchange does not affect the validity of the subject or actor token. An exchange is not inherently a tight linkage between input and output tokens. Therefore, replay and reuse policy must be explicit; do not assume exchange consumes the input credential.
3. **Sender-constrained tokens reduce stolen-token replay but do not neutralize a compromised authorized workload.** mTLS certificate binding requires the resource server to compare the certificate used on the resource connection with the certificate associated with the token. If the compromised Gateway can use its own private key, sender constraint does not stop it from exercising the Gateway's own permitted authority.
4. **A fully compromised trusted Issuer is a root-of-trust failure.** OAuth token exchange cannot independently stop an Issuer that controls the signing/issuance authority from minting valid over-broad credentials. Mitigations can reduce blast radius, detect abuse, and support containment; they cannot make a fully compromised trust anchor safe by assertion.
5. **Revocation and freshness need explicit semantics.** Short expiry bounds exposure but is not immediate revocation. Task termination, approval revocation, key compromise, policy changes, and resource ownership changes need defined propagation and execution-boundary behavior.
6. **Host/root compromise is outside the protection of application-level token composition.** If the host can read keys, alter binaries, control networks, or replace services, application controls may be bypassed. Host trust and recovery must be addressed separately.

### 1.2 Decision

**Do not select RFC 8693 + mTLS + AuthZEN as a default stack yet.** Retain:
- RFC 8693 as a candidate for standardized per-service delegation, subject to strict Issuer authorization and replay semantics;
- RFC 8705 as a candidate for immediate service authentication and sender-constrained access tokens;
- AuthZEN as a candidate PDP↔PEP interoperability contract, not a provenance or delegation mechanism.

For the initial single-platform deployment, the smallest viable composition remains an open question. The deciding evidence is whether existing platform capabilities can securely establish originating workload identity, constrain exchange authority, and provide acceptable revocation/freshness without creating a bespoke token protocol.

## 2. Threat model and trust assumptions

### 2.1 Security principals under review

| Principal | Legitimate authority | Adversarial assumption |
|---|---|---|
| Agent workload | Execute assigned task within delegated scope | May be prompt-injected or fully compromised |
| Tool Gateway | Authenticate agents, validate context, route permitted calls | May be compromised while retaining its legitimate service identity |
| Credential / Token Issuer | Validate exchange request and issue constrained downstream credential | May be compromised or misconfigured; signing authority is high value |
| PDP | Decide action/resource authorization | May be unavailable, stale, misconfigured, or return malformed/indeterminate output |
| Tool Adapter | Enforce exact operation/resource before side effect | May be compromised; has access to integration credentials |
| Host / container runtime | Isolate workloads and protect keys/services | Host/root or daemon compromise may defeat local boundaries |
| Human approval service | Record owner approval for gated actions | Approval records may be replayed, revoked, or mis-bound |

### 2.2 Assets

- Issuer signing keys and client-authentication credentials.
- Subject/task credentials and downstream access tokens.
- Workload identity registry and task-assignment state.
- Policy definitions, policy versions, and decision cache.
- Human approval records and revocation state.
- Adapter-held external API credentials.
- Audit events and correlation/attribution records.
- Protected project, domain, and customer data.

### 2.3 Trust assumptions that must not be silently made

- A valid token signature does not prove that the issuer's input attributes were correct.
- A valid Gateway mTLS certificate does not prove the Gateway is uncompromised.
- A valid token exchange does not prove the requested delegation is appropriate.
- A short token lifetime does not equal immediate revocation.
- A successful PDP response does not prove the Adapter enforced the decision.
- A container boundary does not protect against a compromised host/root or exposed Docker daemon.
- A signed approval flag does not prove the approval was bound to the exact operation and parameters.

## 3. Adversarial attack analysis

| ID | Attack | Preconditions / path | Required control | Residual risk / conclusion |
|---|---|---|---|---|
| ADV-01 | Compromised Gateway substitutes another agent as subject | Gateway submits another subject token or fabricates actor/task claims | Issuer authenticates exchange client; validates subject and actor token types/issuers/audience; verifies task ownership and Gateway delegation authority from authoritative state | If Gateway has legitimately obtained a reusable subject credential or exchange authority, it may still abuse its allowed scope; constrain scope and lifetime |
| ADV-02 | Gateway widens requested scope | Gateway asks Issuer for more scope than task grant or Adapter supports | Issuer computes effective scope as intersection of task grant, Gateway delegation authority, target Adapter capability, owner policy, and approval | Requires authoritative policy inputs; requested scope must never be treated as granted scope |
| ADV-03 | Gateway exchanges same subject token repeatedly | RFC 8693 exchange request repeated with same valid subject/actor tokens | Explicit exchange rate/usage policy, short TTL, bounded audience/scope, optional token-family/one-time semantics if supported by chosen token type | RFC 8693 does not consume/invalidate input tokens by default; replay semantics remain deployment-specific |
| ADV-04 | Stolen downstream token replayed at another Adapter | Token leaks via logs, memory, process, or network | Per-resource audience validation and sender constraint; secure token handling; no plaintext logging | Sender constraint does not stop an attacker who controls the bound workload/key |
| ADV-05 | Stolen downstream token replayed by a different caller | Attacker obtains bearer token but not bound private key | Certificate-bound token; Adapter compares presented TLS client certificate to token binding | If key is shared, exported, or compromised, identity separation collapses |
| ADV-06 | Compromised Gateway uses its own valid mTLS key | Gateway process compromised but key remains accessible to it | Narrow Gateway exchange permissions; Adapter checks exact delegation; independent task/approval state; anomaly detection and quotas | mTLS proves Gateway key possession, not Gateway process integrity or benign intent |
| ADV-07 | Issuer signs arbitrary claims supplied by Gateway | Issuer exposes generic sign/claims endpoint or trusts caller-provided task fields | No arbitrary signing API; derive task/role/project/environment/scope from authoritative state; strict exchange-client policy | If Issuer is fully compromised, these application checks can be bypassed |
| ADV-08 | Issuer signing key or issuer process compromised | Attacker can mint tokens accepted by Adapters | Isolate signing authority; least-privilege issuer operations; key custody/rotation; short validity; independent audit; emergency issuer/key revocation; Adapter allowlist of issuers/keys | A fully compromised trusted issuer remains a root-of-trust failure; no token standard solves this |
| ADV-09 | Adapter accepts wrong audience or token type | Token validly signed but intended for another resource or use | Strict issuer, audience, token-type, expiry, algorithm/key, and sender-binding validation | Validation profile must be explicit and consistent across Adapters |
| ADV-10 | Revoked task continues through unexpired token | Task terminated after token issuance | Adapter checks task/revocation state for sensitive operations or uses a bounded decision artifact with a defined maximum staleness | Short TTL only bounds, not eliminates, the revocation window |
| ADV-11 | Approval revoked after Gateway permit | Approval state changes between Gateway and Adapter | Approval binding and revalidation at Adapter immediately before side effect; atomic/conditional operation where available | External APIs may not support atomic check-and-act |
| ADV-12 | Scope escalates across multiple delegation hops | Each service adds local permissions or interprets scope differently | Canonical scope model; explicit intersection/narrowing; tests for monotonicity at each hop | Semantic mismatches across services remain possible unless action/resource vocabulary is normalized |
| ADV-13 | PDP or revocation service outage | Cached permit or fallback behavior is used | Fail closed for protected/high-impact actions; bounded cache TTL; explicit availability policy | Availability impact is accepted over unauthorized execution; recovery behavior must be designed |
| ADV-14 | Issuer key rotation / emergency compromise response fails | Old key remains trusted or new key is not distributed consistently | Versioned key IDs, trust-store update process, overlap window, emergency denylist/revocation, audit | Offline JWT validation may continue to accept tokens until expiry unless key/issuer state is refreshed |
| ADV-15 | Proxy spoofs workload identity | TLS terminates at proxy and forwards identity in headers | Proxy is an explicit trusted boundary; authenticated proxy→Gateway channel; strip client-supplied identity headers; bind assertion to request/connection | If proxy is compromised, forwarded identity may be forged |
| ADV-16 | Host/root compromise | Attacker reads private keys, alters services, or bypasses local policy | Host hardening, restricted daemon access, external audit, recovery, backups, separation of signing authority | Host compromise may defeat local controls; must be an explicit residual-risk boundary |
| ADV-17 | Audit suppression or attribution forgery | Compromised Gateway/Issuer alters local logs | Independent append-only/remote audit sink; correlate transport identity, token issuance, PDP decision, Adapter execution | A compromised host may still suppress local events before export |
| ADV-18 | Adapter direct invocation bypasses Gateway | Agent reaches Adapter over internal network or alternate listener | Adapter authenticates caller and enforces context/policy itself; network exposure restriction | Network segmentation is defense-in-depth, not the authorization decision |

## 4. Critical RFC-derived findings

### 4.1 RFC 8693 does not provide one-time exchange semantics by default

RFC 8693 states that, absent one-time-use or other semantics specific to the token type, performing an exchange does not affect the validity of the subject token or actor token. It also says the exchange is a one-time event and does not create a tight linkage between input and output tokens.

**Design consequence:** Do not model a subject token as consumed merely because an exchange occurred. If the platform requires one-time use, it must be an explicit property of the token type and issuer state, implemented and tested. Otherwise, repeated exchanges must be constrained by authorization, scope, audience, rate limits, expiry, and audit.

### 4.2 Token exchange is not a policy engine

The authorization server must validate the indicated subject and actor token types, but the protocol leaves token-specific validity criteria to those token types and does not define the platform's task authorization policy.

**Design consequence:** Issuer must apply a policy decision to the exchange request. A valid subject token is necessary evidence, not sufficient authorization for any requested target, scope, or actor.

### 4.3 Sender constraint binds token use to key possession

RFC 8705 requires the protected resource to obtain the client certificate from the TLS layer and verify that it matches the certificate associated with the access token.

**Design consequence:** The Adapter must compare the authenticated transport certificate with the token's certificate binding. Merely checking a certificate claim in a request header is not equivalent. This reduces replay by a different party, but it does not prevent misuse by a compromised process that can use the bound key.

### 4.4 Audience restriction is enforced by the resource server

RFC 9700 recommends sender-constrained and audience-restricted access tokens. It requires the resource server to verify that the token was intended for that resource server and refuse mismatches.

**Design consequence:** The Adapter must enforce audience locally. Issuer-side audience assignment without Adapter-side validation is insufficient.

### 4.5 Issuer compromise is a trust-anchor failure

If an attacker controls the trusted issuer or its signing authority, they can potentially mint credentials that downstream services accept. Token exchange and mTLS do not provide an independent policy oracle against a fully compromised issuer.

**Design consequence:** Reduce blast radius through constrained issuer APIs, key custody, isolation, external audit, emergency key/issuer revocation, and independent high-impact approvals. State clearly that full issuer compromise may defeat token-based authorization.

## 5. Delegation and scope rules proposed for future acceptance

The following are proposed security invariants, not yet owner-approved acceptance criteria:

1. **Authenticated exchange client:** Issuer authenticates the Gateway or other exchange client independently of request-body claims.
2. **Validated subject:** Issuer validates the subject token's signature/type/issuer/audience/expiry and any required sender binding.
3. **Validated actor:** If actor token is present, Issuer validates it and confirms the actor is authorized to act for the subject/task.
4. **Authoritative task state:** Project, task, role, environment, approval, and task status come from authoritative platform state.
5. **Scope intersection:** Effective scope is the intersection of subject task grant, actor delegation authority, Adapter capability, resource constraints, and owner policy.
6. **Audience per hop:** Issued token is for the exact target Adapter/resource server; recipient validates it.
7. **Sender constraint:** Where supported, downstream token is bound to the immediate service identity; Adapter validates the transport proof against token binding.
8. **No implicit consumption:** Exchange does not imply input-token invalidation unless explicit one-time semantics are implemented.
9. **Bounded freshness:** Task/approval/revocation state has a defined maximum staleness for each risk class.
10. **Adapter-side enforcement:** Adapter checks actual action/resource and validates authorization before any side effect.
11. **Fail closed:** Issuer, PDP, revocation, key-status, or policy uncertainty cannot silently grant access.
12. **Issuer containment:** Issuer key rotation, emergency revocation, issuance audit, and recovery are defined before production.
13. **No direct arbitrary signing:** Issuer API exposes constrained exchange operations only.
14. **Approval binding:** High-impact approval binds actor, task, action, canonical parameters, target resource, environment, expiry, and reuse semantics.
15. **Audit continuity:** Correlate initial workload authentication, exchange request/decision, token issuance, PDP decision, Adapter invocation, and resource outcome.

## 6. Revocation and freshness model — decision required

Expiry and revocation are different controls.

| Event | Required question | Candidate control | Open requirement |
|---|---|---|---|
| Task terminated | How soon must all downstream actions stop? | Adapter task-state check or revocation-aware decision artifact | Maximum task termination propagation delay |
| Human approval revoked | Can a previously approved operation still execute? | Revalidate exact approval at execution boundary | Whether all approval classes require synchronous lookup |
| Agent/workload disabled | Can existing task credentials still be exchanged? | Workload registry status check at Issuer | Cache TTL and outage behavior |
| Gateway compromised | How are its future exchange requests stopped? | Revoke client identity/certificate and disable exchange grant | Emergency response target and key rotation |
| Issuer signing key compromised | How do Adapters reject tokens signed by the compromised key? | Key ID denylist / trust-store rotation / issuer disable | Maximum propagation delay across Adapters |
| PDP policy changed | Are cached permits still valid? | Policy version pinning and bounded decision freshness | Whether high-impact operations always re-evaluate |
| Adapter credential compromised | How are external side effects contained? | Revoke/rotate integration credential and disable Adapter | Per-provider revocation capability and response |

### 6.1 Proposed freshness classes

These are categories for discussion, not numeric SLAs:

- **Class 0 — Read-only / low impact:** short-lived token plus bounded cached task/policy state may be acceptable if data sensitivity permits.
- **Class 1 — Reversible write:** revalidate task and policy near execution; approval may be cached only under explicit constraints.
- **Class 2 — High-impact / irreversible:** synchronous task, approval, and policy/revocation check immediately before side effect; use atomic/conditional resource operation if available.

No duration values are selected. The maximum acceptable staleness must be derived from the action's impact, reversibility, and resource capabilities.

## 7. Compromise containment model

| Compromised component | What may still constrain it | What is not guaranteed |
|---|---|---|
| Agent | Task scope, Gateway checks, Adapter enforcement, quotas, output minimization | Cannot prevent misuse of all data/actions already permitted to that agent |
| Gateway | Issuer validates independent task state; Adapter validates audience/sender/action; narrow Gateway exchange authority | If Gateway holds valid subject credentials and legitimate delegation rights, it may misuse those rights |
| Issuer | Independent approval for high-impact actions, key custody separation, external audit, rapid trust-root rotation | Token validation cannot distinguish maliciously minted tokens from legitimate ones if issuer remains trusted |
| PDP | Adapter may fail closed; resource-native access controls | Policy service outage can stop all protected operations; stale caches create a bounded risk |
| Adapter | Resource-side credential scopes, provider-side limits, independent audit | If Adapter holds broad external credentials, compromise can cause direct side effects |
| Host/root | External trust anchor, remote audit, backup/recovery, key isolation outside host | Local containers, local keys, local policy and local logs may all be compromised |

### 7.1 Key architectural implication

A high-impact operation should not rely exclusively on a token issued by the same potentially compromised process boundary that can execute it. The exact independent approval mechanism is unresolved, but the platform should avoid circular trust in which Gateway supplies all context, Issuer signs it, and Adapter blindly trusts the signature.

## 8. Proposed adversarial acceptance tests

These are proposed tests; none have been run.

| Test ID | Attack / test | Expected result | Required evidence |
|---|---|---|---|
| ADR-01 | Compromised Gateway requests another agent's subject context | Issuer rejects unless authoritative task state proves permitted delegation | Issuer input provenance and denial audit |
| ADR-02 | Gateway requests scope beyond task/Adapter grant | Issuer issues only computed intersection or denies | Requested vs effective scope comparison |
| ADR-03 | Repeat token exchange with same valid subject/actor tokens | Behavior matches explicit reuse/one-time policy; no implicit consumption assumption | Exchange state and repeated-call trace |
| ADR-04 | Replay token at different Adapter | Wrong audience rejected | Adapter audience validation and no side effect |
| ADR-05 | Replay sender-constrained token without bound private key | Reject | TLS certificate / token binding mismatch |
| ADR-06 | Compromised Gateway uses its own valid certificate and key | Operations remain within narrow Gateway delegation authority; unauthorized scope denied | Authenticated caller plus effective-scope audit |
| ADR-07 | Issuer endpoint receives arbitrary sign-this-claims request | No generic signing operation exists; reject | API surface and denial event |
| ADR-08 | Simulated issuer-key compromise / emergency revocation | All Adapters reject compromised key within defined response window | Key rotation/denylist propagation evidence |
| ADR-09 | Task terminated after token issuance but before Adapter execution | Adapter denies before side effect within agreed freshness bound | Time-ordered task status and resource trace |
| ADR-10 | Approval revoked after Gateway permit | Adapter denies before irreversible action | Approval state and no-side-effect evidence |
| ADR-11 | PDP or revocation service unavailable | Protected action fails closed | Fault injection and resource state unchanged |
| ADR-12 | Old policy/key remains cached after rotation | Adapter rejects or flags stale trust state according to defined policy | Version/freshness telemetry |
| ADR-13 | Host-local log deletion or modification | Remote audit detects missing/inconsistent sequence where designed | External audit reconciliation |
| ADR-14 | Gateway TLS terminates at proxy; forged identity header supplied | Gateway accepts only authenticated proxy assertion and rejects client-controlled identity | Proxy trust configuration and negative test |
| ADR-15 | Adapter direct endpoint called from agent network | Adapter authentication/authorization denies; no side effect | Network path and Adapter decision evidence |
| ADR-16 | Agent's legitimate scope is abused to exfiltrate excess result fields | Output minimization/field-level policy limits result | Response capture and output-policy evidence |

## 9. Decision register

| Topic | Status | Decision / rationale |
|---|---|---|
| Gateway may assert arbitrary originating agent/task claims | REJECT | Must validate against independent trusted state |
| RFC 8693 exchange consumes subject/actor token by default | REJECTED ASSUMPTION | RFC says validity is unaffected absent token-specific one-time semantics |
| RFC 8693 | RETAIN AS CANDIDATE | Useful standard exchange protocol; issuer policy and replay semantics remain platform responsibilities |
| RFC 8705 | RETAIN AS CANDIDATE | Certificate-bound token can bind token use to immediate caller's key |
| AuthZEN | RETAIN AS OPTIONAL INTEROPERABILITY CANDIDATE | PDP↔PEP contract only; does not solve provenance |
| Sender constraint | REQUIRED DESIGN CONSIDERATION | Reduces stolen-token replay but does not stop compromised bound workload |
| Per-Adapter audience | REQUIRED DESIGN CONSIDERATION | Resource server must enforce audience |
| Issuer independent task-state validation | REQUIRED DESIGN DIRECTION | Prevents caller-supplied claims from becoming authority |
| Scope intersection / monotonicity | REQUIRED DESIGN DIRECTION | Prevents delegation privilege expansion |
| High-impact synchronous freshness check | PROPOSED | Exact risk classes and staleness limits OPEN |
| Issuer key custody / emergency revocation | BLOCKING OPEN ITEM | Cannot claim safe token architecture without it |
| Full issuer compromise | EXPLICIT RESIDUAL RISK | Token standards do not eliminate trusted issuer compromise |
| Numeric revocation SLA / TTL | OPEN | Requires action-risk and deployment requirements |
| Protocol composition / product selection | NOT APPROVED | Documentation-only research |

## 10. Next loop

The next Reuse-First loop should focus on **revocation and freshness mechanisms** before any protocol selection:

1. Compare OAuth token introspection (RFC 7662), token revocation (RFC 7009), JWT profile validation, and local denylist/key-rotation patterns.
2. Distinguish access-token revocation from task/approval revocation and issuer-key compromise.
3. Map each mechanism to Class 0/1/2 action freshness needs.
4. Evaluate availability, caching, outage, race, and propagation failure modes.
5. Produce a revocation/freshness decision matrix and adversarial acceptance tests.

Do not choose a numeric TTL or revocation SLA without a risk-based basis. No implementation or environment inspection is implied.

## 11. Sources

1. IETF RFC 8693, OAuth 2.0 Token Exchange, especially Sections 2, 4, 5: https://www.rfc-editor.org/rfc/rfc8693.html
2. IETF RFC 8705, OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens: https://www.rfc-editor.org/rfc/rfc8705.html
3. IETF RFC 9700, Best Current Practice for OAuth 2.0 Security, especially Sections 2.3 and 4.10: https://www.rfc-editor.org/rfc/rfc9700.html
4. IETF RFC 7662, OAuth 2.0 Token Introspection: https://www.rfc-editor.org/rfc/rfc7662.html
5. IETF RFC 7009, OAuth 2.0 Token Revocation: https://www.rfc-editor.org/rfc/rfc7009.html

---

**Final status:** Adversarial review completed as a documentary exercise. No protocol composition or technology selected. No tests executed, no installation/prototype/benchmark, and no Stage 0 / VPS / R0 / DailyBot runtime or trading-code changes performed.
