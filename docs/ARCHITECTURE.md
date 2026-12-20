# Architecture and staged implementation

## Current stage: accounts and approved pairing

```text
Browser ── HTTP-only session cookie ──> Express / TypeScript API
                                          ├── PostgreSQL: accounts, devices, approvals, audit
                                          └── Redis: expiring pairing grants and rate limits
```

Registration and login use password hashes derived with Node's scrypt; the API issues a signed, seven-day HTTP-only, same-site cookie. Logging out and resetting a password increment a server-side session version, invalidating previously issued cookies. Production cookies are marked `Secure`. A production deployment must use HTTPS and a narrowly scoped `FRONTEND_ORIGIN`.

An authenticated device creates a random eight-digit, ten-minute code and a separate random 256-bit QR token. Redis stores only the QR token's SHA-256 digest. Both entry paths resolve to the same short-lived grant; either can be consumed only once. The requester's own authenticated session and registered device are required, and the target account must explicitly approve the request before a durable device relationship is created. Pairing grants no network route.

## Explicitly not implemented

- The Android app can request an existing Wi-Fi connection using Android's user-approved `WifiNetworkSpecifier` flow or open system Wi-Fi settings. No VPN gateway, relay, TURN/STUN service, WireGuard provisioning, tunnel, packet forwarding, Android VPN permission flow, or background VPN service is deployed.
- There is no measured speed or active traffic counter until a real tunnel reports byte counters.
- The dashboard always returns `configured: false` and **“VPN Infrastructure Not Configured”** for tunnel status. “Start sharing” returns HTTP 503; it does not pretend to connect.
- Verification and password-reset emails are not delivered yet. Development returns one-time tokens in API responses. Production email delivery must be integrated before `REQUIRE_EMAIL_VERIFICATION=true` is enabled.

## Delivery stages

1. **Foundation and pairing (implemented):** relational schema, sessions, account recovery token flow, device registration/revocation, expiring code/QR pairing, approval/rejection, and audit events.
2. **Native Android Wi-Fi client (implemented as a local-network MVP):** separate Share/Receive APK variants display and scan an expiring local QR, use CameraX/ML Kit for scanning, request a temporary app-scoped Wi-Fi connection with the system consent dialog, and show OS-reported Wi-Fi status, per-app UID byte counters, optional GPS and geographic distance. The eight-digit code is a local QR cross-check only, not sender authorization; there is no offline peer authentication protocol. GPS distance is not a Wi-Fi range indicator. **Not implemented:** authenticated Android account/device client, server-approved sender pairing, infrastructure management for outdoor bridges/mesh, Android `VpnService.prepare()` flow, foreground VPN service, or remote-sharing state machine. Never establish an empty TUN device or display a connected state without a working data plane.
3. **Tunnel control plane (not implemented):** authenticated short-lived provisioning, per-session key exchange, WireGuard-compatible peers, revocation propagation, relay selection, and independently testable gateway APIs. Private keys must be generated and retained on-device or in a hardware-backed store; do not send them to the web client.
4. **Traffic data plane (not implemented):** explicit routing/NAT/firewall policy, secure peer-to-peer path with a reachable authorized relay fallback, MTU/DNS handling, per-peer isolation, byte counters, bounded reconnection, and abuse controls.
5. **Compatibility and release (not implemented):** permission and background behavior on supported Android versions, carrier/Wi-Fi restrictions, multiple real devices, IPv4/IPv6, captive portals, failure recovery, load/security testing, and provider-specific rollout.

Never bypass carrier charges, Wi-Fi authentication, captive portals, or network access controls. Both devices need an existing network path to establish remote signaling and tunnel connectivity. Device A must have an uplink and Android VPN permission; device B must have initial connectivity. Sharing through a device's cellular, Wi-Fi, or tethered network is platform- and carrier-dependent.

## Database

`backend/migrations/001_initial.sql` defines users, devices, pairing requests, authorized relationships, VPN session and traffic counter records, relay inventory, and privacy-conscious audit events. Pairing grants and abuse-prevention counters are temporary Redis keys. The SQL migration can be applied with `npm run migrate`; a fresh Compose database applies it at initialization.
