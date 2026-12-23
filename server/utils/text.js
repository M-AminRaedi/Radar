const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " "
};

export function decodeEntities(value) {
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, body) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

export function stripHtml(value) {
  return decodeEntities(String(value ?? ""))
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

export function stripFeedBoilerplate(value) {
  return String(value ?? "")
    .replace(/\s*The post\b[\s\S]*?\bappeared first on\b[\s\S]*?(?=\n|$)/gi, "")
    .replace(/\s*appeared first on\b[^\n]*/gi, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function plainText(value, max, { keepLines = false } = {}) {
  let clean = stripFeedBoilerplate(stripHtml(value));
  if (keepLines) {
    clean = clean.replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n");
  } else {
    clean = clean.replace(/\s+/g, " ");
  }
  return clean.trim().slice(0, max);
}

const AI_TERMS = /artificial intelligence|\bmachine learning\b|\bdeep learning\b|\bneural\b|\bllm\b|\bgpt\b|\bgenerative ai\b|\bcomputer vision\b|\brobot(?:ic|ics)?\b|\bnlp\b|هوش مصنوعی|یادگیری ماشین|یادگیری عمیق|مدل زبانی|رباتیک|بینایی ماشین|پردازش زبان/i;

export function mentionsAi(value) {
  return AI_TERMS.test(String(value ?? ""));
}

export function detectLanguage(value) {
  const text = String(value ?? "");
  const persian = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (persian > 8 && persian >= latin) return "fa";
  if (latin > 8) return "en";
  return "unknown";
}

const CATEGORY_RULES = [
  ["llm", /\bllm\b|language model|\bgpt\b|مدل زبانی/i],
  ["nlp", /\bnlp\b|natural language|پردازش زبان/i],
  ["vision", /computer vision|\bimage\b|بینایی/i],
  ["robotics", /robot|ربات/i],
  ["deep-learning", /deep learning|neural|یادگیری عمیق/i],
  ["genai", /generative|diffusion|مولد/i],
  ["startups", /startup|funding|استارتاپ/i],
  ["ml", /machine learning|یادگیری ماشین/i],
  ["research", /arxiv|paper|پژوهش/i],
  ["ai", /artificial intelligence|هوش مصنوعی/i]
];

export function classifyTopic(text, fallback = "ai") {
  for (const [category, pattern] of CATEGORY_RULES) {
    if (pattern.test(text)) return category;
  }
  return fallback || "ai";
}

const STOPWORDS = new Set("the a an of and or to for in on with from by at as is are was were this that it its into over new ai artificial intelligence هوش مصنوعی از به در با و یا که برای را".split(" "));

export function extractKeywords(text, limit = 6) {
  const counts = new Map();
  for (const token of String(text).toLocaleLowerCase("en").split(/[^\p{L}\p{N}+]+/u)) {
    if (token.length < 3 || STOPWORDS.has(token) || /^\d+$/.test(token)) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([token]) => token);
}

export function normalizeForMatch(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/\u200c/g, " ")
    .replace(/[يىۍې]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("fa");
}

export function tokenSet(value) {
  const tokens = new Set();
  for (const token of normalizeForMatch(value).split(" ")) {
    if (token.length > 2) tokens.add(token);
  }
  return tokens;
}

export function jaccard(left, right) {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  const union = left.size + right.size - intersection;
  return union ? intersection / union : 0;
}

export function displayDate(value) {
  const parsed = value ? new Date(value) : new Date();
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10);
  return parsed.toISOString().slice(0, 10);
}

export const CATEGORY_IMAGES = {
  ai: "assets/images/topic-ai.svg",
  ml: "assets/images/topic-ml.svg",
  "deep-learning": "assets/images/topic-deep-learning.svg",
  genai: "assets/images/topic-genai.svg",
  llm: "assets/images/topic-llm.svg",
  robotics: "assets/images/topic-robotics.svg",
  nlp: "assets/images/topic-nlp.svg",
  vision: "assets/images/topic-vision.svg",
  startups: "assets/images/topic-startups.svg",
  research: "assets/images/topic-research.svg"
};
