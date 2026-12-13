import assert from "node:assert/strict";
import test from "node:test";
import {
  CATEGORIES, filterAdminNews, getNewsStatus, getPublicNews, isValidImageSource
} from "../js/news.js";
import {
  addCategory,
  createCategoryConfiguration,
  removeCategory,
  updateCategory
} from "../js/category-manager.js";
import { removeNewsRecord, saveNewsRecord, setNewsStatus } from "../js/cms.js";

const sampleNews = [
  { id: "published", title: "AI report", category: "ai", date: "2026-03-02" },
  { id: "draft", title: "AI draft", category: "ai", date: "2026-03-04", status: "draft" },
  { id: "older", title: "Robot news", category: "robotics", date: "2026-02-01", status: "published" }
];

test("news without a status stays published while drafts are hidden from public listings", () => {
  assert.equal(getNewsStatus(sampleNews[0]), "published");
  assert.deepEqual(getPublicNews(sampleNews).map((article) => article.id), ["published", "older"]);
});

test("local image uploads accept bounded raster data and reject active or oversized data URLs", () => {
  assert.equal(isValidImageSource("data:image/png;base64,AAAA"), true);
  assert.equal(isValidImageSource("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isValidImageSource(`data:image/png;base64,${"A".repeat(1_400_001)}`), false);
});

test("admin news filters search, category, and status before sorting", () => {
  const result = filterAdminNews(sampleNews, {
    query: "AI",
    category: "ai",
    status: "draft",
    order: "newest"
  });

  assert.deepEqual(result.map((article) => article.id), ["draft"]);
});

test("news create, edit, publish, draft, and delete preserve identity and existing metadata", () => {
  const created = {
    id: "new",
    title: "New story",
    category: "ai",
    date: "2026-03-05",
    createdAt: "2026-03-05T10:00:00.000Z",
    status: "draft",
    views: 0
  };
  const withNew = saveNewsRecord(sampleNews, created);
  assert.equal(withNew[0].id, "new");

  const edited = saveNewsRecord(withNew, {
    ...created,
    title: "Updated story",
    createdAt: "2026-04-01T10:00:00.000Z"
  });
  assert.equal(edited[0].title, "Updated story");
  assert.equal(edited[0].createdAt, created.createdAt);

  const published = setNewsStatus(edited, "new", "published", "2026-03-05T12:00:00.000Z");
  assert.equal(published[0].status, "published");
  assert.equal(published[0].publishedAt, "2026-03-05T12:00:00.000Z");
  assert.equal(setNewsStatus(published, "new", "draft")[0].status, "draft");
  assert.equal(removeNewsRecord(published, "new").some((article) => article.id === "new"), false);
  assert.throws(() => setNewsStatus(published, "missing", "draft"), /پیدا نشد/);
  assert.throws(() => removeNewsRecord(published, "missing"), /پیدا نشد/);
});

test("category management preserves core categories, rejects duplicates, and protects used categories", () => {
  const initial = createCategoryConfiguration(CATEGORIES);
  const added = addCategory(initial, "اخبار محلی", "توضیح دسته", CATEGORIES);

  assert.equal(added.custom.length, 1);
  assert.throws(() => addCategory(added, "اخبار محلی", "", CATEGORIES), /تکراری/);
  assert.throws(() => removeCategory(added, CATEGORIES[0].id, [], CATEGORIES), /اصلی/);
  assert.throws(() => removeCategory(added, added.custom[0].id, [
    { category: added.custom[0].id }
  ], CATEGORIES), /خبر/);

  const renamed = updateCategory(added, added.custom[0].id, "پژوهش‌های تازه", "شرح", CATEGORIES);
  assert.equal(renamed.custom[0].name, "پژوهش‌های تازه");
});
