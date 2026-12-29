
import { fetchPublicText } from "../utils/ssrf.js";

function decodeEntities(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    );
}

function cleanHtml(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/article|\/section|\/h[1-6]|\/li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[\t\r ]+/g, " ")
    .replace(/\n\s*/g, "\n")
    .split("\n")
    .map(line => decodeEntities(line).trim())
    .filter(Boolean)
    .join("\n\n")
    .trim()
    .slice(0, 15000);
}

export function extractArticleText(html) {
  const source = String(html || "");

  const articleMatch =
    source.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);

  const extracted = cleanHtml(articleMatch?.[1] || source);

  return extracted.length >= 300 ? extracted : "";
}

export async function fetchArticleContent(articleUrl, fetchText = fetchPublicText) {
  if (!articleUrl) return "";

  try {
    const html = await fetchText(articleUrl, {
      timeoutMs: 15000,
      maxBytes: 2_000_000,
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"
      }
    });

    return extractArticleText(html);
  } catch (error) {
    console.warn("[AI Radar] Article text extraction failed:", error.message);
    return "";
  }
}
