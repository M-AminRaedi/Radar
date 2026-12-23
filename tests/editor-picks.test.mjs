import assert from "node:assert/strict";
import test from "node:test";
import { selectEditorPicks } from "../js/news.js";

const articles = [
  { id: "old-featured", title: "نمونه", summary: "خلاصه", content: "متن", category: "llm", date: "2026-12-12", source: "نمونه", sourceUrl: "https://example.com/old", image: "assets/images/topic-llm.svg", featured: true, status: "published" },
  { id: "latest", title: "تازه‌ترین", summary: "خلاصه", content: "متن", category: "ai", date: "2026-12-22", source: "منبع", sourceUrl: "https://example.com/new", image: "assets/images/topic-ai.svg", featured: false, status: "published" },
  { id: "next", title: "بعدی", summary: "خلاصه", content: "متن", category: "ai", date: "2026-12-21", source: "منبع", sourceUrl: "https://example.com/next", image: "assets/images/topic-ai.svg", featured: false, status: "published" },
  { id: "draft", title: "پیش‌نویس", summary: "خلاصه", content: "متن", category: "ai", date: "2026-12-23", source: "منبع", sourceUrl: "https://example.com/draft", image: "assets/images/topic-ai.svg", featured: false, status: "draft" }
];

test("editor picks show the newest published articles first", () => {
  const picks = selectEditorPicks(articles, 4);
  assert.deepEqual(picks.map((article) => article.id), ["latest", "next", "old-featured"]);
});
