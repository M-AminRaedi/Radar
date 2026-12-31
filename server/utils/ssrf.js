import http from "node:http";
import https from "node:https";
import net from "node:net";
import dns from "node:dns/promises";
import { httpError } from "./http-errors.js";

function ipv4ToInt(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidr(ip, base, bits) {
  const address = ipv4ToInt(ip);
  const network = ipv4ToInt(base);
  if (address === null || network === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (address & mask) === (network & mask);
}

export function isBlockedIp(address) {
  let ip = String(address || "").toLowerCase().split("%")[0];
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  const version = net.isIP(ip);
  if (version === 4) {
    return inCidr(ip, "0.0.0.0", 8)
      || inCidr(ip, "10.0.0.0", 8)
      || inCidr(ip, "127.0.0.0", 8)
      || inCidr(ip, "169.254.0.0", 16)
      || inCidr(ip, "172.16.0.0", 12)
      || inCidr(ip, "192.168.0.0", 16)
      || inCidr(ip, "100.64.0.0", 10)
      || inCidr(ip, "192.0.0.0", 24)
      || inCidr(ip, "192.0.2.0", 24)
      || inCidr(ip, "198.18.0.0", 15)
      || inCidr(ip, "198.51.100.0", 24)
      || inCidr(ip, "203.0.113.0", 24)
      || inCidr(ip, "224.0.0.0", 4)
      || ip === "255.255.255.255";
  }
  if (version === 6) {
    if (ip === "::" || ip === "::1") return true;
    const first = Number.parseInt((ip.split(":").find(Boolean) || "0"), 16);
    if (!Number.isFinite(first)) return true;
    if ((first & 0xfe00) === 0xfc00) return true;
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) return true;
    if ((first & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

function blockedHostname(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "metadata.google.internal" || host === "metadata.internal") return true;
  if (/^\d+$/.test(host)) return true;
  return false;
}

export async function assertPublicHttpUrl(raw, { lookup = dns.lookup } = {}) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw httpError(400, "نشانی منبع معتبر نیست.");
  }
  if (url.username || url.password) throw httpError(400, "نشانی منبع نباید نام کاربری داشته باشد.");
  if (url.protocol !== "http:" && url.protocol !== "https:") throw httpError(400, "فقط پروتکل http یا https مجاز است.");
  if (url.port && url.port !== "80" && url.port !== "443") throw httpError(400, "فقط درگاه‌های ۸۰ و ۴۴۳ برای منبع مجازند.");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (blockedHostname(hostname)) throw httpError(400, "دسترسی به این میزبان مجاز نیست.");
  if (net.isIP(hostname) && isBlockedIp(hostname)) throw httpError(400, "دسترسی به شبکهٔ خصوصی مجاز نیست.");
  let records;
  try {
    records = net.isIP(hostname)
      ? [{ address: hostname, family: net.isIP(hostname) }]
      : await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw httpError(502, "نام میزبان منبع قابل حل نیست.");
  }
  if (!Array.isArray(records) || !records.length) throw httpError(502, "نام میزبان منبع قابل حل نیست.");
  for (const record of records) {
    if (isBlockedIp(record.address)) throw httpError(400, "منبع به نشانی شبکهٔ خصوصی اشاره می‌کند.");
  }
  return { url, addresses: records.map((record) => ({ address: record.address, family: record.family })) };
}

function requestOnce(url, addresses, timeoutMs, maxBytes, request = {}) {
  const lib = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, {
      method: request.method || "GET",
      timeout: timeoutMs,
      headers: {
        "User-Agent": "AI-Radar/1.0 (editorial news aggregator)",
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json;q=0.5",
        ...(request.headers || {})
      },
      lookup: (_hostname, options, callback) => {
        if (options.all) {
          callback(null, addresses);
          return;
        }
        const first = addresses[0];
        callback(null, first.address, first.family);
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400) {
        res.resume();
        resolve({ status: res.statusCode, headers: res.headers, body: "" });
        return;
      }
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy();
          reject(httpError(502, "پاسخ منبع بزرگ‌تر از حد مجاز است."));
        } else {
          chunks.push(chunk);
        }
      });
      res.on("end", () => {
        const buffer = Buffer.concat(chunks);
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          body: request.binary ? buffer : buffer.toString("utf8")
        });
      });
    });
    req.on("timeout", () => {
      req.destroy();
      reject(httpError(504, "زمان پاسخ منبع به پایان رسید."));
    });
    req.on("error", (error) => {
      const reason = error?.code ? ` (${error.code})` : "";
      reject(httpError(502, `اتصال به منبع برقرار نشد${reason}.`));
    });
    if (request.body) req.write(request.body);
    req.end();
  });
}

async function fetchPublic(rawUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 12000;
  const maxBytes = options.maxBytes ?? 2_000_000;
  const lookup = options.lookup;
  const headers = options.headers || {};
  let current = String(rawUrl);
  for (let hop = 0; hop < 4; hop += 1) {
    const target = await assertPublicHttpUrl(current, { lookup });
    const response = await requestOnce(target.url, target.addresses, timeoutMs, maxBytes, {
      headers,
      binary: Boolean(options.binary)
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location) throw httpError(502, "منبع بدون نشانی انتقال پاسخ داد.");
      current = new URL(location, target.url).toString();
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw httpError(502, `منبع با وضعیت ${response.status} پاسخ داد.`);
    }
    return response;
  }
  throw httpError(502, "تعداد انتقال‌های منبع بیش از حد مجاز است.");
}

export async function fetchPublicText(rawUrl, options = {}) {
  const response = await fetchPublic(rawUrl, options);
  return response.body;
}

export async function fetchPublicBuffer(rawUrl, options = {}) {
  const response = await fetchPublic(rawUrl, {
    timeoutMs: options.timeoutMs ?? 8000,
    maxBytes: options.maxBytes ?? 4_000_000,
    lookup: options.lookup,
    binary: true,
    headers: {
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      ...(options.headers || {})
    }
  });
  return { buffer: response.body, headers: response.headers };
}

export async function postPublicJson(rawUrl, payload, options = {}) {
  const timeoutMs = options.timeoutMs ?? 25000;
  const maxBytes = options.maxBytes ?? 1_000_000;
  const target = await assertPublicHttpUrl(rawUrl, { lookup: options.lookup });
  const body = JSON.stringify(payload);
  const response = await requestOnce(target.url, target.addresses, timeoutMs, maxBytes, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(body),
      ...(options.headers || {})
    }
  });
  if (response.status >= 300 && response.status < 400) {
    throw httpError(502, "خدمت هوش مصنوعی نباید درخواست را به نشانی دیگری بفرستد.");
  }
  if (response.status < 200 || response.status >= 300) {
    console.error("[AI Radar] AI HTTP", response.status, String(response.body).slice(0, 400));
    throw httpError(502, `AI HTTP ${response.status}: ${String(response.body).replace(/\s+/g, " ").slice(0, 300)}`);
  }
  try {
    return JSON.parse(response.body);
  } catch {
    throw httpError(502, "پاسخ خدمت هوش مصنوعی JSON معتبر نبود.");
  }
}
