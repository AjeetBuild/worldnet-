CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  session_version INTEGER NOT NULL DEFAULT 0,
  email_verified_at TIMESTAMPTZ,
  verification_token_hash TEXT,
  verification_expires_at TIMESTAMPTZ,
  reset_token_hash TEXT,
  reset_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'My device',
  platform TEXT NOT NULL DEFAULT 'web',
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS devices_user_active_idx ON devices(user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS pairing_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  target_device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS pairing_target_pending_idx ON pairing_requests(target_device_id, created_at DESC) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  client_device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'authorized' CHECK (status IN ('authorized', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  CHECK (host_device_id <> client_device_id)
);
CREATE INDEX IF NOT EXISTS connections_host_active_idx ON connections(host_device_id) WHERE status = 'authorized';
CREATE INDEX IF NOT EXISTS connections_client_active_idx ON connections(client_device_id) WHERE status = 'authorized';
CREATE UNIQUE INDEX IF NOT EXISTS connections_active_pair_unique_idx
  ON connections (LEAST(host_device_id, client_device_id), GREATEST(host_device_id, client_device_id))
  WHERE status = 'authorized';

CREATE TABLE IF NOT EXISTS vpn_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_configured' CHECK (status IN ('provisioning', 'active', 'ended', 'not_configured')),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS traffic_statistics (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vpn_session_id UUID NOT NULL REFERENCES vpn_sessions(id) ON DELETE CASCADE,
  bytes_up BIGINT NOT NULL DEFAULT 0 CHECK (bytes_up >= 0),
  bytes_down BIGINT NOT NULL DEFAULT 0 CHECK (bytes_down >= 0),
  measured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS traffic_session_measured_idx ON traffic_statistics(vpn_session_id, measured_at DESC);

CREATE TABLE IF NOT EXISTS relay_servers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  endpoint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('healthy', 'degraded', 'offline', 'unconfigured')),
  last_health_check_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  subject_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at DESC);
