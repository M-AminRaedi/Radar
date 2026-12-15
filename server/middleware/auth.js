import { randomBytes, timingSafeEqual } from "node:crypto";
import { hasPermission } from "../../js/permissions.js";
import { hashSessionToken } from "../utils/passwords.js";
import { httpError } from "../utils/http-errors.js";

export const SESSION_COOKIE = "radar_session";
export const CSRF_COOKIE = "radar_csrf";

export function readCookie(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return "";
}

function secureFlag(config) {
  return config?.cookieSecure ? "; Secure" : "";
}

export function setSessionCookie(res, token, config) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${8 * 60 * 60}${secureFlag(config)}`);
}

export function clearSessionCookie(res, config) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag(config)}`);
}

export function issueCsrfCookie(res, config) {
  const token = randomBytes(32).toString("base64url");
  res.append("Set-Cookie", `${CSRF_COOKIE}=${encodeURIComponent(token)}; SameSite=Lax; Path=/; Max-Age=${8 * 60 * 60}${secureFlag(config)}`);
  return token;
}

export function requireCsrf(req, _res, next) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  const cookie = readCookie(req, CSRF_COOKIE);
  const header = String(req.headers["x-csrf-token"] || "");
  const left = Buffer.from(cookie);
  const right = Buffer.from(header);
  if (!cookie || left.length !== right.length || !timingSafeEqual(left, right)) {
    return next(httpError(403, "نشانهٔ امنیتی درخواست نامعتبر است."));
  }
  next();
}

export function loadSession(req, _res, next) {
  const token = readCookie(req, SESSION_COOKIE);
  req.user = null;
  if (!token) return next();
  const session = req.app.locals.db.prepare(`SELECT users.id, users.email, users.display_name, users.role_id, sessions.expires_at
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?`).get(hashSessionToken(token));
  if (!session || Date.parse(session.expires_at) <= Date.now()) {
    if (session) req.app.locals.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(token));
    return next();
  }
  req.user = {
    id: session.id,
    email: session.email,
    displayName: session.display_name,
    role: session.role_id
  };
  next();
}

export function requireUser(req, _res, next) {
  if (!req.user) return next(httpError(401, "برای این کار باید وارد شوید."));
  next();
}

export function requirePermission(permission) {
  return (req, _res, next) => {
    if (!req.user) return next(httpError(401, "برای این کار باید وارد شوید."));
    if (!hasPermission(req.user.role, permission)) return next(httpError(403, "نقش شما به این کار دسترسی ندارد."));
    next();
  };
}
