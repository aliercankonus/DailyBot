# Agent Platform Threat Model & Trust Boundary Review

**Status:** Research / adversarial design review; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-VPS / Docker-first initial deployment  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Threat-model status:** PROVISIONAL — deployment facts not inspected  
**Technology decision:** OPEN  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, VPS, R0, DailyBot runtime, or trading-code changes.

## 1. Purpose

Identify the platform's security principals, trust boundaries, high-value assets, attack paths, and required controls before selecting a concrete Workload Authentication mechanism.

This review builds on:
- `CONTEXT_MEMORY_ISOLATION.md`
- `AGENT_IDENTITY_AUTHORIZATION_EVALUATION.md`
- `AGENT_IDENTITY_AUTHORIZATION_INDEPENDENT_VERIFICATION.md`
- `WORKLOAD_AUTHENTICATION_OPTIONS_INDEPENDENT_EVALUATION.md`

The threat model is intentionally domain-agnostic. DailyBot is only a potential first adopter after Stage 0 and separate approval.

This is a documentary threat model. It is not a penetration test, deployment inspection, or proof that any control currently exists.

## 2. Security objectives

The platform should preserve these properties:

1. **Workload authenticity:** A caller cannot gain another workload's identity merely by supplying a different identifier in a request.
2. **Task-context integrity:** Project, task, role, environment, audience, and approval context are issued or resolved by trusted platform components, not accepted from untrusted agent input.
3. **Least privilege:** A compromised agent can exercise no more than its explicitly authorized task capabilities.
4. **Cross-project isolation:** One project's agent cannot access another project's tools, memory, artifacts, credentials, or execution context.
5. **Issuer integrity:** Agent workloads cannot access or invoke unrestricted signing authority.
6. **Gateway integrity:** Tool and memory actions cannot bypass the platform's authorization enforcement point.
7. **Host boundary protection:** Agent workloads cannot control the Docker daemon or obtain host-level authority.
8. **Auditability:** Security-relevant decisions can be reconstructed without logging bearer credentials, private keys, or sensitive payloads unnecessarily.
9. **Fail-closed behavior:** Identity, policy, revocation, approval, or dependency uncertainty cannot silently become Allow.
10. **Human control:** Autonomous agents cannot override owner-only operational decisions or forbidden actions.

## 3. Assets and security principals

### 3.1 High-value assets

| Asset | Security impact if compromised |
|---|---|
| Credential Issuer signing key / signing capability | Attacker may mint trusted Task Credentials |
| Workload identity material | Attacker may impersonate a workload |
| Tool Gateway process and policy configuration | Attacker may bypass or falsify authorization decisions |
| Memory Access Service and data stores | Cross-project or cross-task data disclosure/modification |
| Docker daemon socket / host root | Host and container control; broad platform compromise |
| Approval records and approval-signing/binding state | Unauthorized privileged actions may appear approved |
| Policy and workload registry | Identity-to-permission escalation |
| Audit trail | Concealment, repudiation, or false incident reconstruction |
| Domain credentials / external integration secrets | Unauthorized external actions and data access |

### 3.2 Principals

- Human owner / platform operator
- Agent workload (one identity per independently trusted workload)
- Tool Gateway
- Credential Issuer
- Memory Access Service
- Policy decision component
- Approval service / approval authority
- Data stores and audit sink
- Docker daemon and host operating system
- Optional reverse proxy / TLS terminator
- External tools and connected services

Do not collapse these principals into a single generic “platform” identity. Their authority and compromise impact differ.

## 4. Trust boundaries

### TB-1: Agent container → Tool Gateway

**Untrusted input:** Agent request, headers, body, declared workload ID, requested tool/action/resource, supplied project/task/role claims.

**Trusted evidence:** Authenticated local peer principal (if UDS) or verified client certificate (if mTLS), plus validated Task Credential and server-side registry/policy state.

**Required rule:** Caller-provided identity and authorization claims are data, never proof.

### TB-2: Agent container → Credential Issuer

