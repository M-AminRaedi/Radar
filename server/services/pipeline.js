
import {
  classifyTopic,
  detectLanguage,
  extractKeywords,
  plainText,
  CATEGORY_IMAGES
} from "../utils/text.js";

import {
  findSimilarArticle,
  getArticle,
  markProcessingFailed,
  saveProcessedArticle
} from "./articles.js";

import { attachArticleImage } from "./images.js";
import { fetchArticleContent } from "./article-content.js";
import { completeWithProvider } from "./ai.js";
import { translateToPersian } from "./translate.js";

function attribution(article, mode) {
  const note = mode === "ai"
    ? "عنوان، خلاصه و متن مقاله با کمک هوش مصنوعی و بر اساس اطلاعات دریافتی از منبع تهیه شده‌اند."
    : mode === "translated"
      ? "عنوان و خلاصه از متن منبع به فارسی ترجمه شده‌اند و ادعای تازه‌ای به آن اضافه نشده است."
      : "ترجمه انجام نشد؛ متن بالا برگزیده‌ای از توضیح منبع است، نه ترجمهٔ کامل و نه بازنشر مقاله.";

  return `${note}\nمنبع: ${article.source_name}\nپیوند اصلی: ${article.original_url}`;
}

async function heuristic(article, config) {
  const sourceText = article.original_content || article.excerpt || "";

  const language = detectLanguage(
    `${article.original_title}\n${sourceText}`
  );

  const excerpt = plainText(sourceText, 700);
  const category = article.category_id ||
    classifyTopic(`${article.original_title} ${excerpt}`, "ai");

  const keywords = extractKeywords(
    `${article.original_title} ${excerpt}`
  );

  let title = article.original_title;

  let summary = plainText(
    excerpt || article.original_title,
    language === "fa" ? 420 : 360
  ) || article.original_title;

  let reviewNote = "";
  let provider = null;

  if (language !== "fa" && config.translateFallback !== false) {
    const translate = config.translateText || translateToPersian;

    try {
      title = await translate(article.original_title);
      summary = await translate(excerpt || article.original_title);
      reviewNote = "عنوان و خلاصه از متن منبع به فارسی ترجمه شده‌اند.";
      provider = "mymemory";
    } catch {
      title = article.original_title;

      summary = plainText(
        excerpt || article.original_title,
        360
      ) || article.original_title;

      reviewNote = "ترجمهٔ فارسی انجام نشد؛ متن اصلی منبع نگه داشته شد.";
    }
  }

  return {
    title,
    summary,
    content: `${summary}\n\n${attribution(
      article,
      provider ? "translated" : false
    )}`,
    originalContent: article.original_content || "",
    category: CATEGORY_IMAGES[category] ? category : "ai",
    keywords,
    language,
    aiGenerated: Boolean(provider),
    provider,
    model: provider,
    reviewNote
  };
}

export async function buildBrief(
  article,
  config,
  aiComplete = completeWithProvider
) {
  if (!config.aiApiKey) {
    return heuristic(article, config);
  }

  const sourceText = article.original_content || article.excerpt || "";

  const language = detectLanguage(
    `${article.original_title}\n${sourceText}`
  );

  const generated = await aiComplete(config, {
    ...article,
    original_language: language,
    original_content: sourceText
  });

  if (
    !generated ||
    !generated.title ||
    !generated.summary ||
    !generated.content ||
    !generated.category
  ) {
    throw new Error(
      "پاسخ هوش مصنوعی برای ساخت مقاله کامل کافی نیست."
    );
  }

  return {
    title: generated.title,
    summary: generated.summary,
    content: `${generated.content}\n\n${attribution(article, "ai")}`,
    originalContent: sourceText,
    category: CATEGORY_IMAGES[generated.category]
      ? generated.category
      : "ai",
    keywords: Array.isArray(generated.keywords) &&
      generated.keywords.length
      ? generated.keywords
      : extractKeywords(article.original_title),
    language,
    aiGenerated: true,
    provider: "openai-compatible",
    model: config.aiModel,
    reviewNote: ""
  };
}

