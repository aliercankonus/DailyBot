# End-to-End Tool Call — Trust-Boundary Sequence & Security Invariants

**Status:** Logical architecture model and test-traceability proposal; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-host / Docker-first is an initial evaluation context, not a verified deployment fact  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology state:** No identity mechanism, token format, policy engine, issuer, or enforcement product selected  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, deployment inspection, VPS, R0, DailyBot runtime, or trading-code changes.

---

## 1. Purpose

Define one logical end-to-end tool call and make the trust boundaries explicit. The model separates:

1. the authenticated immediate caller;
2. the originating human / agent / task context;
3. the authorization decision for the exact requested operation;
4. the component that enforces that decision;
5. the audit evidence needed to reconstruct the action.

This document is a design artifact. It does not assert that these components exist in the current DailyBot deployment or that the sequence has been implemented or tested.

## 2. Scope and assumptions

### 2.1 Logical actors

| Actor | Responsibility | Trust treatment |
|---|---|---|
| Human owner / requester | Defines request and approves gated actions | Trusted only through an authenticated control-plane interaction and recorded approval |
| Orchestrator / Task Authority | Creates task assignment and permitted scope | High-trust authority; compromise can mint misleading task context |
| Agent workload | Performs delegated reasoning and requests tools | Untrusted execution environment; assume prompt injection or workload compromise is possible |
| Credential / Context Issuer | Issues a short-lived, constrained context artifact from authoritative task state | High-value principal; must not become an arbitrary signing oracle |
| Tool Gateway | Validates inbound request and applies a PEP decision before routing | Security boundary, but not the only boundary |
| Policy Decision Point (PDP) | Evaluates principal, actor, task, action, resource, environment, approval, and policy | Decision authority; failure must not grant access |
| Tool Adapter | Performs a specific integration operation | Must authenticate its caller and enforce the permitted operation before execution |
| Protected Resource | Data store or external system holding the target resource | Must retain resource-side controls where technically possible |
| Audit Service / Sink | Records decision and execution evidence | Must not accept agent-authored claims as authoritative audit facts |

The Credential / Context Issuer and PDP may be logical functions rather than separate processes. Their deployment separation is intentionally unresolved.

### 2.2 Explicit non-assumptions

- No claim is made that the current platform already has these services.
- No claim is made that a signed bearer token alone proves workload identity or prevents replay.
- No assumption is made that Gateway, Adapter, or database network topology currently prevents bypass.
- No assumption is made that a human approval UI or approval cryptographic binding already exists.
- No technology or protocol is selected by this sequence.

## 3. Logical sequence

The sequence below describes a target logical flow. It deliberately omits token syntax and product-specific protocol details.

```mermaid
sequenceDiagram
    autonumber
    actor H as Human Owner
    participant O as Orchestrator / Task Authority
    participant A as Agent Workload
    participant I as Credential / Context Issuer
    participant G as Tool Gateway (PEP)
    participant P as Policy Decision Point
    participant T as Tool Adapter (PEP)
    participant R as Protected Resource
    participant L as Audit Service

    H->>O: Submit request and constraints
    O->>O: Create task assignment and allowed scope
    O->>I: Request constrained task context
    I->>I: Validate authoritative task state
    I-->>A: Deliver short-lived context bound to task / actor
    Note over I,A: Exact binding to authenticated workload remains OPEN

    A->>G: Tool request + task context
    G->>G: Authenticate immediate caller
    G->>G: Validate context integrity, issuer, audience, expiry and task status
    G->>P: Authorization query (caller, actor, task, action, resource, environment, approval)
    P->>P: Evaluate policy; default deny
    P-->>G: Decision + policy/version + obligations
    G->>L: Record authorization decision
    alt Deny / indeterminate / stale / unavailable
        G-->>A: Reject request
        G->>L: Record rejection reason and correlation
    else Permit
        G->>T: Forward constrained request and delegated context
        T->>T: Authenticate Gateway caller and validate delegation
        T->>P: Re-authorize exact adapter operation and resource
        P-->>T: Decision + obligations
        T->>L: Record adapter authorization decision
        alt Adapter denies / PDP unavailable
            T-->>G: Reject; do not execute
            G-->>A: Tool operation rejected
        else Adapter permits
            T->>R: Execute exact operation
            R-->>T: Result / resource error
            T->>L: Record execution outcome
            T-->>G: Constrained result
            G-->>A: Tool result
        end
    end
    L-->>O: Correlated audit evidence
```

### 3.1 Sequence interpretation