**Risk:** An agent may request credentials for another workload, project, task, role, environment, audience, or scope.

**Required rule:** Issuer authenticates the requesting workload independently and resolves task assignment and role from trusted platform state. It must not sign arbitrary agent-supplied claims.

### TB-3: Credential Issuer → signing key

**Risk:** Signing-key compromise enables forged Task Credentials.

**Required rule:** Agents must not read, mount, export, or directly invoke unrestricted signing authority. Issuer should expose a narrow issuance operation whose authorization inputs are validated and whose output is constrained by policy. Key storage and signing operation must be separated from ordinary agent execution.

### TB-4: Gateway → Policy / registry / revocation / approval services

**Risk:** A dependency outage, stale cache, forged response, or configuration drift could turn an uncertain decision into an Allow.

**Required rule:** Authenticated service-to-service calls, explicit timeouts, versioned policy, bounded cache staleness, and fail-closed behavior. Any availability exception must be explicit, risk-limited, and owner-approved; no implicit fail-open.

### TB-5: Gateway / Memory Access → data stores

**Risk:** An agent bypasses Gateway authorization by reaching a database, vector store, object store, or cache directly; or one service uses an over-privileged shared database credential.

**Required rule:** Network and credential boundaries prevent agents from directly accessing protected stores. Memory Access enforces project/task scope at the data-access boundary; database row-level security may be defense in depth, not the only authorization layer.

### TB-6: Agent container → Docker daemon / host

**Risk:** Docker API access, privileged mode, host namespace sharing, broad host bind mounts, dangerous capabilities, or exposed host sockets can defeat container isolation.

**Required rule:** No agent container receives `/var/run/docker.sock`, Docker API credentials, host root mounts, privileged mode, or unnecessary capabilities. Host/daemon compromise is treated as platform-wide compromise, not as a threat the agent identity layer can solve.

### TB-7: Workload → external network / external tools

**Risk:** SSRF, credential exfiltration, unauthorized egress, access to cloud/host metadata endpoints, or direct bypass of Tool Gateway.

**Required rule:** Egress is restricted by workload role and task needs. External actions pass through governed connectors/Gateway; secrets are scoped and not exposed to arbitrary agent processes.

### TB-8: Reverse proxy / TLS termination → Gateway (if present)

**Risk:** Gateway trusts spoofable forwarded identity headers or accepts direct connections that bypass the trusted proxy.

**Required rule:** If a proxy terminates mTLS, it becomes a trusted identity authority at that boundary. Gateway accepts identity metadata only over an authenticated proxy-to-Gateway channel, strips caller-supplied copies, and blocks direct bypass paths.

## 5. Adversary assumptions

### In scope

- Malicious or prompt-injected agent attempting to exceed assigned permissions.
- Compromised agent process/container attempting lateral movement.
- Malicious tool output or external content attempting to induce unauthorized actions.
- Stolen Task Credential or workload credential.
- Accidental misconfiguration of UID/GID, socket mounts, network policy, key mounts, or policy rules.
- Compromised low-privilege integration attempting to reach higher-privilege platform services.
- Replay, confused-deputy, identity substitution, and cross-project access attempts.

### High-impact infrastructure compromise

- Docker daemon / host root compromise.
- Credential Issuer process compromise or signing-key compromise.
- Tool Gateway process compromise.
- Host kernel compromise.

These are not solved by SO_PEERCRED, mTLS, JWT, PASETO, OPA, or Cedar. They require separate host hardening, process isolation, key protection, recovery, and incident-response controls. This review records them as high-impact assumptions and does not claim to eliminate them.

### Out of scope for this first pass

- Physical attacks against the hosting provider.
- Provider control-plane compromise.
- Full microarchitectural side-channel analysis.
- Formal verification of the Linux kernel, Docker, JVM, or cryptographic libraries.
- Penetration testing and vulnerability scanning.

## 6. Adversarial scenarios and required controls

### A1 — Compromised agent abuses its own valid identity

