import { verifyPassword, newSessionToken, hashSessionToken, isValidStaffPassword } from "../utils/passwords.js";
import { asyncRoute, httpError } from "../utils/http-errors.js";
import { rateLimit } from "../middleware/security.js";
import { clearSessionCookie, issueCsrfCookie, requireCsrf, requireUser, setSessionCookie, readCookie, SESSION_COOKIE } from "../middleware/auth.js";

function publicUser(user) {
  return { email: user.email, role: user.role, displayName: user.displayName || user.display_name || "" };
}

export function authRoutes(router) {
  router.use(requireCsrf);
  router.get("/csrf", (req, res) => {
    const existing = readCookie(req, "radar_csrf");
    const token = existing || issueCsrfCookie(res, req.app.locals.config);
    res.json({ token });
  });

  router.post("/login", rateLimit({ windowMs: 15 * 60_000, max: 20 }), asyncRoute(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!isValidStaffPassword(password)) {
      throw httpError(400, "گذرواژه باید بین ۸ تا ۲۰۰ نویسه باشد.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw httpError(401, "ایمیل یا گذرواژه نادرست است.");
    }
    const user = req.app.locals.db.prepare("SELECT id, email, password_hash, display_name, role_id FROM users WHERE email = ?").get(email);
    const valid = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !valid || !["admin", "manager"].includes(user.role_id)) {
      throw httpError(401, "ایمیل یا گذرواژه نادرست است.");
    }
    const session = newSessionToken();
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    req.app.locals.db.prepare("INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(user.id, session.hash, expires, new Date().toISOString());
    setSessionCookie(res, session.token, req.app.locals.config);
    res.json({ email: user.email, role: user.role_id, displayName: user.display_name });
  }));

  router.post("/logout", (_req, res) => {
    const token = readCookie(_req, SESSION_COOKIE);
    if (token) _req.app.locals.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(token));
    clearSessionCookie(res, _req.app.locals.config);
    res.json({ ok: true });
  });

  router.get("/me", requireUser, (req, res) => {
    res.json(publicUser(req.user));
  });
}
