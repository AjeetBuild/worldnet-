# Android client — planned integration boundary

The native Android application and `VpnService` are **not implemented in this MVP**. This directory documents the next independently testable stage; it intentionally contains no service that can claim to route traffic.

## Required implementation order

1. Create a Kotlin Android app and authenticate against the WorldNet API over HTTPS.
2. Register a randomly generated, app-scoped device UUID; keep account credentials in Android Keystore-backed storage and revoke the device on sign-out.
3. Implement authenticated pairing code and QR requests, target approval, expiration, and revocation using the existing API.
4. Add an explicit user action that calls `VpnService.prepare()` and handles Android's consent result. Permission alone is not a connected tunnel.
5. Implement a foreground `VpnService` only after the control plane and gateway exist. Establish the data plane, route traffic through an authorized peer/relay, expose measured byte counters, and stop on revocation, failure, or user action.
6. Validate background restrictions, foreground-service declarations, battery behavior, carrier rules, and connectivity on physical devices and supported Android releases.

Never build a fake VPN state or direct the TUN interface into a black hole. Until steps 4–6 and the corresponding backend gateway are implemented and tested, the Android UI must state **“VPN Infrastructure Not Configured.”** See [architecture stages](../docs/ARCHITECTURE.md) and [security requirements](../docs/SECURITY.md).