export async function processArticle(
  db,
  articleId,
  config,
  aiComplete,
  imageDeps = {}
) {
  const article = getArticle(db, articleId);
  if (!article) return;

  db.prepare(
    "UPDATE articles SET status = 'processing', updated_at = ? WHERE id = ?"
  ).run(new Date().toISOString(), articleId);

  db.prepare(
    "UPDATE processing_jobs SET status = 'processing', updated_at = ? WHERE article_id = ?"
  ).run(new Date().toISOString(), articleId);

  try {
    await attachArticleImage(db, article, {
      rootDir: config.rootDir,
      ...imageDeps
    });

    const originalContent = await fetchArticleContent(
      article.original_url,
      imageDeps.fetchText
    );

    if (originalContent.length >= 300) {
      article.original_content = originalContent;
    } else {
      article.original_content =
        article.original_content || article.excerpt || "";

      console.warn(
        `[AI Radar] Full article text unavailable for ${articleId}; using saved content or RSS excerpt.`
      );
    }

    const brief = await buildBrief(
      article,
      config,
      aiComplete
    );

    const similar = findSimilarArticle(
      db,
      brief.title,
      articleId
    );

    if (similar) {
      brief.duplicateOf = similar.id;
      brief.reviewNote =
        "عنوان به خبر دیگری شبیه است. تا رفع تعارض، انتشار مسدود است.";
    }

    saveProcessedArticle(db, articleId, brief);

  } catch (error) {
    const message = error?.stack || error?.message || String(error);

    console.error(
      `[AI Radar] Article ${articleId} processing failed:`,
      message
    );

    markProcessingFailed(db, articleId, message);
  }
}

export const MAX_ATTEMPTS = 3;

export function recoverStaleJobs(
  db,
  { staleMs = 10 * 60 * 1000 } = {}
) {
  const cutoff = new Date(Date.now() - staleMs).toISOString();

  const stuck = db.prepare(`
    SELECT article_id, attempts
    FROM processing_jobs
    WHERE status = 'processing' AND updated_at <= ?
  `).all(cutoff);

  const timestamp = new Date().toISOString();

  for (const job of stuck) {
    const nextAttempts = job.attempts + 1;

    if (nextAttempts >= MAX_ATTEMPTS) {
      markProcessingFailed(
        db,
        job.article_id,
        "پردازش پس از توقف برنامه بازیابی نشد و سقف تلاش پر شد."
      );

      db.prepare(`
        UPDATE processing_jobs
        SET attempts = ?, status = 'failed', updated_at = ?
        WHERE article_id = ?
      `).run(nextAttempts, timestamp, job.article_id);

      continue;
    }

    db.prepare(`
      UPDATE processing_jobs
      SET status = 'pending', attempts = ?, last_error = ?, updated_at = ?
      WHERE article_id = ?
    `).run(
      nextAttempts,
      "بازیابی پس از توقف پردازش",
      timestamp,
      job.article_id
    );

    db.prepare(`
      UPDATE articles
      SET status = 'pending_processing', updated_at = ?
      WHERE id = ? AND status = 'processing'
    `).run(timestamp, job.article_id);
  }

  return stuck.length;
}

export async function processQueue(
  db,
  config,
  {
    limit = 20,
    aiComplete,
    fetchText,
    fetchBuffer,
    rootDir
  } = {}
) {
  const jobs = db.prepare(`
    SELECT article_id, attempts
    FROM processing_jobs
    WHERE status IN ('pending', 'failed') AND attempts < ?
    ORDER BY id ASC
    LIMIT ?
  `).all(MAX_ATTEMPTS, limit);

  const claim = db.prepare(`
    UPDATE processing_jobs
    SET status = 'processing', updated_at = ?
    WHERE article_id = ?
      AND status IN ('pending', 'failed')
      AND attempts < ?
  `);

  for (const job of jobs) {
    if (
      !claim.run(
        new Date().toISOString(),
        job.article_id,
        MAX_ATTEMPTS
      ).changes
    ) {
      continue;
    }

    const article = getArticle(db, job.article_id);

    if (
      !article ||
      !["pending_processing", "failed", "processing"].includes(
        article.status
      )
    ) {
      continue;
    }

    if (article.status === "failed") {
      db.prepare(`
        UPDATE articles
        SET status = 'pending_processing', updated_at = ?
        WHERE id = ?
      `).run(new Date().toISOString(), article.id);
    }

    await processArticle(
      db,
      article.id,
      config,
      aiComplete,
      {
        fetchText,
        fetchBuffer,
        rootDir: rootDir || config.rootDir
      }
    );
  }

  return jobs.length;
}

export function retryArticle(db, articleId) {
  const article = getArticle(db, articleId);
  if (!article) return false;

  const timestamp = new Date().toISOString();

  const job = db.prepare(
    "SELECT id FROM processing_jobs WHERE article_id = ?"
  ).get(articleId);

  if (job) {
    db.prepare(`
      UPDATE processing_jobs
      SET status = 'pending',
          attempts = 0,
          last_error = '',
          updated_at = ?
      WHERE article_id = ?
    `).run(timestamp, articleId);

  } else {
    db.prepare(`
      INSERT INTO processing_jobs (
        article_id,
        status,
        attempts,
        created_at,
        updated_at
      )
      VALUES (?, 'pending', 0, ?, ?)
    `).run(timestamp, articleId, timestamp);
  }

  db.prepare(`
    UPDATE articles
    SET status = 'pending_processing', updated_at = ?
    WHERE id = ?
  `).run(timestamp, articleId);

  return true;
}