**Attack:** Attacker controls Agent A and invokes every operation technically available to A, including repeated calls, unusual parameters, or actions outside the original intent.

**Why authentication does not stop it:** Agent A is genuinely authenticated. This is an authorization and blast-radius problem.

**Required controls:**
- Per-action and per-resource authorization, not merely broad role checks.
- Task-bound scope, environment restrictions, rate/volume limits where appropriate.
- High-risk actions require exact-action approval or are forbidden autonomously.
- Short-lived credentials do not silently refresh privileges.
- Tool Gateway validates parameters and resource ownership before execution.
- Revoke task/workload credentials and terminate the task on compromise.

**Residual risk:** The attacker can still perform actions legitimately permitted to A until detection/revocation. Design must minimize that permission set.

### A2 — Agent A impersonates Agent B

**Attack:** A submits B's `workload_id`, copies B's Task Credential, attempts B's UID/GID, obtains B's certificate/private key, or accesses B's socket.

**Required controls:**
- Authenticate at the transport/OS boundary; ignore caller-supplied workload identity.
- Bind Task Credential to the Gateway-authenticated workload identity.
- Distinct effective UID/GID for UDS-based workload separation; ambiguous shared principals are rejected.
- Unique client keypair per workload for mTLS; shared key material is rejected.
- Restrict socket path and key mounts to the intended workload.
- Detect identity-binding mismatches and audit them as security events.

**Residual risk:** If A can read/use B's private key or is granted B's OS principal/socket access, the authentication boundary has already failed.

### A3 — Stolen Task Credential is replayed

**Attack:** A valid Task Credential is copied and presented by another process or from another connection.

**Required controls:**
- Audience restriction, short expiry, revocation, and sender-constraining where the mechanism supports it.
- Gateway compares credential binding to authenticated workload evidence.
- High-risk operations require proof-of-possession / connection binding or exact-action approval.
- `jti` replay tracking only where semantics are explicit; a token identifier by itself does not prevent replay.
- Do not claim that short expiry alone provides replay resistance.

**Residual risk:** A compromised legitimate workload may use its own still-valid bound credential.

### A4 — Agent obtains signing authority or abuses Issuer

**Attack:** Agent reads the signing private key, invokes a generic sign API, or asks Issuer to mint a credential for a different project/role/audience.

**Required controls:**
- No signing key in agent images, environment variables, mounts, shared volumes, or agent-readable files.
- Issuer exposes only a narrow issue/refresh API; no arbitrary payload signing.
- Issuer authenticates caller workload independently.
- Issuer resolves project/task/role/environment/scopes from trusted task assignment state.
- Issuer enforces audience allowlists and maximum lifetime.
- Separate issuance audit trail and rate limits.
- Issuer compromise/key compromise has a documented global revocation and recovery procedure.

**Residual risk:** Issuer process compromise or signing-key compromise can mint credentials. Key isolation reduces exposure but does not make Issuer compromise harmless.

### A5 — Agent bypasses Gateway and accesses Memory/data stores directly

**Attack:** Agent connects directly to PostgreSQL, Redis, object storage, vector database, or internal service endpoint using leaked/shared credentials.

**Required controls:**
- Agent network cannot reach protected data stores directly.
- No database or broad storage credentials in agent containers.
- Memory Access Service is the controlled access path and performs authorization at each request.
- Service credentials are per-service and least-privileged.
- Database RLS / schema grants provide defense in depth.
- Test direct network and credential paths, not only API authorization.

**Residual risk:** Compromise of Memory Access or its service credential may expose the data accessible to that service; partitioning and scoped credentials reduce blast radius.

### A6 — Agent reaches Docker daemon or host resources

**Attack:** Agent accesses Docker socket, host bind mount, privileged container capability, host PID/network namespace, or a dangerous device.

