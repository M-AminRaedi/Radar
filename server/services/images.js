import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fetchPublicBuffer, fetchPublicText } from "../utils/ssrf.js";
import { CATEGORY_IMAGES } from "../utils/text.js";

const DEFAULT_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");

export const ARTICLE_IMAGE_DIR = "assets/images/articles";
export const FALLBACK_ARTICLE_IMAGE = "assets/images/cover.svg";

const MIN_IMAGE_BYTES = 1500;
const MAX_IMAGE_BYTES = 4_000_000;
const PLACEHOLDER_IMAGES = new Set([
  FALLBACK_ARTICLE_IMAGE,
  ...Object.values(CATEGORY_IMAGES)
]);
const SKIP_URL = /(?:logo|icon|avatar|sprite|favicon|pixel|tracker|badge|button|emoji|spacer|placeholder|1x1|default[-_]?og|share[-_]?default|gravatar)/i;

const TYPES = [
  { ext: "jpg", mime: "image/jpeg", test: (buf) => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff },
  { ext: "png", mime: "image/png", test: (buf) => buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 },
  { ext: "gif", mime: "image/gif", test: (buf) => buf.length > 6 && buf.slice(0, 3).toString("ascii") === "GIF" },
  { ext: "webp", mime: "image/webp", test: (buf) => buf.length > 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP" }
];

export function isPlaceholderImage(image) {
  const value = String(image || "").trim();
  return !value
    || PLACEHOLDER_IMAGES.has(value)
    || value.startsWith("assets/images/topic-")
    || value.startsWith("assets/images/story-");
}

export function articleImageRoot(rootDir) {
  return path.join(rootDir, ARTICLE_IMAGE_DIR);
}

function decodeHtmlUrl(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .trim();
}

function absolutize(raw, base) {
  const value = decodeHtmlUrl(raw);
  if (!value) return "";
  try {
    const url = new URL(value, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

function pushUnique(list, value) {
  const url = String(value || "").trim();
  if (url && !list.includes(url)) list.push(url);
}

function metaContent(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, "i")
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeHtmlUrl(match[1]);
  }
  return "";
}

function largestSrcset(value) {
  const parts = String(value || "").split(",").map((part) => part.trim()).filter(Boolean);
  let best = "";
  let bestScore = -1;
  for (const part of parts) {
    const [url, size] = part.split(/\s+/);
    const score = Number.parseInt(String(size || "").replace(/[wx]$/i, ""), 10) || 0;
    if (url && score >= bestScore) {
      best = url;
      bestScore = score;
    }
  }
  return best;
}

export function extractHtmlImageCandidates(html, pageUrl) {
  const source = String(html || "");
  const urls = [];
  for (const key of ["og:image:secure_url", "og:image:url", "og:image", "twitter:image:src", "twitter:image"]) {
    pushUnique(urls, absolutize(metaContent(source, key), pageUrl));
  }
  const imageSrc = source.match(/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i)
    || source.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']image_src["']/i);
  if (imageSrc?.[1]) pushUnique(urls, absolutize(imageSrc[1], pageUrl));

  const imgPattern = /<img\b[^>]*>/gi;
  let match;
  while ((match = imgPattern.exec(source))) {
    const tag = match[0];
    const width = Number((tag.match(/\bwidth=["']?(\d+)/i) || [])[1] || 0);
    const height = Number((tag.match(/\bheight=["']?(\d+)/i) || [])[1] || 0);
    if ((width && width < 80) || (height && height < 80)) continue;
    const srcset = (tag.match(/\b(?:srcset|data-srcset)=["']([^"']+)["']/i) || [])[1];
    const src = (tag.match(/\b(?:src|data-src|data-lazy-src)=["']([^"']+)["']/i) || [])[1];
    pushUnique(urls, absolutize(largestSrcset(srcset) || src, pageUrl));
  }
  return urls.filter((url) => url && !SKIP_URL.test(url)).slice(0, 10);
}

function imageType(buffer) {
  return TYPES.find((type) => type.test(buffer)) || null;
}

function usedImages(db, exceptId = "") {
  const rows = db.prepare("SELECT image FROM articles WHERE id != ? AND image LIKE ?").all(exceptId, `${ARTICLE_IMAGE_DIR}/%`);
  return new Set(rows.map((row) => row.image));
}

export function saveArticleImage(rootDir, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < MIN_IMAGE_BYTES || buffer.length > MAX_IMAGE_BYTES) return "";
  const type = imageType(buffer);
  if (!type) return "";
  const hash = createHash("sha256").update(buffer).digest("hex");
  const relative = `${ARTICLE_IMAGE_DIR}/${hash}.${type.ext}`;
  const directory = articleImageRoot(rootDir);
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `${hash}.${type.ext}`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, buffer);
  return relative;
}

async function downloadCandidate(url, deps) {
  const fetchBuffer = deps.fetchBuffer || fetchPublicBuffer;
  try {
    const result = await fetchBuffer(url, {
      timeoutMs: 12000,
      maxBytes: MAX_IMAGE_BYTES,
      headers: deps.referer ? { Referer: deps.referer } : {}
    });
    const buffer = Buffer.isBuffer(result) ? result : result?.buffer;
    return saveArticleImage(deps.rootDir || DEFAULT_ROOT, buffer);
  } catch {
    return "";
  }
}

async function pageCandidates(articleUrl, deps) {
  const fetchText = deps.fetchText || fetchPublicText;
  try {
    const html = await fetchText(articleUrl, {
      timeoutMs: 12000,
      maxBytes: 1_500_000,
      headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" }
    });
    return extractHtmlImageCandidates(html, articleUrl);
  } catch {
    return [];
  }
}

export async function resolveArticleImage(db, article, deps = {}) {
  const articleUrl = article.original_url || article.link || article.canonical_url;
  const taken = usedImages(db, article.id || "");
  const candidates = [];
  for (const raw of article.images || []) {
    pushUnique(candidates, absolutize(raw, articleUrl));
  }
  if (articleUrl) {
    for (const url of await pageCandidates(articleUrl, deps)) pushUnique(candidates, url);
  }
  const usable = candidates.filter((url) => url && !SKIP_URL.test(url));
  for (const url of usable) {
    const stored = await downloadCandidate(url, { ...deps, referer: articleUrl });
    if (!stored) continue;
    if (taken.has(stored)) continue;
    return stored;
  }
  return FALLBACK_ARTICLE_IMAGE;
}

export async function attachArticleImage(db, article, deps = {}) {
  if (!article || article.is_sample === 1) return article?.image || FALLBACK_ARTICLE_IMAGE;
  if (!isPlaceholderImage(article.image)) return article.image;
  const image = await resolveArticleImage(db, article, deps);
  if (image && image !== article.image) {
    db.prepare("UPDATE articles SET image = ?, updated_at = ? WHERE id = ?")
      .run(image, new Date().toISOString(), article.id);
  }
  return image;
}

export async function refreshPlaceholderImages(db, deps = {}, { limit = 40 } = {}) {
  const rows = db.prepare(`SELECT * FROM articles
    WHERE is_sample = 0 AND status != 'rejected'
    ORDER BY CASE status WHEN 'published' THEN 0 ELSE 1 END, collected_at DESC
    LIMIT 400`).all()
    .filter((row) => isPlaceholderImage(row.image))
    .slice(0, limit);
  let updated = 0;
  for (const row of rows) {
    const image = await attachArticleImage(db, row, deps);
    if (image && !isPlaceholderImage(image)) updated += 1;
  }
  return updated;
}
