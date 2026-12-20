# Security notes

## Implemented controls

- Passwords use salted scrypt; they are never returned by the API.
- Session cookies are HTTP-only and same-site, expire after seven days, and become secure-only in production. Server-side session versions invalidate cookies after logout and password reset.
- Pairing requires an authenticated user and registered device on each side, an expiring one-use grant, and target-side approval. The QR secret is 256 random bits and is stored in Redis only as a SHA-256 digest.
- Pairing attempts, signups, sign-ins, and reset requests have Redis-backed per-IP rate limits.
- Pairing requests and grants expire. Users can revoke devices and approved relationships; revoking a device also revokes its relationships.
- SQL uses parameters for user-controlled values. Audit events avoid passwords, session values, pairing secrets, and traffic content.
- Tunnel status is not inferred from authorization records. No tunnel secrets or VPN configuration are shipped to the browser.

## Required before public launch

- Integrate a production email service for verification and reset delivery. Until then, keep signup limited to a trusted test environment; development token responses are disabled in production.
- Generate and store a unique `SESSION_SECRET` (at least 32 characters) using a secret manager. Rotate credentials and never use example values.
- Serve only over HTTPS, restrict origins, use private network access for PostgreSQL and Redis, enable managed backups and patching, and apply ingress/egress/firewall policy.
- Consider adding CSRF tokens/origin verification, account lockout and global abuse controls, MFA, key rotation, security headers, structured retention policies, and operational alerting before an internet-facing launch.
- Review dependencies, database roles, data retention, legal/privacy requirements, and a threat model. The current rate limiter is IP-based and requires correctly configured trusted proxies.
- Do not add a tunnel until peer identity, key lifecycle, gateway authorization, traffic isolation, DNS/IPv6 leak handling, failure semantics, revocation, and real-device tests are reviewed.

## Reporting

Report suspected vulnerabilities privately to the repository maintainers. Do not include real pairing codes, session cookies, reset tokens, or network credentials in issues.
