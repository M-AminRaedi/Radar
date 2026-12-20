import http from "node:http";
import https from "node:https";

const hopByHopHeaders = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
];

function stripHopByHopHeaders(headers) {
  const result = { ...headers };
  const connectionHeaders = String(headers.connection || "")
    .split(",")
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean);

  for (const header of [...hopByHopHeaders, ...connectionHeaders]) {
    delete result[header];
  }
  return result;
}

function getTarget(req) {
  const configuredOrigin = process.env.RADAR_API_ORIGIN;
  if (!configuredOrigin) {
    const error = new Error("RADAR_API_ORIGIN is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const origin = new URL(configuredOrigin);
  if (
    !["http:", "https:"].includes(origin.protocol)
    || origin.username
    || origin.password
    || origin.pathname !== "/"
    || origin.search
    || origin.hash
    || (process.env.VERCEL && origin.protocol !== "https:")
  ) {
    const error = new Error("RADAR_API_ORIGIN must be an HTTPS origin without a path.");
    error.statusCode = 503;
    throw error;
  }

  const target = new URL(req.url, origin);
  if (target.origin !== origin.origin) {
    const error = new Error("The requested API destination is invalid.");
    error.statusCode = 400;
    throw error;
  }
  return target;
}

export default function handler(req, res) {
  let target;
  try {
    target = getTarget(req);
  } catch (error) {
    res.statusCode = error.statusCode || 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ message: error.message }));
    return;
  }

  const headers = stripHopByHopHeaders(req.headers);
  headers.host = target.host;
  const transport = target.protocol === "https:" ? https : http;
  const upstream = transport.request(target, {
    method: req.method,
    headers
  }, (upstreamResponse) => {
    res.statusCode = upstreamResponse.statusCode || 502;
    for (const [name, value] of Object.entries(stripHopByHopHeaders(upstreamResponse.headers))) {
      if (value !== undefined) res.setHeader(name, value);
    }
    upstreamResponse.pipe(res);
  });

  upstream.setTimeout(30_000, () => {
    upstream.destroy(new Error("API backend request timed out."));
  });
  upstream.on("error", (error) => {
    console.error("API backend proxy request failed.", { code: error.code || "UPSTREAM_ERROR" });
    if (res.headersSent) {
      res.destroy(error);
      return;
    }
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ message: "ارتباط با سرور API برقرار نشد." }));
  });
  req.pipe(upstream);
}