- The Orchestrator is the authority for task assignment; an agent must not self-assert its own project, role, task, or permission set.
- The Issuer derives claims from authoritative task state. It must not sign arbitrary claims supplied by an agent or an untrusted Gateway.
- The Gateway authenticates its immediate caller and separately validates the originating actor/task context.
- The PDP makes a decision for a concrete action and resource, not a broad statement that an agent is generally trusted.
- The Adapter independently authenticates the Gateway (or other explicitly authorized caller) and enforces the operation boundary. Gateway permission is not a blanket grant to every Adapter operation.
- The resource retains native access controls where available. Adapter authorization does not justify exposing unrestricted database credentials to agents.
- An unavailable, malformed, stale, ambiguous, or failed authorization result is not a permit.
- Audit events correlate the request across hops while distinguishing authenticated caller from delegated actor and task subject.

### 3.2 Important unresolved architecture choice

The diagram shows the PDP queried at both Gateway and Adapter. This is a conservative logical model, not a mandate for two independent policy evaluations in every implementation. A later design may use a verifiable, narrowly scoped decision artifact or another standard mechanism to avoid duplicate evaluation, but it must preserve:
- Adapter-side enforcement;
- exact operation/resource binding;
- caller authentication;
- context integrity and audience restriction;
- freshness and revocation semantics;
- fail-closed behavior;
- audit attribution.

Any optimization must demonstrate that it does not create a bypass or stale-permit window.

## 4. Security invariants

The following are proposed mandatory invariants for a future implementation. They are not yet owner-approved acceptance criteria.

| ID | Invariant | Required enforcement / evidence | Failure behavior |
|---|---|---|---|
| INV-01 | Immediate caller identity is distinct from originating actor and task subject | Authenticated transport identity plus separately validated delegation context | Reject if identity/context binding is missing or ambiguous |
| INV-02 | Task context is derived from authoritative assignment state | Issuer validates task, project, role, domain, environment, and status against trusted state | No agent-controlled arbitrary claims |
| INV-03 | Credentials are audience-restricted to intended recipient/service | Recipient validates audience and issuer | Reject wrong-audience artifacts |
| INV-04 | Delegation never increases authority | Scope comparison across every hop; child scope is subset of parent grant | Reject scope widening |
| INV-05 | Authorization binds exact action and resource | PDP input includes canonical action and resource identifiers; Adapter validates actual operation matches | Reject mismatch or wildcard ambiguity |
| INV-06 | Environment and domain boundaries are explicit | Policy evaluates project/domain/environment/tenant context | Deny cross-boundary access unless explicitly authorized |
| INV-07 | Approval is bound to the exact high-impact action | Approval record binds actor, task, action, parameters/resource, environment, expiry, and one-time/reuse semantics | Reject missing, expired, changed, or revoked approval |
| INV-08 | Credentials and decisions have bounded freshness | Expiry, task status, revocation, and policy version/freshness checks | Reject stale or unverifiable state |
| INV-09 | Replay is constrained | Audience restriction plus sender/workload binding or an explicitly justified replay-control design | Reject detected replay; residual bearer replay risk documented |
| INV-10 | Policy evaluation is fail-closed | PDP errors, timeouts, malformed responses, unknown obligations, and indeterminate decisions do not permit | Deny / stop execution |
| INV-11 | Protected resources cannot be reached through an ungoverned agent path | Network/service exposure restrictions plus resource-side credentials and access controls | Direct access path unavailable or independently denied |
| INV-12 | Adapters enforce their own operation boundary | Adapter authenticates caller, validates delegated context, and checks exact operation/resource | Reject unauthorized direct or alternate invocation |
| INV-13 | Agent workloads cannot control host authority | No Docker daemon socket, host root socket, unrestricted host mounts, or equivalent control-plane credential in agent context | Host-control path absent; escalation attempts denied |
| INV-14 | Audit attribution is continuous and tamper-resistant enough for the threat model | Correlation ID, caller, actor, task, decision, policy version, approval reference, adapter, resource, outcome | Missing mandatory fields or broken chain raises an audit/security failure |
| INV-15 | Security-relevant changes are versioned and reviewable | Versioned policy/config/schema, change approval, reproducible test evidence | Unknown or unapproved policy version cannot silently authorize |
| INV-16 | Secrets are least-privileged and not exposed to agents | Adapter-held or narrowly scoped credentials, secret redaction, rotation and access audit | Agent cannot retrieve broad integration credentials |
| INV-17 | Authorization is re-evaluated at the execution boundary when context can change | Adapter checks current task/approval/revocation state or validates a bounded decision artifact | Stop if state freshness cannot be established |
| INV-18 | Result data is constrained to the authorized request | Adapter applies output filtering / field-level policy where needed; no unrelated data returned | Return only permitted data; deny if filtering cannot be guaranteed |

