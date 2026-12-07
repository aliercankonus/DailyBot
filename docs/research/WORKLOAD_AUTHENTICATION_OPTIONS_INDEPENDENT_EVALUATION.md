# Workload Authentication Options — Independent Evaluation

**Status:** Research / independent evaluation; not implementation authorization  
**Date:** 2026-12-07  
**Scope:** Domain-agnostic AI Engineering Platform; single-VPS / Docker-first deployment as the initial evaluation environment  
**Implementation state:** NOT IMPLEMENTED / NOT VERIFIED  
**Technology decision:** OPEN — no mechanism approved  
**Stage 0 boundary:** Documentation and research only. No installation, prototype, benchmark, runtime, VPS, R0, or trading-code changes.

## 1. Purpose

Evaluate workload-authentication mechanisms for the Tool Gateway and Memory Access Service. The question is not which mechanism carries task context; that remains the role of the separately issued Task Credential.

This document evaluates whether the Gateway can establish which workload is connecting, and what trust assumptions are required for that assertion to be meaningful.

The evaluation focuses on:
- Linux Unix domain sockets with `SO_PEERCRED`
- TCP with mutual TLS (mTLS)
- Docker UID/GID, user-namespace, and mount boundaries that affect both approaches
- Failure modes, operational complexity, and decision criteria

This is a documentary evaluation based on platform documentation. It is not an empirical security test of the current VPS or Docker configuration.

## 2. Governing separation

| Layer | Question | Evidence |
|---|---|---|
| Workload authentication | Which workload is connecting now? | Kernel peer credentials or verified client certificate / proof of private-key possession |
| Task credential | Which project, task, role, environment and audience apply? | Platform-signed short-lived credential |
| Authorization | May this workload perform this action on this resource now? | Policy decision combining authenticated workload, validated task context, resource and action |

A Task Credential must not be accepted as proof of workload identity. A workload identity must not independently grant project, task, role, or action permissions.

## 3. Option A — Unix domain socket + SO_PEERCRED

### 3.1 What the operating system provides

Linux `SO_PEERCRED` returns the credentials of the peer process connected to a Unix domain socket. The Linux `ucred` structure contains PID, UID and GID. The credentials reflect those in effect at connection time (for the applicable connect/listen/socketpair operation). It is available for connected AF_UNIX stream sockets and specified socket-pair cases.

Source: Linux `unix(7)`: https://man7.org/linux/man-pages/man7/unix.7.html

### 3.2 Java API limitation

Java exposes `jdk.net.ExtendedSocketOptions.SO_PEERCRED` as a read-only socket option whose value is a `UnixDomainPrincipal`. That type represents the peer's user and group; the standard Java API does not expose the Linux peer PID through this option.

The option is documented as available since Java 16. It throws `SocketException` if queried on an unconnected Unix-domain socket.

Sources:
- Java 17 ExtendedSocketOptions: https://docs.oracle.com/en/java/javase/17/docs/api/jdk.net/jdk/net/ExtendedSocketOptions.html
- OpenJDK API source: https://github.com/openjdk/jdk/blob/master/src/jdk.net/share/classes/jdk/net/ExtendedSocketOptions.java

**Design consequence:** Do not design a Java Gateway that relies on retrieving the peer PID through the standard `SO_PEERCRED` API. A native/JNI/JNA path would be a separate implementation choice with additional complexity and must not be assumed.

### 3.3 Identity granularity and limits

- UID/GID can distinguish workloads only if their effective peer credentials are deliberately distinct and stable at the Gateway boundary.
- Two workloads using the same effective UID/GID are not distinguishable by the Java `UnixDomainPrincipal` result.
- Linux PID is not a durable workload identity. It is process-scoped and can change on restart; Java's standard API does not expose it here in any case.
- A UID/GID pair identifies an OS security principal, not a cryptographically attested container image, deployment, task, or executable.
- If an attacker compromises a workload running under an allowed UID, peer-credential authentication cannot distinguish the compromised process from the legitimate process using that same UID.
- If multiple processes in one workload share a UID, this mechanism intentionally authenticates the OS principal, not each process separately.

### 3.4 Docker boundary dependencies

Docker user-namespace modes affect how container UIDs/GIDs map to host IDs:
- In `userns-remap`, container IDs are mapped into subordinate host ID ranges.
- In rootless mode, container IDs are mapped differently; container UID 0 maps to the host UID running rootless Docker, and other IDs map into subordinate ranges.
- Bind-mounted filesystem ownership and permissions must be considered together with those mappings.

