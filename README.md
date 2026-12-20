# WorldNet Hotspot

**Connect Beyond Distance** — a truthful, security-first internet-sharing project.

> **MVP status:** authentication and device pairing are implemented as the first stage. VPN forwarding is not implemented or deployed. The app reports **“VPN Infrastructure Not Configured”** and never simulates tunnel status, speed, or transferred bytes. A real share requires an Android `VpnService`, a provisioned gateway/relay, and device-level testing.

## What works today

- Email/password signup and login, email verification, password reset, and logout.
- PostgreSQL-backed accounts and device registration; password hashes use scrypt.
- Short-lived, one-use eight-digit pairing codes and separate 256-bit QR pairing tokens.
- Authenticated pairing requests that require approval by the target account.
- Rate-limited pairing attempts, expiring requests, device revocation, and connection revocation.
- Responsive web dashboard with a static offline shell, QR display, camera scanning where `BarcodeDetector` is supported, and device/connection screens.
- Two native Android APK variants for nearby hotspot QR sharing: **Share** displays an expiring local pairing QR for a hotspot enabled in Android settings; **Receive** scans it with CameraX/ML Kit and requests Android's approval to join. Receiver network scans, OS-reported Wi-Fi status/app traffic counters, and opt-in one-time GPS distance are available; GPS distance is not a coverage indicator.
- Honest tunnel status; tunnel, usage, and admin pages disclose that infrastructure is not configured.

Email delivery is intentionally a development-only placeholder: outside production, verification/reset tokens are returned by the API. In production, configure an email delivery provider before enabling user signup. Admin access is granted only by setting a user's `role` in the database.

The GitHub Pages URL hosts the web preview only. It does not host the API, PostgreSQL, or Redis, so signup, pairing, and remote tunnel controls are unavailable there until the backend is deployed and configured. Connecting to a local Wi-Fi network is handled by the native Android app, not by the website.

## Run locally

Requirements: Node.js 20.19+ and Docker Compose.

1. Copy `backend/.env.example` to `backend/.env`. Set a unique `SESSION_SECRET` of at least 32 characters.
2. Start dependencies with `docker compose up -d postgres redis`.
3. Install packages and apply the schema:

   ```sh
   npm ci
   npm run migrate
   ```

4. Start API and web app:

   ```sh
   npm run dev
   ```

5. Open <http://localhost:5173>. During local development, sign up, follow the verification link shown by the app, and use a second browser/profile to test pairing.

The API listens on `http://localhost:3000`; PostgreSQL and Redis are available on their standard local ports. `web/.env.example` documents the optional API URL override.

## Project layout

```text
backend/       Express/TypeScript API, migrations, focused tests
web/           React/TypeScript responsive PWA-ready dashboard
android/       Android hotspot Share/Receive APKs and planned VPN stages
docs/          Architecture, security, and deployment stages
```

## Production and VPN roadmap

Read [the architecture and staged delivery plan](docs/ARCHITECTURE.md), [security notes](docs/SECURITY.md), and [deployment guide](docs/DEPLOYMENT.md) before exposing the service publicly. The current implementation is an authentication/pairing MVP, not production-ready remote internet sharing. A tunnel requires independently testable Android `VpnService` work, authenticated key provisioning, a WireGuard-compatible gateway/relay, traffic routing, firewalling, TURN/STUN or another reachable path, reconnection, and real-device/carrier testing. None of those are claimed as complete.

## Tests

```sh
npm test
npm run migrate
npm run test:e2e -w backend
npm run build
```

`npm run test:e2e -w backend` requires the PostgreSQL and Redis services above and a completed build. Use a disposable local database for integration testing.
