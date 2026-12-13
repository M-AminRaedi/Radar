function cleanConfiguration(config = {}) {
  return {
    nameOverrides: { ...(config.nameOverrides ?? {}) },
    descriptionOverrides: { ...(config.descriptionOverrides ?? {}) },
    custom: Array.isArray(config.custom) ? config.custom.map((category) => ({ ...category })) : []
  };
}

function normalizeName(value) {
  return String(value ?? "").trim().normalize("NFKC").toLocaleLowerCase("fa");
}

function validateName(name) {
  const clean = String(name ?? "").trim();
  if (clean.length < 2 || clean.length > 60) {
    throw new Error("نام دسته‌بندی باید بین ۲ تا ۶۰ نویسه باشد.");
  }
  return clean;
}

function validateDescription(description) {
  const clean = String(description ?? "").trim();
  if (clean.length > 240) throw new Error("توضیحات دسته‌بندی حداکثر ۲۴۰ نویسه است.");
  return clean;
}

export function createCategoryConfiguration(baseCategories) {
  return {
    nameOverrides: Object.fromEntries(baseCategories.map((category) => [category.id, category.name])),
    descriptionOverrides: Object.fromEntries(baseCategories.map((category) => [category.id, category.description ?? ""])),
    custom: []
  };
}

export function getManagedCategories(config, baseCategories) {
  const safe = cleanConfiguration(config);
  return [
    ...baseCategories.map((category) => ({
      ...category,
      name: safe.nameOverrides[category.id] ?? category.name,
      description: safe.descriptionOverrides[category.id] ?? category.description ?? "",
      system: true
    })),
    ...safe.custom.map((category) => ({ ...category, system: false }))
  ];
}

function ensureUniqueName(name, categories, currentId = null) {
  const normalized = normalizeName(name);
  if (categories.some((category) => category.id !== currentId
    && normalizeName(category.name) === normalized)) {
    throw new Error("این نام دسته‌بندی تکراری است.");
  }
}

export function addCategory(config, name, description, baseCategories, idFactory = () =>
  `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`) {
  const safe = cleanConfiguration(config);
  const cleanName = validateName(name);
  const cleanDescription = validateDescription(description);
  ensureUniqueName(cleanName, getManagedCategories(safe, baseCategories));
  const id = idFactory();
  if (typeof id !== "string" || !id || getManagedCategories(safe, baseCategories).some((item) => item.id === id)) {
    throw new Error("شناسهٔ دسته‌بندی جدید معتبر نیست.");
  }
  safe.custom.push({ id, name: cleanName, description: cleanDescription, image: "assets/images/cover.svg" });
  return safe;
}

export function updateCategory(config, id, name, description, baseCategories) {
  const safe = cleanConfiguration(config);
  const category = getManagedCategories(safe, baseCategories).find((item) => item.id === id);
  if (!category) throw new Error("دسته‌بندی موردنظر پیدا نشد.");
  const cleanName = validateName(name);
  const cleanDescription = validateDescription(description);
  ensureUniqueName(cleanName, getManagedCategories(safe, baseCategories), id);
  if (category.system) {
    safe.nameOverrides[id] = cleanName;
    safe.descriptionOverrides[id] = cleanDescription;
  } else {
    safe.custom = safe.custom.map((item) => item.id === id
      ? { ...item, name: cleanName, description: cleanDescription }
      : item);
  }
  return safe;
}

export function removeCategory(config, id, news, baseCategories) {
  const safe = cleanConfiguration(config);
  if (baseCategories.some((category) => category.id === id)) {
    throw new Error("دسته‌بندی‌های اصلی پروژه قابل حذف نیستند.");
  }
  if (!safe.custom.some((category) => category.id === id)) {
    throw new Error("دسته‌بندی موردنظر پیدا نشد.");
  }
  if (news.some((article) => article.category === id)) {
    throw new Error("ابتدا خبرهای وابسته را به دستهٔ دیگری منتقل کنید.");
  }
  safe.custom = safe.custom.filter((category) => category.id !== id);
  return safe;
}