Sources:
- Docker rootless UID/GID mapping: https://docs.docker.com/engine/security/rootless/uid-gid-mapping
- Docker user namespace remapping: https://docs.docker.com/engine/security/userns-remap
- Docker rootless mode: https://docs.docker.com/engine/security/rootless/

**Design consequence:** A design cannot assume that a container's configured numeric UID is the same UID observed by a host-side Gateway. The actual Docker mode, user namespace configuration, socket location, and process credentials must be known before mapping a peer to a workload registry entry.

### 3.5 Socket access and mount boundary

A Unix socket is useful only if access to its filesystem path is controlled. Docker bind mounts are read-write by default unless explicitly configured read-only. A mounted socket path or parent directory can therefore become an access-control boundary that must be intentionally designed and inspected.

Sources:
- Docker bind mounts: https://docs.docker.com/engine/storage/bind-mounts/
- Docker Engine security: https://docs.docker.com/engine/security/

A read-only mount of a socket path is not a general substitute for controlling who can connect to the socket. The relevant controls include directory traversal permissions, socket permissions, ownership, group membership, mount exposure, and the host/container namespace arrangement.

### 3.6 Strengths

- Local IPC; no network listener or per-agent TLS certificate lifecycle is required.
- Kernel-supplied peer credentials cannot be replaced merely by changing an HTTP header or request body.
- Can be operationally small if the host and container UID/GID model is simple and stable.
- Potentially suitable for a single-host trust boundary where all callers are local.

### 3.7 Weaknesses / failure modes

- Java's standard API exposes user/group, not PID.
- Same-UID workloads collapse into the same identity class.
- Container identity is not directly supplied; Docker namespace and mapping configuration must be part of the trust model.
- A compromised process running as an allowed UID inherits that principal's ability to connect.
- Socket mount exposure or overly broad group permissions can grant unintended callers access.
- Host-root or Docker-daemon compromise is outside the protection offered by this mechanism.

### 3.8 Minimum conditions before this option could be accepted

1. Gateway and workload socket topology is documented and host-local.
2. Each separately authorized workload has a distinct effective peer UID (or a deliberately designed group model whose co-members share the same trust level).
3. Docker UID/GID mappings are explicit and verified for the actual deployment mode.
4. Only intended workloads can reach the socket; no broad shared socket mount or permissive group grants.
5. The Gateway maps observed OS principals to a trusted workload registry; it never trusts caller-supplied workload IDs.
6. Missing, unmapped, or ambiguous peer credentials fail closed.
7. Threat model explicitly accepts that compromise of an allowed UID means compromise of that workload identity.
8. Task Credential binding is checked against the Gateway-authenticated principal.

## 4. Option B — TCP + mutual TLS (mTLS)

### 4.1 What mTLS provides

Java JSSE supports TLS, server authentication, and optional client authentication. With client authentication required and correctly configured, the server validates the client's certificate chain and the client demonstrates possession of the corresponding private key during the TLS handshake.

JSSE provides key managers, trust managers, SSL contexts, and socket APIs for this purpose.

Source: Java 17 JSSE Reference Guide: https://docs.oracle.com/en/java/javase/17/security/java-secure-socket-extension-jsse-reference-guide.html

### 4.2 What mTLS does not provide by itself

- A valid certificate proves possession of its private key and that the certificate chains to a trusted issuer; it does not prove that the process is uncompromised.
- If multiple containers can read or use the same private key, they can present the same certificate identity.
- A certificate subject or SAN must be mapped to a platform-controlled workload registry; arbitrary certificate strings must not directly grant permissions.
- Certificate issuance, delivery, storage, renewal, rotation, revocation, and emergency response become part of the platform's operational security responsibilities.
- TLS authenticates the connection endpoint. It does not replace task authorization, approval binding, or per-action policy evaluation.

### 4.3 Strengths

- Cryptographic proof of private-key possession.
- Natural fit for TCP and multi-host communication.
- Certificate identity can be distinct per workload, provided private keys are distinct and protected.
- Mature Java support through standard JSSE APIs.
- Can bind a Task Credential to the authenticated client certificate (for example, through a certificate thumbprint claim or equivalent server-side binding), subject to careful protocol design.

### 4.4 Weaknesses / failure modes

