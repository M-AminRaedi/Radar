export function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
}

export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || "unknown";
    const recent = (hits.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) {
      res.setHeader("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ message: "درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید." });
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [entry, times] of hits) {
        if (times.every((time) => now - time >= windowMs)) hits.delete(entry);
      }
    }
    next();
  };
}

export function cors(config) {
  return (req, res, next) => {
    if (!config.corsOrigin) return next();
    const origin = req.get("Origin");
    const sameOrigin = origin === `${req.protocol}://${req.get("host")}`;
    if (origin && origin !== config.corsOrigin && !sameOrigin) {
      return res.status(403).json({ message: "مبدأ درخواست مجاز نیست." });
    }
    if (!origin || sameOrigin) return next();
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).end();
    next();
  };
}

export function blockPrivatePaths(req, res, next) {
  let pathName;
  try {
    pathName = decodeURIComponent(req.path).replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase();
  } catch {
    return res.status(400).end();
  }
  if (
    pathName.includes("..")
    || /^\/(server|node_modules|backups|supabase|tests|\.git|\.env)(\/|$|\.)/.test(pathName)
  ) {
    return res.status(404).end();
  }
  next();
}