**Required controls:**
- Never mount Docker daemon socket into an agent container.
- No privileged agent containers; drop unnecessary Linux capabilities.
- Avoid host PID/network namespaces and broad host bind mounts.
- Use non-root users and user namespaces where compatible.
- Retain default seccomp profile; apply AppArmor/SELinux where available and validated.
- Restrict writable filesystem and egress.
- Separate platform management workloads from untrusted agents.

**Residual risk:** Kernel/container-runtime vulnerabilities and host/daemon compromise remain high-impact risks.

### A7 — Fake Gateway / man-in-the-middle

**Attack:** Agent is induced to send credentials to an attacker-controlled endpoint, or an attacker impersonates Gateway.

**Required controls:**
- mTLS clients validate the Gateway server certificate and expected service identity.
- UDS clients connect to a trusted, permission-controlled socket path; directory ownership and path replacement/symlink assumptions are reviewed.
- Audience restriction limits credential use to intended service.
- Do not disable server authentication for convenience.
- If proxy is used, trust proxy identity only over authenticated channel and block direct Gateway bypass.

**Residual risk:** Compromised host/root can manipulate local socket paths, trust stores, processes, or routing; host compromise is a separate boundary.

### A8 — Gateway or policy dependency failure causes fail-open

**Attack/failure:** Policy service, registry, revocation store, approval service, or audit sink is unavailable or returns malformed/stale data.

**Required controls:**
- Identity validation and policy uncertainty result in Deny for protected actions.
- Explicit timeout and retry budget; no unbounded retries.
- Cache policy has version, expiry, and maximum staleness; stale data cannot authorize high-risk actions.
- Approval state is revalidated immediately before execution.
- Audit failure policy is explicit; high-risk actions should not proceed if required audit cannot be durably recorded.
- Distinguish availability response from authorization result; never convert dependency failure into Allow.

### A9 — Cross-project confused deputy

**Attack:** Agent in Project A persuades a trusted service to use its broader service credentials to read/write Project B.

**Required controls:**
- Bind project/task context to authenticated workload and trusted task assignment.
- Derive resource ownership server-side; do not accept project ID only from request body.
- Memory Access applies project isolation on every query and mutation.
- Tool Gateway authorizes action + resource + project + environment together.
- Service identity does not override end-user/task authorization context.
- Add negative tests across every storage and tool path.

### A10 — Approval laundering / parameter substitution

**Attack:** Agent obtains approval for a benign action and reuses it for different parameters, resources, or environment.

**Required controls:**
- Approval binds exact action, canonicalized parameters, target resource, environment, task, requester/workload, approver, expiry, and one-time/use semantics as appropriate.
- Gateway recomputes the binding at execution time.
- Any parameter/target/environment change invalidates approval.
- Approval cannot elevate a forbidden autonomous action if policy says it is unconditionally prohibited.

### A11 — Identity/policy configuration drift

**Attack/failure:** UID mapping, certificate trust roots, workload registry, policy version, or Docker Compose mounts change without corresponding review.

**Required controls:**
- Versioned and reviewable identity registry and policy configuration.
- Configuration drift detection and audit.
- Explicit deny for unknown principals, unknown certificate identities, duplicate UID mappings, or unexpected mounts.
- Deployment manifest review is part of security acceptance.
- Changes to trust roots, Issuer, Gateway, or host boundary require owner-controlled review.

### A12 — Audit tampering or secret leakage

**Attack:** Compromised agent injects false audit events, deletes logs, or causes tokens/private keys to appear in logs.

**Required controls:**
- Agent cannot write directly to trusted audit storage.
- Audit events are emitted by enforcement points and carry request/correlation IDs.
- Protect audit integrity and retention independently from agent containers.
- Redact Task Credentials, private keys, API keys, and sensitive payloads.
- Record identity source, policy version, decision, resource/action, approval reference, and reason code.

## 7. Trust-boundary control matrix