- Private-key leakage or shared key mounts collapse workload separation.
- A compromised workload can use its own key while it remains available to that process.
- Certificate lifecycle and issuer security introduce operational complexity.
- Revocation behavior depends on the chosen certificate validation and distribution design; it must not be assumed instantaneous.
- A misconfigured trust store, permissive client-auth setting, missing identity-to-registry mapping, or incorrect certificate validation can undermine the design.
- TLS termination at an intermediary changes which component actually authenticates the workload. Forwarded identity headers are not equivalent to direct client-certificate authentication unless the proxy-to-Gateway trust boundary is separately secured.

### 4.5 Minimum conditions before this option could be accepted

1. Client authentication is mandatory at the Gateway; anonymous TLS clients are rejected.
2. Each workload has a distinct client keypair and certificate identity.
3. Private keys are not shared across unrelated workloads and are not exposed through broad writable mounts.
4. Certificate identity maps to a platform-controlled workload registry.
5. Issuer, trust roots, validity periods, renewal, revocation and emergency key-compromise procedures are documented.
6. Gateway validates the intended certificate identity and rejects unknown, expired, revoked or wrongly scoped identities.
7. If a reverse proxy terminates TLS, the proxy becomes an explicit trusted authentication boundary; identity propagation is authenticated and cannot be spoofed by clients.
8. Task Credential binding is checked against the actual authenticated client certificate, not a caller-provided identifier.

## 5. Comparative assessment

| Dimension | UDS + SO_PEERCRED | TCP + mTLS |
|---|---|---|
| Local single-host IPC | Strong fit | Works, but adds TLS machinery |
| Multi-host communication | Not a fit | Strong fit |
| Identity primitive | Kernel OS user/group | Certificate + private-key possession |
| Java standard API | User/group only; no PID | Mature JSSE support |
| Per-workload separation | Requires distinct effective OS principals | Requires distinct, protected private keys/certificates |
| Docker-specific dependencies | UID/GID mapping, socket mount and filesystem permissions | Key/certificate delivery and network exposure |
| Credential lifecycle | OS account/socket lifecycle | PKI issuance, rotation, revocation |
| Compromised workload | Can act as its allowed UID | Can use its own accessible private key |
| Main operational risk | Incorrect OS/container boundary assumptions | Key custody and certificate lifecycle errors |
| Main identity limitation | OS principal is not container attestation | Certificate possession is not process integrity/attestation |

## 6. Threat model and adversarial scenarios

The following are design-level expected outcomes, not executed tests.

| Scenario | UDS + SO_PEERCRED | mTLS |
|---|---|---|
| Caller sends a forged `workload_id` in JSON/header | Ignore caller claim; use kernel peer principal | Ignore caller claim; use verified certificate identity |
| Caller has no socket permission | Connection denied / Gateway denies | Not applicable |
| Caller uses an unmapped UID/GID | Deny | Not applicable |
| Two agents share the same effective UID/GID | Cannot reliably distinguish; reject ambiguous mapping | Not applicable |
| Two agents share one client private key | Not applicable | Cannot distinguish; reject shared-key design |
| Agent B obtains Agent A's socket access | B may act as the OS principal permitted by socket/UID controls; boundary failure | Not applicable |
| Agent B obtains Agent A's private key | Not applicable | B can impersonate A; key-custody failure |
| Workload process is compromised | Attacker can use that process's OS principal | Attacker can use that workload's key while accessible |
| Gateway cannot retrieve/validate identity | Fail closed | Fail closed |
| Task Credential is bound to workload A but authenticated principal is B | Deny | Deny |
| Gateway is reached through an identity-terminating proxy | Not applicable to local UDS path | Proxy must be an explicit trusted identity boundary |
| Docker host/root or daemon is compromised | Out of scope for this boundary; assume compromised | Out of scope for this boundary; assume compromised |

## 7. Preliminary evaluation

### 7.1 UDS + SO_PEERCRED

**Assessment:** Candidate for further design evaluation only if the real deployment can enforce distinct effective OS identities and tightly scoped socket access.

The Java API limitation materially narrows the available identity signal to user/group. Therefore the design must not claim per-process identification through standard Java `SO_PEERCRED`.

### 7.2 mTLS

**Assessment:** Stronger fit when communication must cross host boundaries or when per-workload cryptographic identity is required. It is not automatically safer if private keys are shared, mounted broadly, or accessible to compromised workloads.

### 7.3 No final selection

For a single-host Docker-first deployment, UDS may be operationally simpler. However, that simplicity is conditional on a verified UID/GID and socket-permission model. mTLS has a clearer cryptographic workload credential but a heavier key lifecycle.

**Current decision: OPEN.** There is insufficient evidence about the actual Gateway topology, Docker user namespace mode, UID/GID assignments, socket mounts, and key custody design to select either mechanism.