## 5. Invariant-to-test traceability matrix

Tests below are proposed acceptance tests. They have not been run. A future implementation must map each test to a concrete test harness, test data, expected audit event, and evidence artifact.

| Test ID | Invariant(s) | Test setup / adversarial action | Expected result | Required evidence |
|---|---|---|---|---|
| T-01 | INV-01, INV-02 | Agent A submits Agent B's actor/task context | Reject; caller/context mismatch logged | Request trace and denial event |
| T-02 | INV-02 | Agent modifies project, role, task ID, or environment claim | Issuer/Gateway rejects untrusted or invalid claim | Issuer validation and Gateway denial |
| T-03 | INV-03 | Present valid context artifact to a different Adapter audience | Reject wrong audience | Validation failure and no resource call |
| T-04 | INV-04 | Attempt to add a permission during Agent→Gateway→Adapter delegation | Reject scope expansion | Parent/child scope comparison |
| T-05 | INV-05 | Replace permitted resource ID or operation after PDP permit | Adapter rejects request/decision mismatch | Canonical request hash or equivalent binding evidence |
| T-06 | INV-06 | Reuse a task credential across another project/domain/environment | Deny cross-boundary access | Policy input and denial event |
| T-07 | INV-07 | Replay approval with altered parameters, resource, or environment | Reject approval mismatch | Approval binding and denial |
| T-08 | INV-07, INV-08 | Revoke approval or terminate task before Adapter execution | Adapter stops before side effect | Revocation/task-state check and no execution event |
| T-09 | INV-08, INV-09 | Replay expired or previously consumed credential/nonce | Reject according to defined replay policy | Replay detection and audit event |
| T-10 | INV-10 | PDP times out, is unavailable, or returns malformed/indeterminate response | No tool execution; fail closed | Fault injection and absence of resource-side effect |
| T-11 | INV-11 | Agent attempts direct connection to backing database or adapter endpoint | Network path unavailable or resource independently denies | Network test and resource audit |
| T-12 | INV-12 | Call Adapter directly without Gateway, using an unauthorized caller | Adapter rejects | Adapter authentication/authorization event |
| T-13 | INV-12 | Compromised but authenticated Gateway requests an operation outside delegated scope | Adapter rejects | Authenticated caller plus scope-denial evidence |
| T-14 | INV-13 | Agent attempts to access Docker socket, host filesystem, or privileged control endpoint | No such capability/path; attempt denied | Container config inspection and negative test |
| T-15 | INV-14 | Remove or alter actor/task/correlation fields in an audit event | Audit pipeline rejects, flags, or makes integrity failure detectable | Tamper test and integrity alert |
| T-16 | INV-15 | Roll back or substitute an unapproved policy version | Deployment/control plane rejects or flags mismatch | Policy version and approval record |
| T-17 | INV-16 | Agent attempts to read broad integration credentials from env, filesystem, logs, or tool response | Secret unavailable and redacted | Secret scan and access-denial evidence |
| T-18 | INV-17 | Task or role is revoked between Gateway permit and Adapter execution | Adapter re-check denies before side effect | Time-ordered trace and no resource mutation |
| T-19 | INV-18 | Adapter result contains fields outside the authorized projection | Sensitive/unrequested fields are not returned | Output-policy test and response capture |
| T-20 | INV-01, INV-14 | Nested delegation chain contains missing or forged actor attribution | Reject or mark untrusted; never silently attribute to the wrong actor | Multi-hop trace with attribution validation |

### 5.1 Test quality requirements

- Negative tests must assert **no side effect**, not merely an HTTP error.
- Tests must verify the decision point and the enforcement point; a PDP denial test alone does not prove Adapter enforcement.
- Bypass tests must attempt alternate network paths and direct adapter/resource calls.
- Race tests must cover revocation and task termination between authorization and execution.
- Audit tests must verify both completeness and attribution; agent-supplied log text is not authoritative evidence.
- Tests must be repeated for each supported adapter class and each materially different resource type.
- Test evidence must include the exact build/config/policy version and be reproducible.

## 6. Adversarial review of the proposed sequence

This section challenges the logical model before it is treated as a stable architecture.

