import { httpError } from "../utils/http-errors.js";
import { assertPublicHttpUrl, postPublicJson } from "../utils/ssrf.js";
import { plainText } from "../utils/text.js";

const CATEGORIES = ["ai", "ml", "deep-learning", "genai", "llm", "robotics", "nlp", "vision", "startups", "research"];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export async function assertAiBaseUrl(config) {
  let endpoint;
  try {
    endpoint = new URL(config.aiBaseUrl);
  } catch {
    throw httpError(400, "نشانی خدمت هوش مصنوعی معتبر نیست.");
  }
  if (endpoint.username || endpoint.password) throw httpError(400, "نشانی خدمت هوش مصنوعی نباید نام کاربری داشته باشد.");
  if (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") {
    throw httpError(400, "نشانی خدمت هوش مصنوعی معتبر نیست.");
  }
  const local = LOCAL_HOSTS.has(endpoint.hostname.replace(/^\[|\]$/g, ""));
  if (local) {
    if (config.nodeEnv === "production" || !config.allowLocalAi) {
      throw httpError(400, "در این محیط اتصال هوش مصنوعی به شبکهٔ محلی مجاز نیست.");
    }
    return { local: true, url: endpoint };
  }
  const checked = await assertPublicHttpUrl(config.aiBaseUrl);
  return { local: false, url: checked.url, addresses: checked.addresses };
}

export async function completeWithProvider(config, article) {
  if (!config.aiApiKey) return null;
  const target = await assertAiBaseUrl(config);
  const payload = {
    model: config.aiModel,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content: "You edit Persian news briefs. Use only facts present in the supplied title and excerpt. Do not add numbers, citations, names, or claims that are absent. Return one JSON object with keys title (Persian, max 120 characters), summary (Persian, at most 3 sentences), category (one of ai, ml, deep-learning, genai, llm, robotics, nlp, vision, startups, research), keywords (array of 3 to 6 terms taken from the text)."
      },
      {
        role: "user",
        content: JSON.stringify({
          source: article.source_name,
          language: article.original_language,
          title: article.original_title,
          excerpt: article.excerpt
        })
      }
    ]
  };
  try {
    const body = target.local
      ? await postLocal(config, payload)
      : await postPublicJson(`${config.aiBaseUrl}/chat/completions`, payload, {
        headers: { Authorization: `Bearer ${config.aiApiKey}` }
      });
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw httpError(502, "خدمت هوش مصنوعی متنی برنگرداند.");
    return parseAiJson(content);
  } catch (error) {
    if (error.name === "AbortError") throw httpError(504, "زمان پاسخ خدمت هوش مصنوعی به پایان رسید.");
    throw error.status ? error : httpError(502, "اتصال به خدمت هوش مصنوعی برقرار نشد.");
  }
}

async function postLocal(config, payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`${config.aiBaseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${config.aiApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw httpError(502, "خدمت هوش مصنوعی پاسخ موفق نداد.");
    return response.json();
  } finally {
    clearTimeout(timer);
  }
}

export function parseAiJson(content) {
  const match = String(content).match(/\{[\s\S]*\}/);
  if (!match) throw httpError(502, "پاسخ هوش مصنوعی JSON معتبر نبود.");
  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    throw httpError(502, "پاسخ هوش مصنوعی JSON معتبر نبود.");
  }
  const title = plainText(parsed.title, 140);
  const summary = plainText(parsed.summary, 450);
  const category = CATEGORIES.includes(parsed.category) ? parsed.category : "";
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.map((item) => plainText(item, 40)).filter(Boolean).slice(0, 6)
    : [];
  if (!title || !summary || !category) throw httpError(502, "پاسخ هوش مصنوعی فیلدهای لازم را نداشت.");
  return { title, summary, category, keywords };
}
