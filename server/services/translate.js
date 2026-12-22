import { fetchPublicText } from "../utils/ssrf.js";
import { httpError } from "../utils/http-errors.js";
import { plainText } from "../utils/text.js";

const PERSIAN = /[\u0600-\u06FF]/;

function chunks(text, size = 420) {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf(" ", size);
    if (cut < 40) cut = size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function looksPersian(value) {
  return PERSIAN.test(String(value || ""));
}

export async function translateToPersian(text, options = {}) {
  const source = plainText(text, 900);
  if (!source) return "";
  if (looksPersian(source) && !/[A-Za-z]{4,}/.test(source)) return source;
  const fetchText = options.fetchText || fetchPublicText;
  const translated = [];
  for (const part of chunks(source)) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(part)}&langpair=en|fa`;
    const raw = await fetchText(url, { timeoutMs: 15000, maxBytes: 200_000 });
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw httpError(502, "پاسخ سرویس ترجمه معتبر نبود.");
    }
    const piece = plainText(payload?.responseData?.translatedText, 700);
    if (Number(payload?.responseStatus) !== 200 || !piece || /MYMEMORY WARNING/i.test(piece) || !looksPersian(piece)) {
      throw httpError(502, "ترجمهٔ فارسی انجام نشد.");
    }
    translated.push(piece);
  }
  return translated.join(" ");
}