| Attack / failure scenario | Why the sequence may still fail | Required design response | Residual question |
|---|---|---|---|
| Compromised Orchestrator / Task Authority | Can assign malicious scope or create false task state | Treat as a high-value control-plane principal; strong admin controls, approval, immutable audit, separation of duties | What independent controls protect task assignment? |
| Compromised Issuer | Can mint valid-looking context for unauthorized tasks | Restrict issuer API to authoritative task lookups; no arbitrary claims; key custody, rate limits, audit, rotation | Is issuer a separate process/service or constrained library? |
| Compromised Agent | Can misuse its legitimate task scope and exfiltrate permitted results | Narrow scopes, output minimization, quotas, human gates, anomaly detection | What actions require approval vs bounded autonomous execution? |
| Compromised Gateway | May alter request, context, or routing after initial authorization | Adapter re-authentication and re-authorization; bind decision to exact operation/resource; separate audit | Can Adapter independently verify issuer and task state? |
| Compromised Adapter | May bypass policy and misuse integration credentials | Least-privilege credentials, resource-side constraints, isolated adapters, external audit where possible | Which resources support independent authorization? |
| PDP outage or stale cache | Cached permit may outlive task/approval revocation | Bounded cache TTL, revocation/freshness model, fail-closed behavior | What maximum revocation latency is acceptable? |
| Time-of-check/time-of-use race | Resource or approval state changes after PDP permit | Re-check at Adapter or use atomic/conditional resource operation | Which operations can be made atomic? |
| Audit sink compromise | Events can be suppressed or rewritten | Append-only or independently protected sink, integrity chaining, separate access domain | What tamper-resistance level is required? |
| Host/root compromise | Can alter containers, secrets, binaries, networks, and local logs | Treat host as a separate trust boundary; backups, hardening, external audit, recovery plan | What host-level trust anchor is available in target hosting? |
| External API credential compromise | Adapter can perform actions beyond agent's intended scope | Separate per-integration/per-operation credentials where possible; rate/amount limits; rotation | What fine-grained scopes do external APIs actually expose? |

### 6.1 Adversarial conclusion

The sequence is a useful logical decomposition, but it does not by itself solve compromise of the Orchestrator, Issuer, Adapter, host, or external integration credentials. These are explicit high-value principals and residual risks, not reasons to collapse the model into a single Gateway token.

A future threat model must define the trust anchor and recovery response for each high-value principal. It must also decide which operations require human approval, which can run autonomously within a bounded scope, and how side effects are constrained if an agent is compromised.

## 7. Reuse-first standards mapping — deliberately not selected

This section maps requirements to candidate standards already researched. It is not a conformance claim or product recommendation.

| Requirement | Existing candidate / reference | What it may address | What it does not establish by itself |
|---|---|---|---|
| PDP↔PEP decision request/response contract | OpenID AuthZEN Authorization API 1.0 | Interoperable authorization query/decision shape | Trusted workload identity, originating task provenance, credential issuance, adapter bypass prevention |
| Delegated authority between services | RFC 8693 OAuth 2.0 Token Exchange | Token exchange and actor/delegation representation | Correct task-state source, safe policy, automatic non-escalation, replay protection without suitable binding |
| Service authentication and sender-constrained token | RFC 8705 OAuth mTLS | Client certificate authentication and certificate-bound access tokens | Human/agent task provenance, exact action authorization, secure key custody by itself |
| Proof of possession at HTTP application layer | RFC 9449 DPoP | Proof tied to HTTP method/URI and access token | General request-body integrity, all headers, task semantics, or a full authorization policy |
| OAuth security baseline | RFC 9700 | Security best-current-practice guidance | A complete application-specific identity and authorization architecture |
| Resource-side isolation | Database grants/RLS and service-specific controls | Enforce data access at storage boundary | Correct task context unless context is securely conveyed and mapped |
| Container isolation | Docker security controls | Reduce host and peer attack surface | Application-level authorization or protection from a compromised host/root |

### 7.1 Mapping outcome

- AuthZEN remains a candidate for a standardized PDP↔PEP contract, not an identity or context-propagation solution.
- RFC 8693 remains a candidate for delegated per-hop credentials, not an automatic guarantee of safe delegation.
- RFC 8705 remains a candidate for service identity and sender binding, subject to key custody and deployment constraints.
- DPoP remains deferred unless a concrete application-layer proof-of-possession requirement justifies it.
- A smaller internal contract remains a candidate only if its semantics are explicit, versioned, deterministic, testable, and interoperable enough for the actual platform.
- No standard removes the need to enforce at the Adapter and protected-resource boundaries.