## 8. Required evidence before decision

The following information must be established from the intended platform deployment design (not assumed):

1. Will Tool Gateway run on the host or in a dedicated container?
2. Will agents communicate with it over a Unix socket or a Docker network?
3. Which Docker mode is intended: rootful, rootless, or `userns-remap`?
4. Are agent containers assigned distinct host-visible effective UIDs/GIDs?
5. Can any untrusted container access the Gateway socket path or its parent directory?
6. Is there a reverse proxy or other TLS termination layer?
7. Where would per-workload private keys live, and can agent containers read or export them?
8. What is the accepted threat model for a compromised agent container and a compromised Docker host?

No inspection or change of the active VPS is authorized by this document. Evidence gathering must remain documentary until Stage 0 is closed and a separate approval is given.

## 9. Security acceptance tests to preserve for later implementation

1. Missing peer credentials or failed TLS client authentication → Deny.
2. Unknown OS principal or unknown certificate identity → Deny.
3. Same effective UID/GID assigned to distinct workload identities → configuration rejected or identity treated as ambiguous.
4. Caller-supplied workload identity conflicts with authenticated identity → caller claim ignored; mismatch denied.
5. Task Credential workload binding conflicts with authenticated identity → Deny.
6. Socket path exposed to an unauthorized container → access denied.
7. Client private key shared across unrelated workloads → deployment configuration rejected.
8. Expired/revoked certificate → Deny according to documented revocation semantics.
9. Gateway identity lookup or trust-store failure → Fail closed.
10. Compromised workload cannot access another workload's identity material.
11. Proxy-terminated TLS cannot be bypassed with forged identity headers.
12. All decisions record authenticated identity source and mapped workload ID without logging private key material or bearer credentials.

## 10. Decision record

| Topic | Status |
|---|---|
| Workload Authentication separate from Task Credential | ACCEPTED DIRECTION |
| UDS + SO_PEERCRED | CANDIDATE — conditional |
| Java SO_PEERCRED PID access | NOT AVAILABLE through standard Java API |
| Distinct effective OS identity per workload | REQUIRED if UDS is selected |
| mTLS | CANDIDATE — stronger multi-host fit |
| Unique protected keypair per workload | REQUIRED if mTLS is selected |
| SPIFFE/SPIRE | DEFERRED; revisit if automated issuance/rotation/attestation needs justify it |
| Concrete mechanism | OPEN |
| Docker deployment assumptions | UNKNOWN / NOT VERIFIED |
| Current VPS configuration | NOT INSPECTED |
| Implementation / prototype / benchmark | NOT AUTHORIZED |

## 11. Revisit triggers

Re-evaluate mTLS (and potentially SPIFFE/SPIRE) if:
- Gateway or agents move to multiple hosts;
- workloads run across heterogeneous execution providers;
- workload certificate issuance and rotation become a recurring operational burden;
- stronger cryptographic workload identity is required beyond local OS principals;
- a trust boundary must span network segments.

Re-evaluate UDS if:
- workload count or isolation model makes unique UID/GID management impractical;
- Gateway must be accessed remotely;
- socket mount and filesystem permission management becomes too complex;
- the platform requires process/image-level attestation rather than OS-principal authentication.

## 12. Sources

1. Linux man-pages, `unix(7)`: https://man7.org/linux/man-pages/man7/unix.7.html
2. Java SE 17, `ExtendedSocketOptions`: https://docs.oracle.com/en/java/javase/17/docs/api/jdk.net/jdk/net/ExtendedSocketOptions.html
3. OpenJDK `ExtendedSocketOptions.java`: https://github.com/openjdk/jdk/blob/master/src/jdk.net/share/classes/jdk/net/ExtendedSocketOptions.java
4. Docker, Rootless mode UID/GID mapping: https://docs.docker.com/engine/security/rootless/uid-gid-mapping
5. Docker, User namespace remapping: https://docs.docker.com/engine/security/userns-remap
6. Docker, Rootless mode: https://docs.docker.com/engine/security/rootless/
7. Docker, Bind mounts: https://docs.docker.com/engine/storage/bind-mounts/
8. Docker, Engine security: https://docs.docker.com/engine/security/
9. Oracle Java SE 17, JSSE Reference Guide: https://docs.oracle.com/en/java/javase/17/security/java-secure-socket-extension-jsse-reference-guide.html

---
**Final status:** Research document only. No technology selected, no implementation performed, no tests executed, and no Stage 0 / VPS / R0 / DailyBot runtime or trading-code changes made.