| Boundary | Authentication | Authorization | Isolation / hardening | Fail-closed condition |
|---|---|---|---|---|
| Agent → Gateway | SO_PEERCRED or mTLS (OPEN) | Task Credential + policy | Socket/network ACL, unique principal/key | Unknown/mismatched identity |
| Agent → Issuer | Independent workload authentication | Task assignment + issuance policy | Issuer private-key isolation | Unknown task/role or Issuer uncertainty |
| Issuer → signing key | Narrow service-local access | Constrained signing operation | Key isolation, no agent mounts | Key unavailable/invalid state |
| Gateway → Policy/Registry | Service authentication | Versioned policy decision | Restricted service network | Timeout/stale/invalid response |
| Gateway → Memory | Service authentication + task context | Project/resource-level authorization | Agent cannot access DB directly | Scope/ownership cannot be established |
| Agent → Docker host | No host/daemon credential | No autonomous host control | No Docker socket, least privilege | Unexpected privileged mount/capability |
| Proxy → Gateway | Mutual/service authentication | Identity propagation contract | No direct bypass | Untrusted/missing proxy identity |
| Platform → external tools | Connector-specific authentication | Tool/action policy | Egress restriction, secret scoping | Unknown destination/credential |

## 8. Critical design conclusions

1. **Workload authentication is necessary but insufficient.** A compromised, correctly authenticated agent can still abuse its own permitted capabilities.
2. **The Gateway is a reference monitor only if bypass is prevented.** Every tool and memory path must be forced through the enforcement boundary or independently enforce equivalent authorization.
3. **Credential Issuer is a high-value security principal.** It must not become a generic signing oracle.
4. **Docker daemon access is a host-level boundary.** Agent containers must not receive the daemon socket or equivalent management authority.
5. **Task Credential binding must be checked against authenticated transport identity.** A `workload_id` claim alone is not binding.
6. **Memory isolation requires data-path enforcement.** Prompt instructions or a shared service credential are not sufficient.
7. **Approval is action-specific evidence, not a role.** It must be bound to exact parameters and revalidated.
8. **Host compromise remains a residual catastrophic scenario.** The platform should minimize exposure and define recovery; this design does not claim to withstand a compromised host root or kernel.

## 9. Adversarial review — challenges to the current direction

### Challenge 1: Is UDS + SO_PEERCRED sufficient?

Not by itself. It authenticates an OS principal, not a container image or process provenance. Same UID/GID workloads are indistinguishable through the Java API. Socket permissions and Docker UID mappings must be proven for the actual deployment.

### Challenge 2: Is mTLS sufficient?

Not by itself. Shared or exposed private keys permit impersonation. mTLS also authenticates the TLS peer, not the safety of the process holding the key. Key custody and issuer lifecycle are essential.

### Challenge 3: Does a separate Issuer process solve signing-key risk?

It reduces direct key exposure only if the Issuer API is constrained and agent callers cannot request arbitrary claims or arbitrary signatures. Issuer compromise remains a critical risk.

### Challenge 4: Does one central Gateway solve authorization?

Only if agents cannot reach tools, databases, or execution services through alternate paths. Each protected service must either be reachable only through Gateway or enforce equivalent checks.

### Challenge 5: Can all internal services trust Gateway's decision?

Only if service-to-service identity, request integrity, task-context propagation, replay handling, and authorization decision freshness are defined. A caller-supplied `authorized=true` header is not a trustworthy authorization artifact.

## 10. Required later acceptance tests

These are proposed security tests for a future, separately approved implementation. None have been executed.

1. Compromised Agent A cannot read Agent B's socket, key, credential, or task context.
2. Agent A cannot change `workload_id`, `project_id`, `task_id`, `role`, or `environment` to elevate access.
3. Agent cannot request Task Credential for an unassigned task or another project.
4. Agent cannot access Credential Issuer signing key or invoke arbitrary signing.
5. Agent cannot access Docker daemon socket or Docker API.
6. Agent cannot directly reach protected databases or object stores.
7. Gateway rejects a Task Credential bound to a different authenticated workload.
8. Fake Gateway certificate / socket path / proxy identity is rejected.
9. Gateway fails closed when policy, revocation, registry, or approval dependency is unavailable or stale.
10. Approval replay with altered target, parameters, task, or environment is rejected.
11. Cross-project memory and tool access is denied across every API path.
12. Agent cannot forge, overwrite, or delete trusted audit events.
13. Unexpected privileged mode, host namespace, device, mount, or capability causes deployment policy rejection.
14. Issuer key rotation and emergency revocation invalidate affected credentials within a documented bound.
15. Host/daemon compromise response and recovery procedure is documented and rehearsed in a later authorized environment.