## 8. Decisions and unresolved questions

### 8.1 Supported design directions

- Keep immediate caller identity separate from originating actor and task context.
- Derive task context from authoritative assignment state.
- Bind authorization to exact action, resource, project/domain/environment, and relevant approval.
- Do not permit privilege expansion across delegation hops.
- Enforce at the Adapter boundary; Gateway-only enforcement is insufficient as a general guarantee.
- Fail closed on missing, stale, invalid, ambiguous, or unavailable authorization evidence.
- Preserve end-to-end audit attribution.

### 8.2 Still open

1. What authenticates each workload in the actual target deployment?
2. How is the Issuer protected and how is task state made authoritative?
3. Is the task context conveyed by token exchange, a constrained internal artifact, or another standard mechanism?
4. How is the immediate caller cryptographically or transport-level bound to the delegated context?
5. What replay and revocation guarantees are required, and what residual window is acceptable?
6. Does the Adapter call the PDP directly, validate a decision artifact, or use another verifiable enforcement contract?
7. Which operations need human approval and how is approval bound to exact parameters?
8. Which external resources support independent fine-grained authorization?
9. What is the audit integrity model if the host or a privileged service is compromised?
10. What concrete network and container topology exists? It has not been inspected.

### 8.3 Deferred

- Product/protocol selection.
- Token and claim schema.
- Sequence-specific implementation details.
- Prototype, benchmark, penetration test, or deployment inspection.
- Any VPS, Stage 0/R0, DailyBot runtime, or trading-code change.

## 9. Evidence status and limitations

| Claim | Type | Status | Basis / limitation |
|---|---|---|---|
| Identity, task context, policy decision, and enforcement are distinct concerns | INFERENCE / design principle | PARTIALLY_VERIFIED | Consistent with prior identity, threat, Gateway, and context-propagation research; not runtime tested |
| Gateway-only enforcement is not a sufficient universal guarantee | INFERENCE | PARTIALLY_VERIFIED | Prior independent design review; actual bypass paths not inspected |
| Adapter-side enforcement is required in this logical model | PROPOSED REQUIREMENT | UNVERIFIED | Architecture proposal; no Adapter implementation inspected |
| Issuer must derive claims from authoritative task state | PROPOSED REQUIREMENT | UNVERIFIED | Threat-model conclusion; no issuer exists/was inspected |
| The proposed sequence is secure against all listed attacks | UNKNOWN | UNVERIFIED | It is not claimed; adversarial review identifies unresolved high-value principals and residual risks |
| The test matrix proves implementation security | UNKNOWN | UNVERIFIED | Tests are proposed only; none have been run |

## 10. Next loop

The next Reuse-First loop should focus on the **Issuer and Adapter trust contract**, because those are the most consequential unresolved links in this sequence:

1. Compare existing delegation/context patterns and framework-native service authentication options against INV-01 through INV-10.
2. Define what evidence the Adapter must independently verify before a side effect.
3. Examine whether an existing standard or framework contract can provide the needed context without inventing a custom token protocol.
4. Adversarially test issuer compromise, Gateway compromise, Adapter direct invocation, stale/revoked task context, and TOCTOU.
5. Produce a decision brief with explicit trade-offs and unresolved deployment facts.

Do not start implementation or select a product until Stage 0 is closed and the owner separately approves the scope.

## 11. Sources

The following standards and guidance are referenced for mapping only; their inclusion does not imply adoption:

1. OpenID Foundation, Authorization API 1.0 (AuthZEN): https://openid.net/specs/authorization-api-1_0.html
2. IETF RFC 8693, OAuth 2.0 Token Exchange: https://www.rfc-editor.org/rfc/rfc8693.html
3. IETF RFC 8705, OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens: https://www.rfc-editor.org/rfc/rfc8705.html
4. IETF RFC 9449, OAuth 2.0 Demonstrating Proof of Possession (DPoP): https://www.rfc-editor.org/rfc/rfc9449.html
5. IETF RFC 9700, Best Current Practice for OAuth 2.0 Security: https://www.rfc-editor.org/rfc/rfc9700.html
6. NIST SP 800-207, Zero Trust Architecture: https://csrc.nist.gov/pubs/sp/800/207/final
7. OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
8. Docker Engine security: https://docs.docker.com/engine/security/

---

**Final status:** Logical sequence and proposed invariant/test matrix documented. No technology selected, no tests executed, no implementation authorized, and no deployment/runtime inspection or change performed.
