# Deployment guide

## Local Compose

1. Copy `backend/.env.example` to `backend/.env`.
2. Replace `SESSION_SECRET` with a cryptographically random value; never deploy the example.
3. For non-local use, set a unique `POSTGRES_PASSWORD` and an exact `FRONTEND_ORIGIN` in the Compose environment.
4. Build and start:

   ```sh
   docker compose up --build
   ```

5. Open <http://localhost:8080>. Stop with `docker compose down`; persisted database data remains in volumes. `docker compose down -v` deletes local database data.

The Compose file starts PostgreSQL, Redis, the API, and a static web server. The database migration is applied only on the first initialization of an empty database volume. Back up data before upgrades.

## Manual development

Use the setup steps in the root README. To apply a schema change, add a new ordered SQL migration and update the migration runner/production procedure; do not silently edit an already-deployed schema.

## Production checklist

- Build immutable images and pin base images/dependencies using your organization's update process.
- Use a managed database and Redis or private, authenticated deployments; never expose database/cache ports publicly.
- Use HTTPS at a trusted ingress, set `NODE_ENV=production`, `REQUIRE_EMAIL_VERIFICATION=true` only after email delivery exists, and set exact frontend/API origin values.
- Inject session, database, mail, and infrastructure credentials from a secret manager. Do not commit `.env` files.
- Configure health checks, backups, logs/metrics, incident response, resource quotas, retention, and patching.
- Grant admin role manually to a verified account, for example:

  ```sql
  UPDATE users SET role = 'admin' WHERE email = 'operator@example.com';
  ```

- Do not market remote internet sharing as available until the Android service, tunnel gateway, actual routing, authentication/revocation, abuse controls, and supported-device matrix have been tested end-to-end.

The Compose configuration is a development reference, not a production-hardening profile. No VPN infrastructure is provisioned by this project.
