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

function mapItem(item) {
  const title = plainText(textOf(item.title), 240);
  const link = linkOf(item.link);
  const guid = plainText(textOf(item.guid) || textOf(item.id), 300);
  const published = textOf(item.pubDate) || textOf(item.published) || textOf(item.updated) || textOf(item.date) || "";
  const rawBody = textOf(item["content:encoded"]) || textOf(item.description) || textOf(item.summary) || textOf(item.content);
  const excerpt = plainText(rawBody, 700);
  if (!title || !link) return null;
  return { title, link, guid, published, excerpt };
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
