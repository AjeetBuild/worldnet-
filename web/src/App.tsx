import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpFromLine, Bell, Check, ChevronDown, CircleHelp,
  Clock3, Copy, Gauge, Globe2, KeyRound, Link2, LoaderCircle, LockKeyhole, LogOut, Menu, MonitorSmartphone,
  QrCode, Radio, RefreshCw, ScanLine, Server, Settings, Shield, ShieldCheck, Smartphone, Users, Wifi,
  X, XCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { api, deviceId } from "./api";

type User = { id: string; email: string; display_name: string; role: "user" | "admin"; email_verified_at?: string | null };
type Device = { id: string; name: string; platform: string; last_seen_at: string; created_at: string };
type PairCode = { code: string; qrToken: string; expiresInSeconds: number };
type PairRequest = { id: string; status: string; expires_at: string; requester_device_id: string; requester_device_name: string; requester_email: string };
type Connection = { id: string; status: string; created_at: string; host_name: string; host_platform: string; host_email: string; client_name: string; client_platform: string; client_email: string };
type TunnelStatus = { configured: boolean; state: string; message: string; uploadBytes: number; downloadBytes: number; measuredAt: string | null };
type Page = "home" | "pair" | "receive" | "share" | "connections" | "usage" | "devices" | "profile" | "settings" | "help" | "admin";