## 11. Evidence classification

| Claim | Type | Status |
|---|---|---|
| Docker relies on namespaces/cgroups and configurable capabilities/security profiles | FACT (vendor documentation) | DOCUMENTED |
| Docker daemon access can grant host-level authority | FACT (vendor documentation) | DOCUMENTED |
| Docker bind-mounted secrets are delivered as files in Compose | FACT (vendor documentation) | DOCUMENTED |
| SO_PEERCRED / mTLS alone cannot contain a compromised authorized workload | INFERENCE from mechanism boundaries | STRONG |
| Gateway is effective only if alternate access paths are prevented or equivalently authorized | SECURITY REQUIREMENT | PROPOSED |
| Current VPS has no agent Docker socket mounts | UNKNOWN | NOT INSPECTED |
| Current containers use unique host-visible UIDs | UNKNOWN | NOT INSPECTED |
| Current Gateway/Issuer topology matches this model | UNKNOWN | NOT INSPECTED |
| Current deployment passes any listed acceptance test | UNKNOWN | NOT TESTED |

## 12. Decision record

| Topic | Status |
|---|---|
| Workload Authentication ≠ Task Credential | ACCEPTED DIRECTION |
| Gateway as mandatory enforcement boundary | ACCEPTED DIRECTION; bypass analysis required |
| Credential Issuer as separate high-value principal | ACCEPTED DIRECTION |
| No Docker daemon socket in agent containers | PROPOSED SECURITY REQUIREMENT |
| No direct agent access to protected data stores | PROPOSED SECURITY REQUIREMENT |
| SO_PEERCRED vs mTLS | OPEN |
| Concrete host hardening profile | OPEN |
| Concrete key custody / signing backend | OPEN |
| Proxy / service-to-service trust model | OPEN |
| Current VPS security posture | NOT INSPECTED |
| Implementation / prototype / benchmark | NOT AUTHORIZED |

## 13. Reuse-first next loop

The next research loop should evaluate existing, mature controls before proposing custom mechanisms:

1. Docker/Compose native isolation controls: non-root user, user namespace, read-only filesystem, dropped capabilities, seccomp, AppArmor/SELinux, restricted mounts and networks.
2. Secret/key custody options already available in the target environment; do not assume Hostinger exposes TPM, HSM, or a managed KMS.
3. Gateway reference-monitor patterns and service-to-service authentication.
4. Audit integrity and revocation propagation.
5. Independent adversarial review of the proposed minimal architecture.

No package, agent, framework, or infrastructure service should be installed or connected during this research-only phase.

## 14. Sources

1. Docker Engine security: https://docs.docker.com/engine/security/
2. Docker daemon socket protection: https://docs.docker.com/engine/security/protect-access/
3. Docker remote access warning: https://docs.docker.com/engine/daemon/remote-access/
4. Docker seccomp profiles: https://docs.docker.com/engine/security/seccomp/
5. Docker Compose secrets: https://docs.docker.com/compose/how-tos/use-secrets/
6. Docker rootless UID/GID mapping: https://docs.docker.com/engine/security/rootless/uid-gid-mapping
7. Docker user namespace remapping: https://docs.docker.com/engine/security/userns-remap
8. OWASP Docker Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html
9. OWASP Authentication Patterns Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Patterns_Cheat_Sheet.html

---
**Final status:** Research and documentation only. No implementation, installation, prototype, benchmark, deployment inspection, penetration test, or runtime changes performed. Threat model remains provisional pending deployment facts and independent review.
