import { XMLParser } from "fast-xml-parser";
import { plainText } from "../utils/text.js";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  trimValues: true,
  processEntities: false
});

function asList(value) {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object") {
    if (value["#text"] !== undefined) return textOf(value["#text"]);
    if (value.text !== undefined) return textOf(value.text);
  }
  return "";
}

function linkOf(value) {
  if (typeof value === "string") return value.trim();
  const links = asList(value);
  const alternate = links.find((item) => item && item.href && (!item.rel || item.rel === "alternate"));
  if (alternate?.href) return String(alternate.href).trim();
  const any = links.find((item) => item && item.href);
  return any ? String(any.href).trim() : "";
}

function attrUrl(value) {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "object") {
    return String(value.url || value.href || value["rdf:resource"] || "").trim();
  }
  return "";
}

function looksLikeImageUrl(url, type = "") {
  const href = String(url || "").trim();
  if (!href) return false;
  const kind = String(type || "").toLowerCase();
  if (kind.startsWith("image/")) return true;
  if (kind && !kind.startsWith("image/") && kind !== "image") return false;
  return /\.(avif|bmp|gif|jpe?g|png|webp)(?:$|[?#])/i.test(href) || /\/image\//i.test(href) || /[?&](?:format|fm)=(jpe?g|png|webp)/i.test(href);
}

function collectMediaUrls(value, into) {
  for (const entry of asList(value)) {
    if (!entry) continue;
    if (typeof entry === "string") {
      if (looksLikeImageUrl(entry)) into.push(entry.trim());
      continue;
    }
    const url = attrUrl(entry);
    const type = entry.type || entry.medium || "";
    if (url && (looksLikeImageUrl(url, type) || String(entry.medium || "").toLowerCase() === "image")) {
      into.push(url);
    }
    collectMediaUrls(entry["media:content"] || entry["media:thumbnail"], into);
  }
}

function imagesFromHtml(html) {
  const urls = [];
  const source = String(html || "");
  const pattern = /<img\b[^>]*\b(?:src|data-src|data-lazy-src)=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = pattern.exec(source))) {
    const tag = match[0];
    const width = Number((tag.match(/\bwidth=["']?(\d+)/i) || [])[1] || 0);
    const height = Number((tag.match(/\bheight=["']?(\d+)/i) || [])[1] || 0);
    if ((width && width < 80) || (height && height < 80)) continue;
    urls.push(match[1].trim());
  }
  return urls;
}

export function feedImageCandidates(item) {
  const urls = [];
  collectMediaUrls(item.enclosure, urls);
  collectMediaUrls(item["media:content"], urls);
  collectMediaUrls(item["media:group"], urls);
  collectMediaUrls(item.image, urls);
  for (const entry of asList(item["itunes:image"])) {
    const href = attrUrl(entry);
    if (href) urls.push(href);
  }
  const rawBody = textOf(item["content:encoded"]) || textOf(item.description) || textOf(item.summary) || textOf(item.content);
  urls.push(...imagesFromHtml(rawBody));
  collectMediaUrls(item["media:thumbnail"], urls);
  const unique = [];
  for (const url of urls) {
    const clean = String(url || "").trim();
    if (clean && !unique.includes(clean)) unique.push(clean);
  }
  return unique.slice(0, 8);
}

function mapItem(item) {
  const title = plainText(textOf(item.title), 240);
  const link = linkOf(item.link);
  const guid = plainText(textOf(item.guid) || textOf(item.id), 300);
  const published = textOf(item.pubDate) || textOf(item.published) || textOf(item.updated) || textOf(item.date) || "";
  const rawBody = textOf(item["content:encoded"]) || textOf(item.description) || textOf(item.summary) || textOf(item.content);
  const excerpt = plainText(rawBody, 700);
  if (!title || !link) return null;
  return { title, link, guid, published, excerpt, images: feedImageCandidates(item) };
}

export function parseFeed(xml) {
  let document;
  try {
    document = parser.parse(String(xml ?? ""));
  } catch {
    throw new Error("قالب خوراک RSS یا Atom قابل خواندن نیست.");
  }
  const rssItems = asList(document?.rss?.channel?.item);
  const atomItems = asList(document?.feed?.entry);
  const items = [...rssItems, ...atomItems].map(mapItem).filter(Boolean);
  if (!document?.rss && !document?.feed) throw new Error("پاسخ منبع خوراک RSS یا Atom نیست.");
  return items;
}