const navigation: { page: Page; label: string; icon: typeof Globe2; group: string }[] = [
  { page: "home", label: "Overview", icon: Globe2, group: "Workspace" },
  { page: "pair", label: "My pairing code", icon: QrCode, group: "Workspace" },
  { page: "receive", label: "Connect a device", icon: Link2, group: "Workspace" },
  { page: "share", label: "Share internet", icon: Wifi, group: "Connections" },
  { page: "connections", label: "Connected devices", icon: Users, group: "Connections" },
  { page: "usage", label: "Data usage", icon: Activity, group: "Connections" },
  { page: "devices", label: "My devices", icon: MonitorSmartphone, group: "Account" },
  { page: "profile", label: "Profile", icon: ShieldCheck, group: "Account" },
  { page: "settings", label: "Settings", icon: Settings, group: "Account" },
  { page: "help", label: "Help & support", icon: CircleHelp, group: "Account" },
];

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [networkOnline, setNetworkOnline] = useState(navigator.onLine);
  const [authMode, setAuthMode] = useState<"login" | "signup" | "forgot" | "reset">("login");
  const [resetToken, setResetToken] = useState("");
  const [page, setPage] = useState<Page>("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [devices, setDevices] = useState<Device[]>([]);
  const [requests, setRequests] = useState<PairRequest[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [pairCode, setPairCode] = useState<PairCode | null>(null);
  const [tunnel, setTunnel] = useState<TunnelStatus | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [deviceResult, requestResult, connectionResult, tunnelResult] = await Promise.all([
        api<{ devices: Device[] }>("/devices"),
        api<{ requests: PairRequest[] }>("/pairing/requests"),
        api<{ connections: Connection[] }>("/connections"),
        api<TunnelStatus>("/tunnel/status"),
      ]);
      setDevices(deviceResult.devices);
      setRequests(requestResult.requests);
      setConnections(connectionResult.connections);
      setTunnel(tunnelResult);
    } catch (reason) {
      if (reason instanceof Error) setError(reason.message);
    }
  }, []);

  const registerDevice = useCallback(async () => {
    await api("/devices", {
      method: "POST",
      body: JSON.stringify({ deviceId, name: "This browser", platform: "web" }),
    });
  }, []);

  const loadUser = useCallback(async () => {
    try {
      const result = await api<{ user: User }>("/auth/me");
      setUser(result.user);
      await registerDevice();
      await refresh();
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [registerDevice, refresh]);

  useEffect(() => { void loadUser(); }, [loadUser]);

  useEffect(() => {
    const updateNetworkState = () => setNetworkOnline(navigator.onLine);
    window.addEventListener("online", updateNetworkState);
    window.addEventListener("offline", updateNetworkState);
    return () => {
      window.removeEventListener("online", updateNetworkState);
      window.removeEventListener("offline", updateNetworkState);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const reset = params.get("reset");
    if (reset) {
      setResetToken(reset);
      setAuthMode("reset");
      history.replaceState(null, "", "/");
    }
    const verifyToken = params.get("verify");
    if (!verifyToken) return;
    void api<{ user: User }>("/auth/verify-email", { method: "POST", body: JSON.stringify({ token: verifyToken }) })
      .then(async ({ user: verifiedUser }) => {
        setUser(verifiedUser);
        await registerDevice();
        await refresh();
        history.replaceState(null, "", "/");
        setNotice("Email verified. Your device is ready to pair.");
      })
      .catch((reason: Error) => setError(reason.message));
  }, [registerDevice, refresh]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [user, refresh]);

  async function handleAuth(mode: "login" | "signup" | "forgot" | "reset", values: Record<string, string>) {
    setError("");
    setNotice("");
    if (mode === "reset") {
      const result = await api<{ message: string }>("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: values.token, password: values.password }),
      });
      setResetToken("");
      setAuthMode("login");
      setNotice(result.message);
      return;
    }
    const route = mode === "signup" ? "/auth/signup" : mode === "forgot" ? "/auth/forgot-password" : "/auth/login";
    const result = await api<{ user?: User; developmentVerificationToken?: string; developmentResetToken?: string; message?: string }>(route, {
      method: "POST", body: JSON.stringify(values),
    });
    if (result.user && result.user.email_verified_at) {
      setUser(result.user);
      await registerDevice();
      await refresh();
    } else if (result.user && !result.user.email_verified_at && !result.developmentVerificationToken) {
      setNotice("Check your email for a verification link before signing in.");
    } else if (result.developmentVerificationToken) {
      const verify = await api<{ user: User }>("/auth/verify-email", {
        method: "POST", body: JSON.stringify({ token: result.developmentVerificationToken }),
      });
      setUser(verify.user);
      await registerDevice();
      await refresh();
      setNotice("Development email verification completed.");
    } else if (result.developmentResetToken) {
      setResetToken(result.developmentResetToken);
      setAuthMode("reset");
      setNotice("Development reset token ready. Choose a new password.");
    } else {
      setNotice(result.message ?? "If this account exists, password reset instructions will be sent.");
    }
  }

  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setPairCode(null);
      setPage("home");
    }
  }

  async function generateCode() {
    setError("");
    try {
      setPairCode(await api<PairCode>("/pairing/code", { method: "POST", body: JSON.stringify({ deviceId }) }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not generate a pairing code.");
    }
  }

  async function requestPairing(value: string, isToken = false) {
    setError("");
    setNotice("");
    try {
      await api("/pairing/requests", {
        method: "POST",
        body: JSON.stringify({ deviceId, ...(isToken ? { qrToken: value } : { code: value }) }),
      });
      setNotice("Request sent. The other user must approve it before a connection is authorized.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Pairing request could not be sent.");
    }
  }

  async function respondToRequest(id: string, decision: "approve" | "reject") {
    try {
      await api(`/pairing/requests/${id}/respond`, { method: "POST", body: JSON.stringify({ decision }) });
      setNotice(decision === "approve" ? "Device pairing approved." : "Request rejected.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update pairing request.");
    }
  }

  async function disconnect(id: string) {
    try {
      await api(`/connections/${id}`, { method: "DELETE" });
      setNotice("Device connection revoked.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not disconnect device.");
    }
  }

  async function startSharing() {
    try {
      await api("/tunnel/share/start", { method: "POST" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "VPN Infrastructure Not Configured");
    }
  }

  if (loading) return <Splash />;
  if (!user) return <AuthScreen mode={authMode} setMode={setAuthMode} onSubmit={handleAuth} error={error} notice={notice} resetToken={resetToken} />;

  const pageTitle = navigation.find((item) => item.page === page)?.label ?? "Administrator";
  const isHost = (connection: Connection) => connection.host_email === user.email;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup"><div className="brand-mark"><Globe2 size={21} /><span /></div><div><strong>worldnet</strong><small>HOTSPOT</small></div></div>
        <div className="workspace-pill"><span className="online-dot" /> PERSONAL WORKSPACE <ChevronDown size={14} /></div>
        {["Workspace", "Connections", "Account"].map((group) => (
          <section className="nav-group" key={group}>
            <p className="nav-caption">{group}</p>
            {navigation.filter((item) => item.group === group).map(({ page: target, label, icon: Icon }) => (
              <button className={`nav-item ${page === target ? "active" : ""}`} key={target} onClick={() => { setPage(target); setMenuOpen(false); setError(""); setNotice(""); }}>
                <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
                {target === "connections" && connections.length > 0 && <span className="nav-count">{connections.length}</span>}
              </button>
            ))}
            {group === "Account" && user.role === "admin" && (
              <button className={`nav-item ${page === "admin" ? "active" : ""}`} onClick={() => { setPage("admin"); setMenuOpen(false); }}>
                <Shield size={17} /><span>Admin dashboard</span>
              </button>
            )}
          </section>
        ))}
        <div className="sidebar-bottom">
          <div className="sidebar-status"><span className="status-dot muted" /><div><strong>VPN network</strong><small>Not configured</small></div><span className="status-pill">OFFLINE</span></div>
          <button className="account-row" onClick={() => setPage("profile")}><div className="avatar">{(user.display_name || user.email)[0].toUpperCase()}</div><div className="account-copy"><strong>{user.display_name || "Your account"}</strong><small>{user.email}</small></div><ChevronDown size={15} /></button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation">{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
          <div className="breadcrumbs"><span>WorldNet</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
          <div className="top-actions"><span className="top-connection"><span className={`status-dot ${networkOnline ? "muted" : ""}`} />{networkOnline ? "VPN not connected" : "Device offline"}</span><button className="icon-button" aria-label="Help" onClick={() => setPage("help")}><CircleHelp size={18} /></button><button className="icon-button" aria-label="Notifications" onClick={() => setPage("connections")}><Bell size={18} />{requests.length > 0 && <i />}</button><button className="avatar top-avatar" onClick={() => setPage("profile")}>{(user.display_name || user.email)[0].toUpperCase()}</button></div>
        </header>
        <div className="page-wrap">
          {error && <div className="alert alert-error"><XCircle size={17} />{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
          {notice && <div className="alert alert-success"><Check size={17} />{notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
          {page === "home" && <HomePage user={user} devices={devices} requests={requests} connections={connections} tunnel={tunnel} onNavigate={setPage} onGenerate={generateCode} onRespond={respondToRequest} />}
          {page === "pair" && <PairPage pairCode={pairCode} onGenerate={generateCode} />}
          {page === "receive" && <ReceivePage onRequest={requestPairing} />}
          {page === "share" && <SharePage tunnel={tunnel} connections={connections.filter(isHost)} onStart={startSharing} onDisconnect={disconnect} />}
          {page === "connections" && <ConnectionsPage connections={connections} currentEmail={user.email} onDisconnect={disconnect} requests={requests} onRespond={respondToRequest} />}
          {page === "usage" && <UsagePage />}
          {page === "devices" && <DevicesPage devices={devices} currentDeviceId={deviceId} onRefresh={refresh} onLogout={logout} />}
          {page === "profile" && <ProfilePage user={user} onSave={async (displayName) => { const result = await api<{ user: User }>("/profile", { method: "PATCH", body: JSON.stringify({ displayName }) }); setUser(result.user); setNotice("Profile updated."); }} onLogout={logout} />}
          {page === "settings" && <SettingsPage />}
          {page === "help" && <HelpPage />}
          {page === "admin" && <AdminPage />}
        </div>
      </main>
      {menuOpen && <button className="scrim" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}
    </div>
  );
}

function Splash() {
  return <div className="splash"><div className="splash-orbit"><Globe2 size={42} /></div><strong>WORLDNET</strong><span>CONNECT BEYOND DISTANCE</span><LoaderCircle className="spin" size={18} /></div>;
}

function AuthScreen({ mode, setMode, onSubmit, error, notice, resetToken }: {
  mode: "login" | "signup" | "forgot" | "reset";
  setMode: (mode: "login" | "signup" | "forgot" | "reset") => void;
  onSubmit: (mode: "login" | "signup" | "forgot" | "reset", values: Record<string, string>) => Promise<void>;
  error: string;
  notice: string;
  resetToken: string;
}) {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const staticPreview = import.meta.env.PROD && !import.meta.env.VITE_API_URL;
  const title = mode === "signup" ? "Create your account" : mode === "forgot" || mode === "reset" ? "Reset your password" : "Welcome back";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setLocalError("");
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    try { await onSubmit(mode, values); } catch (reason) { setLocalError(reason instanceof Error ? reason.message : "Something went wrong."); }
    finally { setBusy(false); }
  }
  return (
    <div className="auth-layout">
      <section className="auth-visual">
        <div className="brand-lockup auth-brand"><div className="brand-mark"><Globe2 size={21} /><span /></div><div><strong>worldnet</strong><small>HOTSPOT</small></div></div>
        <div className="auth-copy"><div className="eyebrow"><span className="pulse-dot" /> PRIVATE DEVICE NETWORK</div><h1>Connect beyond<br /><em>distance.</em></h1><p>Your trusted devices. Your permission. A connection you can actually verify.</p><div className="auth-globe"><div className="globe-sphere"><div className="globe-latitude" /><div className="globe-longitude" /><div className="globe-continent continent-one" /><div className="globe-continent continent-two" /><span className="globe-node node-one" /><span className="globe-node node-two" /><span className="globe-node node-three" /></div><div className="globe-ring ring-one" /><div className="globe-ring ring-two" /><div className="globe-signal signal-one">SECURE PAIRING</div><div className="globe-signal signal-two">END-TO-END</div></div></div>
        <div className="auth-foot"><span>ENCRYPTED BY DESIGN</span><span>·</span><span>YOU STAY IN CONTROL</span></div>
      </section>
      <section className="auth-form-side">
        <div className="auth-mobile-brand"><Globe2 size={23} /><strong>worldnet</strong></div>
        <div className="auth-card"><div className="auth-card-head"><span className="eyebrow">WORLDNET HOTSPOT</span><h2>{title}</h2><p>{mode === "signup" ? "Pair your devices with confidence." : mode === "forgot" ? "We'll send a secure reset link if the account exists." : mode === "reset" ? "Choose a new password for your account." : "Sign in to manage your trusted devices."}</p></div>
          {staticPreview ? <div className="preview-status">
            <div className="preview-status-icon"><Server size={19} /></div>
            <span className="eyebrow">WEBSITE PREVIEW</span>
            <h3>App services are not deployed yet</h3>
            <p>This GitHub Pages site hosts the web interface only. Sign-in, pairing, and approvals need the WorldNet API, PostgreSQL, and Redis to be deployed.</p>
            <div className="preview-infra"><span className="status-dot muted" /> VPN Infrastructure Not Configured</div>
            <p className="preview-wifi"><Wifi size={15} /> A website cannot turn on or join your phone's Wi-Fi hotspot. That requires a native Android app, Android permissions, and a real network tunnel.</p>
            <a className="button button-primary preview-link" href="https://github.com/AjeetBuild/worldnet-">View project and setup guide <ArrowRight size={16} /></a>
          </div> : <>
          {(error || localError) && <div className="alert alert-error"><XCircle size={17} />{localError || error}</div>}
          {notice && <div className="alert alert-success"><Check size={17} />{notice}</div>}
          <form onSubmit={submit} className="form-stack">
            {mode === "signup" && <label>Your name<input name="displayName" placeholder="Alex Morgan" autoComplete="name" required maxLength={80} /></label>}
            {(mode === "login" || mode === "signup" || mode === "forgot") && <label>Email address<input name="email" placeholder="you@example.com" type="email" autoComplete="email" required /></label>}
            {(mode === "login" || mode === "signup" || mode === "reset") && <label>{mode === "reset" ? "New password" : "Password"}<input name="password" placeholder="At least 12 characters" type="password" autoComplete={mode === "signup" || mode === "reset" ? "new-password" : "current-password"} minLength={12} maxLength={128} required /></label>}
            {mode === "reset" && <input type="hidden" name="token" value={resetToken} />}
            {mode === "login" && <button className="text-link forgot-link" type="button" onClick={() => setMode("forgot")}>Forgot password?</button>}
            <button className="button button-primary auth-submit" disabled={busy}>{busy ? <LoaderCircle size={17} className="spin" /> : mode === "forgot" ? "Send reset instructions" : mode === "reset" ? "Update password" : mode === "signup" ? "Create account" : "Sign in"}<ArrowRight size={17} /></button>
          </form>
          {(mode === "signup" || mode === "login") && <div className="auth-switch">{mode === "signup" ? "Already have an account?" : "New to WorldNet?"} <button className="text-link" onClick={() => setMode(mode === "signup" ? "login" : "signup")}>{mode === "signup" ? "Sign in" : "Create account"}</button></div>}
          {(mode === "forgot" || mode === "reset") && <button className="back-link" onClick={() => setMode("login")}><ArrowLeft size={15} /> Back to sign in</button>}
          <div className="auth-privacy"><LockKeyhole size={14} /> Your password is never shared with paired devices.</div>
          </>}
        </div><div className="auth-legal">By continuing, you agree to use WorldNet only on networks and devices you are authorized to access.</div>
      </section>
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function HomePage({ user, devices, requests, connections, tunnel, onNavigate, onGenerate, onRespond }: {
  user: User; devices: Device[]; requests: PairRequest[]; connections: Connection[]; tunnel: TunnelStatus | null;
  onNavigate: (page: Page) => void; onGenerate: () => void; onRespond: (id: string, decision: "approve" | "reject") => void;
}) {
  return <>
    <div className="welcome-line"><div><div className="eyebrow">YOUR PRIVATE NETWORK</div><h1>Good to see you, {user.display_name.split(" ")[0] || "there"} <span className="wave">✦</span></h1><p>Manage trusted devices and secure connections from one place.</p></div><div className="date-chip"><span className="online-dot" /> ALL SYSTEMS IDLE</div></div>
    <div className="hero-card"><div className="hero-content"><div className="hero-tag"><span className="pulse-dot" /> WORLDNET NETWORK</div><h2>Distance is just<br />a <em>detail.</em></h2><p>Pair your devices securely. Approve every connection.<br />Stay in control of your network.</p><div className="hero-actions"><button className="button button-primary" onClick={onGenerate}><QrCode size={17} /> Get pairing code</button><button className="button button-ghost" onClick={() => onNavigate("receive")}>Connect a device <ArrowRight size={16} /></button></div><div className="hero-trust"><ShieldCheck size={16} /> Device pairing is live <span>·</span> VPN routing not configured</div></div><div className="hero-art"><div className="hero-globe"><div className="hero-globe-grid" /><div className="hero-land land-a" /><div className="hero-land land-b" /><div className="hero-land land-c" /><div className="orbit-path" /><span className="orbit-point point-a" /><span className="orbit-point point-b" /><span className="orbit-point point-c" /><div className="globe-core" /></div><div className="art-label label-a"><span className="online-dot" /> PRIVATE</div><div className="art-label label-b"><ShieldCheck size={13} /> ENCRYPTED</div></div><div className="hero-grid-pattern" /></div>
    <div className="metric-grid">
      <MetricCard icon={MonitorSmartphone} label="YOUR DEVICES" value={String(devices.length).padStart(2, "0")} note={devices.length === 1 ? "1 device registered" : `${devices.length} devices registered`} tone="blue" />
      <MetricCard icon={Link2} label="TRUSTED CONNECTIONS" value={String(connections.length).padStart(2, "0")} note="Approved device relationships" tone="violet" />
      <MetricCard icon={Activity} label="TUNNEL STATUS" value={tunnel?.configured ? "Ready" : "Offline"} note={tunnel?.message ?? "Checking infrastructure…"} tone="orange" />
      <MetricCard icon={Gauge} label="DATA TRANSFERRED" value="—" note="Available when a real tunnel is active" tone="cyan" />
    </div>
    {requests.length > 0 && <div className="panel approvals-panel"><div className="panel-heading"><div><div className="eyebrow">ACTION REQUIRED</div><h3>Connection requests <span className="count-badge">{requests.length}</span></h3></div><button className="text-link" onClick={() => onNavigate("connections")}>View all <ArrowRight size={14} /></button></div><div className="request-list">{requests.slice(0, 3).map((request) => <RequestRow key={request.id} request={request} onRespond={onRespond} />)}</div></div>}
    <div className="lower-grid"><div className="panel quick-panel"><div className="panel-heading"><div><div className="eyebrow">GET STARTED</div><h3>Make your first connection</h3></div><span className="step-count">01 / 03</span></div><div className="setup-steps"><button className="setup-step done"><span className="step-icon"><Check size={16} /></span><span><strong>Create your account</strong><small>Your identity is verified and secure</small></span><Check className="step-check" size={16} /></button><button className="setup-step" onClick={onGenerate}><span className="step-icon"><QrCode size={16} /></span><span><strong>Pair a trusted device</strong><small>Share an expiring code to request access</small></span><ArrowRight className="step-arrow" size={16} /></button><button className="setup-step" onClick={() => onNavigate("share")}><span className="step-icon"><Radio size={16} /></span><span><strong>Check sharing availability</strong><small>VPN infrastructure is not yet configured</small></span><ArrowRight className="step-arrow" size={16} /></button></div></div>
      <div className="panel network-panel"><div className="panel-heading"><div><div className="eyebrow">NETWORK HEALTH</div><h3>Connection status</h3></div><span className="status-pill status-off">OFFLINE</span></div><div className="network-visual"><div className="network-orbit"><Globe2 size={30} /><span className="orbit-ping" /></div><div className="network-line" /><div className="network-server"><Server size={23} /></div></div><div className="network-status-copy"><strong>{tunnel?.message ?? "VPN Infrastructure Not Configured"}</strong><span>Pairing works independently; no VPN route is active.</span></div><button className="panel-link" onClick={() => onNavigate("share")}>View sharing status <ArrowRight size={15} /></button></div></div>
  </>;
}

function MetricCard({ icon: Icon, label, value, note, tone }: { icon: typeof Globe2; label: string; value: string; note: string; tone: string }) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}><Icon size={18} /></div><div className="metric-label">{label}</div><div className={`metric-value ${value === "Offline" ? "metric-offline" : ""}`}>{value}</div><div className="metric-note">{note}</div></div>;
}

function RequestRow({ request, onRespond }: { request: PairRequest; onRespond: (id: string, decision: "approve" | "reject") => void }) {
  return <div className="request-row"><div className="device-avatar"><Smartphone size={17} /></div><div className="request-copy"><strong>{request.requester_device_name}</strong><span>{request.requester_email} · Expires {new Date(request.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div><button className="button button-approve" onClick={() => onRespond(request.id, "approve")}><Check size={15} /> Approve</button><button className="button button-subtle" onClick={() => onRespond(request.id, "reject")}>Reject</button></div>;
}

function PairPage({ pairCode, onGenerate }: { pairCode: PairCode | null; onGenerate: () => void }) {
  const [copied, setCopied] = useState(false);
  const [seconds, setSeconds] = useState(pairCode?.expiresInSeconds ?? 0);
  useEffect(() => { setSeconds(pairCode?.expiresInSeconds ?? 0); }, [pairCode]);
  useEffect(() => { if (!pairCode || seconds <= 0) return; const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000); return () => clearTimeout(timer); }, [pairCode, seconds]);
  async function copyCode() { if (!pairCode) return; await navigator.clipboard.writeText(pairCode.code); setCopied(true); setTimeout(() => setCopied(false), 1600); }
  return <><PageHeading eyebrow="SECURE DEVICE PAIRING" title="Your pairing code" description="Share this temporary code with someone you trust. They can request a connection, but only you can approve it." />
    <div className="pair-layout"><div className="panel pair-code-panel"><div className="panel-topline"><span className="live-tag"><span className="pulse-dot" /> ONE-TIME ACCESS</span><span className="expires"><Clock3 size={14} /> {pairCode && seconds > 0 ? `Expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "No active code"}</span></div><div className="pair-code-display">{pairCode ? pairCode.code.split("").map((digit, index) => <span className="code-digit" key={`${index}-${digit}`}>{digit}</span>) : "••••••••"}</div><p className="pair-hint">This code is single-use and expires after 10 minutes.</p><div className="pair-actions"><button className="button button-primary" onClick={onGenerate}><RefreshCw size={16} /> {pairCode && seconds > 0 ? "Generate new code" : "Generate pairing code"}</button>{pairCode && <button className="button button-ghost" onClick={() => void copyCode()}><Copy size={16} /> {copied ? "Copied" : "Copy code"}</button>}</div><div className="security-note"><ShieldCheck size={17} /><span><strong>Code is not a password.</strong> The other person must sign in on their own device, and your approval is always required.</span></div></div>
      <div className="panel qr-panel"><div className="eyebrow">SCAN TO PAIR</div><h3>Or use a secure QR</h3><p>QR includes a separate short-lived token; it does not contain your password or session.</p><div className="qr-box">{pairCode ? <QRCodeSVG value={`worldnet://pair?token=${pairCode.qrToken}`} size={174} bgColor="#ffffff" fgColor="#101a30" level="M" /> : <div className="qr-empty"><QrCode size={52} /><span>Generate a code to display QR</span></div>}</div><div className="qr-caption"><LockKeyhole size={13} /> PRIVATE PAIRING TOKEN</div></div></div>
    <div className="panel steps-panel"><div className="eyebrow">HOW IT WORKS</div><div className="pairing-steps"><div><span>01</span><strong>Share the code</strong><small>Send it to another signed-in user</small></div><ArrowRight size={16} /><div><span>02</span><strong>Review the request</strong><small>Confirm the user's account and device</small></div><ArrowRight size={16} /><div><span>03</span><strong>Approve access</strong><small>Revoke the relationship any time</small></div></div></div>
  </>;
}

function ReceivePage({ onRequest }: { onRequest: (value: string, isToken?: boolean) => void }) {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!scanning) return;
    let active = true;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const detectorConstructor = (window as Window & { BarcodeDetector?: new (options?: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!navigator.mediaDevices?.getUserMedia || !detectorConstructor) {
      setScanError("Camera QR scanning is not supported in this browser. Enter the eight-digit code instead.");
      setScanning(false);
      return;
    }
    const detector = new detectorConstructor({ formats: ["qr_code"] });
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then((media) => {
      stream = media;
      if (!active || !videoRef.current) { media.getTracks().forEach((track) => track.stop()); return; }
      videoRef.current.srcObject = media;
      void videoRef.current.play();
      const scan = async () => {
        if (!active || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const raw = codes[0]?.rawValue;
          if (raw) {
            const token = raw.startsWith("worldnet://") ? new URL(raw).searchParams.get("token") : null;
            if (token) { setScanning(false); onRequest(token, true); return; }
            setScanError("This QR is not a valid WorldNet pairing token.");
          }
        } catch { setScanError("Couldn't read that QR. Hold steady and try again."); }
        timer = window.setTimeout(() => void scan(), 350);
      };
      void scan();
    }).catch(() => { setScanError("Camera permission was denied. Enter the code manually instead."); setScanning(false); });
    return () => { active = false; if (timer) clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, [scanning, onRequest]);
  return <><PageHeading eyebrow="REQUEST ACCESS" title="Connect a device" description="Enter the code shared by someone you trust, or scan their QR. They must approve your request." />
    <div className="receive-layout"><div className="panel receive-panel"><div className="receive-icon"><Link2 size={21} /></div><div className="eyebrow">ENTER PAIRING CODE</div><h3>Enter the 8-digit code</h3><p>Codes expire after 10 minutes and can only be used once.</p><form className="receive-form" onSubmit={(event) => { event.preventDefault(); if (code.length === 8) { onRequest(code); setCode(""); } }}><input aria-label="Eight digit pairing code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" autoComplete="one-time-code" placeholder="00000000" /><button className="button button-primary" disabled={code.length !== 8}>Request access <ArrowRight size={16} /></button></form><div className="or-divider"><span /> OR <span /></div><button className="button button-ghost scan-button" onClick={() => { setScanError(""); setScanning(!scanning); }}>{scanning ? <X size={16} /> : <ScanLine size={16} />}{scanning ? "Stop camera" : "Scan QR code"}</button>{scanning && <div className="scanner-frame"><video ref={videoRef} muted playsInline /><div className="scanner-line" /></div>}{scanError && <p className="inline-error">{scanError}</p>}</div>
      <div className="panel receive-info"><div className="eyebrow">WHAT HAPPENS NEXT</div><h3>You stay in control</h3><div className="info-step"><span>1</span><div><strong>Send your request</strong><small>The code owner sees your account and device name.</small></div></div><div className="info-step"><span>2</span><div><strong>Wait for approval</strong><small>No connection is granted until they explicitly approve.</small></div></div><div className="info-step"><span>3</span><div><strong>Review real status</strong><small>Pairing authorizes a relationship—not an internet tunnel.</small></div></div><div className="notice-box"><Shield size={16} /><span>Both devices need their own internet access to establish a remote connection.</span></div></div></div>
  </>;
}

function SharePage({ tunnel, connections, onStart, onDisconnect }: { tunnel: TunnelStatus | null; connections: Connection[]; onStart: () => void; onDisconnect: (id: string) => void }) {
  return <><PageHeading eyebrow="SHARE INTERNET" title="Your connection, your rules" description="Choose when to share and disconnect any paired device. Tunnel forwarding is not available until the VPN gateway is deployed." />
    <div className="panel infra-banner"><div className="infra-icon"><Server size={21} /></div><div><strong>{tunnel?.message ?? "VPN Infrastructure Not Configured"}</strong><span>Device pairing works. No relay server or VPN route is currently provisioned.</span></div><span className="status-pill status-off">NOT READY</span></div>
    <div className="share-grid"><div className="panel share-control"><div className="eyebrow">SHARING CONTROLS</div><div className="share-big-icon"><Wifi size={29} /></div><h2>Internet sharing is off</h2><p>Enabling sharing requires an active Android VPN service and a configured gateway.</p><button className="button button-disabled" onClick={onStart}><Radio size={17} /> Start sharing</button><small className="disabled-caption">Unavailable until VPN infrastructure is deployed</small><div className="share-divider" /><div className="source-status"><span><span className="status-dot muted" /> Source internet</span><strong>Not measured</strong></div><div className="source-status"><span><Clock3 size={15} /> Active duration</span><strong>—</strong></div><div className="source-status"><span><ArrowUpFromLine size={15} /> Upload / download</span><strong>— / —</strong></div></div>
      <div className="panel share-devices"><div className="panel-heading"><div><div className="eyebrow">AUTHORIZED DEVICES</div><h3>{connections.length} paired device{connections.length === 1 ? "" : "s"}</h3></div><Users size={18} className="muted-icon" /></div>{connections.length ? connections.map((connection) => <ConnectionRow key={connection.id} connection={connection} currentEmail={connection.host_email} onDisconnect={onDisconnect} />) : <EmptyState icon={Users} title="No approved devices yet" text="Approve an incoming pairing request to see trusted devices here." />}</div></div>
  </>;
}

function ConnectionRow({ connection, currentEmail, onDisconnect }: { connection: Connection; currentEmail: string; onDisconnect: (id: string) => void }) {
  const host = connection.host_email === currentEmail;
  return <div className="connection-row"><div className="device-avatar"><Smartphone size={17} /></div><div className="connection-copy"><strong>{host ? connection.client_name : connection.host_name}</strong><span>{host ? connection.client_email : connection.host_email} · Paired {new Date(connection.created_at).toLocaleDateString()}</span></div><span className="status-pill status-authorized">AUTHORIZED</span><button className="icon-button disconnect-button" aria-label="Revoke connection" onClick={() => onDisconnect(connection.id)}><X size={16} /></button></div>;
}

function ConnectionsPage({ connections, currentEmail, onDisconnect, requests, onRespond }: { connections: Connection[]; currentEmail: string; onDisconnect: (id: string) => void; requests: PairRequest[]; onRespond: (id: string, decision: "approve" | "reject") => void }) {
  return <><PageHeading eyebrow="TRUSTED DEVICES" title="Connections" description="Pairing grants an approved device relationship. Revoke access at any time." action={<span className="status-pill status-authorized"><ShieldCheck size={13} /> {connections.length} AUTHORIZED</span>} />
    {requests.length > 0 && <div className="panel connection-section"><div className="panel-heading"><div><div className="eyebrow">PENDING APPROVAL</div><h3>Review requests</h3></div></div><div className="request-list">{requests.map((request) => <RequestRow key={request.id} request={request} onRespond={onRespond} />)}</div></div>}
    <div className="panel connection-section"><div className="panel-heading"><div><div className="eyebrow">DEVICE RELATIONSHIPS</div><h3>Approved devices</h3></div><button className="icon-button" aria-label="Refresh" onClick={() => location.reload()}><RefreshCw size={16} /></button></div>{connections.length ? connections.map((connection) => <ConnectionRow key={connection.id} connection={connection} currentEmail={currentEmail} onDisconnect={onDisconnect} />) : <EmptyState icon={Link2} title="No connections yet" text="Share your code or enter another user's code to request a trusted device pairing." />}</div></>;
}

function UsagePage() {
  const [usage, setUsage] = useState<{ configured: boolean; message: string; upload_bytes: string; download_bytes: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void api<typeof usage>("/usage").then(setUsage).catch((reason: Error) => setError(reason.message)); }, []);
  return <><PageHeading eyebrow="NETWORK ANALYTICS" title="Data usage" description="Traffic totals are sourced from measured tunnel counters, never estimated or generated." />
    <div className="panel usage-honesty"><div className="usage-lock"><Gauge size={23} /></div><div><div className="eyebrow">MEASURED TRAFFIC</div><h3>{usage?.message ?? "VPN Infrastructure Not Configured"}</h3><p>{error || "No VPN session is active, so transfer totals and speeds cannot be measured yet."}</p></div></div>
    <div className="usage-grid"><MetricCard icon={ArrowUpFromLine} label="UPLOADED" value="—" note="No active tunnel counters" tone="blue" /><MetricCard icon={ArrowDownToLine} label="DOWNLOADED" value="—" note="No active tunnel counters" tone="cyan" /><MetricCard icon={Activity} label="LIVE SPEED" value="—" note="Speed is not generated or estimated" tone="violet" /><MetricCard icon={Clock3} label="CONNECTION TIME" value="—" note="No active VPN session" tone="orange" /></div><div className="small-footnote"><ShieldCheck size={15} /> {usage?.configured ? `${usage.upload_bytes} bytes up · ${usage.download_bytes} bytes down` : "Statistics will appear only after a real tunnel reports byte counters."}</div>
  </>;
}

function DevicesPage({ devices, currentDeviceId, onRefresh, onLogout }: { devices: Device[]; currentDeviceId: string; onRefresh: () => void; onLogout: () => void }) {
  const [working, setWorking] = useState("");
  async function revoke(id: string) {
    if (!confirm(id === currentDeviceId ? "Revoke this browser? You will need to sign in again." : "Revoke this device and its connections?")) return;
    setWorking(id);
    try { await api(`/devices/${id}`, { method: "DELETE" }); if (id === currentDeviceId) onLogout(); else onRefresh(); }
    catch (error) { alert(error instanceof Error ? error.message : "Could not revoke device."); }
    finally { setWorking(""); }
  }
  return <><PageHeading eyebrow="ACCOUNT SECURITY" title="My devices" description="Review devices registered to your account and revoke any you no longer trust." /><div className="panel connection-section"><div className="panel-heading"><div><div className="eyebrow">REGISTERED DEVICES</div><h3>{devices.length} active device{devices.length === 1 ? "" : "s"}</h3></div><button className="icon-button" aria-label="Refresh devices" onClick={onRefresh}><RefreshCw size={16} /></button></div>{devices.map((device) => <div className="connection-row" key={device.id}><div className="device-avatar">{device.platform === "android" ? <Smartphone size={17} /> : <MonitorSmartphone size={17} />}</div><div className="connection-copy"><strong>{device.name} {device.id === currentDeviceId && <span className="you-tag">THIS DEVICE</span>}</strong><span>{device.platform.toUpperCase()} · Last active {new Date(device.last_seen_at).toLocaleString()}</span></div><button className="button button-subtle" disabled={working === device.id} onClick={() => void revoke(device.id)}>{working === device.id ? "Revoking…" : "Revoke"}</button></div>)}</div></>;
}

function ProfilePage({ user, onSave, onLogout }: { user: User; onSave: (name: string) => Promise<void>; onLogout: () => void }) {
  const [name, setName] = useState(user.display_name);
  const [saving, setSaving] = useState(false);
  return <><PageHeading eyebrow="YOUR ACCOUNT" title="Profile" description="Manage your account identity and sign-in session." /><div className="panel profile-panel"><div className="profile-large-avatar">{(user.display_name || user.email)[0].toUpperCase()}</div><div className="profile-meta"><h3>{user.display_name}</h3><span>{user.email}</span><span className="status-pill status-authorized"><ShieldCheck size={13} /> {user.email_verified_at ? "VERIFIED EMAIL" : "ACCOUNT ACTIVE"}</span></div><div className="profile-divider" /><form className="profile-form" onSubmit={async (event) => { event.preventDefault(); setSaving(true); try { await onSave(name); } finally { setSaving(false); } }}><label>Display name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required /></label><label>Email address<input value={user.email} readOnly /></label><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button></form><div className="profile-divider" /><div className="logout-row"><div><strong>Sign out</strong><small>End your current WorldNet session.</small></div><button className="button button-subtle" onClick={onLogout}><LogOut size={15} /> Sign out</button></div></div></>;
}

function SettingsPage() {
  const [allowNotifications, setAllowNotifications] = useState(false);
  return <><PageHeading eyebrow="PREFERENCES" title="Settings" description="Manage local app preferences. Security-critical changes always require server confirmation." /><div className="panel settings-panel"><div className="settings-row"><div className="settings-icon"><Bell size={18} /></div><div><strong>Connection request reminders</strong><small>Allow this browser to show notifications for pending approvals.</small></div><button className={`toggle ${allowNotifications ? "toggle-on" : ""}`} onClick={() => setAllowNotifications(!allowNotifications)} aria-label="Toggle notifications"><span /></button></div><div className="settings-row"><div className="settings-icon"><LockKeyhole size={18} /></div><div><strong>Session security</strong><small>Sessions use an HTTP-only cookie and expire after seven days.</small></div><span className="status-pill status-authorized">SECURE COOKIE</span></div><div className="settings-row"><div className="settings-icon"><Server size={18} /></div><div><strong>VPN infrastructure</strong><small>Gateway and relay configuration is managed by the service operator.</small></div><span className="status-pill status-off">NOT CONFIGURED</span></div></div></>;
}

function HelpPage() {
  return <><PageHeading eyebrow="WORLDNET SUPPORT" title="Help & support" description="Understand what pairing does—and what it does not do." /><div className="help-grid"><div className="panel help-card"><div className="help-icon"><KeyRound size={19} /></div><h3>Is the 8-digit code my password?</h3><p>No. It only creates a pairing request. Both users must sign in, and the receiving device owner must explicitly approve it.</p></div><div className="panel help-card"><div className="help-icon"><Wifi size={19} /></div><h3>Does pairing share internet?</h3><p>No. Pairing authorizes a device relationship only. A real Android VPN service and deployed gateway are required to route internet traffic.</p></div><div className="panel help-card"><div className="help-icon"><Globe2 size={19} /></div><h3>Why is VPN unavailable?</h3><p>{`The service currently reports “VPN Infrastructure Not Configured.” No relay, tunnel, speed, or transferred bytes are being simulated.`}</p></div><div className="panel help-card"><div className="help-icon"><ShieldCheck size={19} /></div><h3>When should I approve?</h3><p>Only approve devices and account emails you recognize. You can revoke the relationship or any registered device at any time.</p></div></div><div className="panel support-note"><CircleHelp size={18} /><div><strong>Need help with setup?</strong><span>Contact the project maintainer through the repository issue tracker. Do not send passwords, QR tokens, or pairing codes.</span></div></div></>;
}

function AdminPage() {
  const [stats, setStats] = useState<{ users: number; devices: number; activeTunnels: number; relays: { name: string; status: string }[]; auditLog: { action: string; created_at: string }[]; tunnelMessage: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void api<typeof stats>("/admin/overview").then(setStats).catch((reason: Error) => setError(reason.message)); }, []);
  return <><PageHeading eyebrow="RESTRICTED ACCESS" title="Admin dashboard" description="Operational health and privacy-conscious audit events." />{error && <div className="alert alert-error"><XCircle size={17} />{error}</div>}{stats && <><div className="usage-grid"><MetricCard icon={Users} label="REGISTERED USERS" value={String(stats.users)} note="Account records" tone="blue" /><MetricCard icon={MonitorSmartphone} label="ACTIVE DEVICES" value={String(stats.devices)} note="Not revoked" tone="violet" /><MetricCard icon={Activity} label="ACTIVE TUNNELS" value={String(stats.activeTunnels)} note="Real active session records" tone="orange" /><MetricCard icon={Server} label="RELAY SERVERS" value={String(stats.relays.length)} note={stats.tunnelMessage} tone="cyan" /></div><div className="panel connection-section"><div className="eyebrow">RECENT AUDIT EVENTS</div>{stats.auditLog.map((row, index) => <div className="audit-row" key={`${row.action}-${index}`}><ShieldCheck size={15} /><strong>{row.action}</strong><span>{new Date(row.created_at).toLocaleString()}</span></div>)}</div></>}</>;
}

function EmptyState({ icon: Icon, title, text }: { icon: typeof Globe2; title: string; text: string }) {
  return <div className="empty-state"><div><Icon size={23} /></div><strong>{title}</strong><span>{text}</span></div>;
}

export default App;
