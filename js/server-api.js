export function isServerMode() {
  return globalThis.__AI_RADAR_SERVER === true;
}

function readCsrfCookie() {
  const match = document.cookie.match(/(?:^|; )radar_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : "";
}

async function csrfToken() {
  const existing = readCsrfCookie();
  if (existing) return existing;
  const response = await fetch("/api/auth/csrf", { credentials: "same-origin", headers: { Accept: "application/json" } });
  const body = await response.json();
  if (!response.ok || !body?.token) throw new Error(body?.message || "نشانهٔ امنیتی درخواست آماده نشد.");
  return body.token;
}

export async function api(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const method = String(options.method || "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && (path.startsWith("/api/admin") || path.startsWith("/api/auth"))) {
    headers["X-CSRF-Token"] = await csrfToken();
  }
  const response = await fetch(path, { credentials: "same-origin", ...options, headers });
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { message: text.slice(0, 180) };
    }
  }
  if (!response.ok) {
    const error = new Error(body?.message || `درخواست ناموفق بود (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return body;
}

export async function detectServer() {
  try {
    const health = await api("/api/health");
    return health?.backend === "sqlite";
  } catch {
    return false;
  }
}

export async function bootstrapServerStaff() {
  const server = await detectServer();
  globalThis.__AI_RADAR_SERVER = server;
  if (!server) {
    globalThis.__AI_RADAR_SERVER_USER = null;
    return false;
  }
  try {
    const me = await api("/api/auth/me");
    globalThis.__AI_RADAR_SERVER_USER = { email: me.email, role: me.role };
  } catch {
    globalThis.__AI_RADAR_SERVER_USER = null;
  }
  return true;
}
