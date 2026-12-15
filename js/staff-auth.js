import { ADMIN_USERS } from "./config/admin-config.js";
import { api } from "./server-api.js";

export const STAFF_SESSION_KEY = "ai-radar-staff-session-v1";
export const STAFF_ACCOUNTS_KEY = "ai-radar-local-staff-accounts-v1";
export const STAFF_SESSION_MS = 8 * 60 * 60 * 1000;

export class StaffAuthError extends Error {}

function getDefaultStorage() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function getDefaultAccountStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function createStaffAuth(options = {}) {
  const accounts = options.accounts ?? ADMIN_USERS;
  const storage = options.storage ?? getDefaultStorage();
  const accountStorage = options.accountStorage ?? getDefaultAccountStorage() ?? storage;
  const now = options.now ?? (() => Date.now());
  const sessionDuration = options.sessionDuration ?? STAFF_SESSION_MS;

  function requireStorage() {
    if (!storage) throw new StaffAuthError("ذخیره‌سازی نشست در این مرورگر در دسترس نیست.");
    return storage;
  }

  function getAccounts() {
    try {
      const stored = accountStorage?.getItem(STAFF_ACCOUNTS_KEY);
      if (stored === null || stored === undefined) return accounts;
      const parsed = JSON.parse(stored);
      if (!Array.isArray(parsed)) throw new Error("فهرست حساب‌ها آرایه نیست.");
      return parsed;
    } catch (error) {
      throw new StaffAuthError(`خواندن حساب‌های آزمایشی ناموفق بود: ${error.message}`);
    }
  }

  function validateAccounts(nextAccounts) {
    if (!Array.isArray(nextAccounts) || !nextAccounts.length) {
      throw new StaffAuthError("فهرست حساب‌های کارکنان نمی‌تواند خالی باشد.");
    }
    const emails = new Set();
    for (const account of nextAccounts) {
      const email = normalizeEmail(account?.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
        || typeof account.password !== "string" || account.password.length < 8
        || !["admin", "manager"].includes(account.role)) {
        throw new StaffAuthError("ایمیل، گذرواژهٔ حداقل ۸ نویسه‌ای یا نقش یکی از حساب‌ها معتبر نیست.");
      }
      if (emails.has(email)) throw new StaffAuthError("ایمیل تکراری در فهرست کارکنان وجود دارد.");
      emails.add(email);
    }
    if (!nextAccounts.some((account) => account.role === "admin")) {
      throw new StaffAuthError("حداقل یک حساب مدیر اصلی باید باقی بماند.");
    }
  }

  function saveAccounts(nextAccounts) {
    validateAccounts(nextAccounts);
    try {
      if (!accountStorage) throw new Error("ذخیره‌سازی محلی در دسترس نیست.");
      accountStorage.setItem(STAFF_ACCOUNTS_KEY, JSON.stringify(nextAccounts));
    } catch (error) {
      if (error instanceof StaffAuthError) throw error;
      throw new StaffAuthError(`ذخیرهٔ حساب‌های کارکنان ناموفق بود: ${error.message}`);
    }
  }

  function clearSession() {
    try {
      requireStorage().removeItem(STAFF_SESSION_KEY);
    } catch (error) {
      if (error instanceof StaffAuthError) throw error;
      throw new StaffAuthError("پاک‌کردن نشست آزمایشی ناموفق بود.");
    }
  }

  function readSession() {
    let value;
    try {
      value = requireStorage().getItem(STAFF_SESSION_KEY);
    } catch (error) {
      if (error instanceof StaffAuthError) throw error;
      throw new StaffAuthError("خواندن نشست آزمایشی ناموفق بود.");
    }
    if (!value) return null;

    try {
      const session = JSON.parse(value);
      if (typeof session.email === "string" && (session.role === "admin" || session.role === "manager")
        && Number.isFinite(session.expiresAt)) {
        return session;
      }
    } catch {
      clearSession();
      return null;
    }
    clearSession();
    return null;
  }

  function getStaffUser() {
    if (globalThis.__AI_RADAR_SERVER === true) {
      const serverUser = globalThis.__AI_RADAR_SERVER_USER;
      if (!serverUser || (serverUser.role !== "admin" && serverUser.role !== "manager") || typeof serverUser.email !== "string") {
        return null;
      }
      return { email: serverUser.email, role: serverUser.role };
    }
    const session = readSession();
    if (!session) return null;
    if (session.expiresAt <= now()) {
      clearSession();
      return null;
    }

    const configuredAccounts = getAccounts();
    const configuredAccount = Array.isArray(configuredAccounts)
      ? configuredAccounts.find((account) => normalizeEmail(account?.email) === session.email)
      : null;
    if (!configuredAccount || configuredAccount.role !== session.role
      || !["admin", "manager"].includes(configuredAccount.role)) {
      clearSession();
      return null;
    }

    return { email: session.email, role: session.role };
  }

  function signInWithPassword(email, password) {
    const cleanEmail = normalizeEmail(email);
    const cleanPassword = String(password ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || !cleanPassword) {
      throw new StaffAuthError("ایمیل و گذرواژهٔ معتبر را وارد کنید.");
    }

    const configuredAccounts = getAccounts();
    if (!configuredAccounts.length) {
      throw new StaffAuthError("ورود کارکنان فقط از طریق سرور انجام می‌شود. گذرواژه داخل فایل‌های سایت قرار ندارد.");
    }
    const account = Array.isArray(configuredAccounts)
      ? configuredAccounts.find((item) => normalizeEmail(item?.email) === cleanEmail)
      : null;
    if (!account || account.password !== cleanPassword) {
      throw new StaffAuthError("ایمیل یا گذرواژه نادرست است.");
    }
    if (!["admin", "manager"].includes(account.role)) {
      throw new StaffAuthError("حساب آزمایشی معتبر نیست؛ نقش باید admin یا manager باشد.");
    }

    const session = {
      email: cleanEmail,
      role: account.role,
      expiresAt: now() + sessionDuration
    };
    try {
      requireStorage().setItem(STAFF_SESSION_KEY, JSON.stringify(session));
    } catch (error) {
      if (error instanceof StaffAuthError) throw error;
      throw new StaffAuthError("ذخیرهٔ نشست آزمایشی ناموفق بود.");
    }
    return { email: cleanEmail, role: account.role };
  }

  async function signOut() {
    if (globalThis.__AI_RADAR_SERVER === true) {
      globalThis.__AI_RADAR_SERVER_USER = null;
      try {
        await api("/api/auth/logout", { method: "POST" });
      } catch {
        /* خروج محلی ادامه پیدا می‌کند */
      }
    }
    clearSession();
  }

  function listStaffAccounts() {
    return getAccounts()
      .filter((account) => account && typeof account.email === "string")
      .map((account) => ({ email: account.email, role: account.role }));
  }

  function upsertStaffAccount({ existingEmail = "", email, password = "", role }) {
    const cleanEmail = normalizeEmail(email);
    const cleanExistingEmail = normalizeEmail(existingEmail);
    const configuredAccounts = getAccounts().map((account) => ({ ...account }));
    const index = cleanExistingEmail
      ? configuredAccounts.findIndex((account) => normalizeEmail(account.email) === cleanExistingEmail)
      : -1;
    if (cleanExistingEmail && index < 0) throw new StaffAuthError("حساب موردنظر پیدا نشد.");
    const existing = index >= 0 ? configuredAccounts[index] : null;
    const account = {
      email: cleanEmail,
      password: password ? String(password) : existing?.password,
      role
    };
    if (index >= 0) configuredAccounts[index] = account;
    else configuredAccounts.push(account);
    saveAccounts(configuredAccounts);
    return { email: account.email, role: account.role };
  }

  function removeStaffAccount(email) {
    const cleanEmail = normalizeEmail(email);
    const configuredAccounts = getAccounts();
    const next = configuredAccounts.filter((account) => normalizeEmail(account.email) !== cleanEmail);
    if (next.length === configuredAccounts.length) throw new StaffAuthError("حساب موردنظر پیدا نشد.");
    saveAccounts(next);
  }

  return { getStaffUser, signInWithPassword, signOut, listStaffAccounts, upsertStaffAccount, removeStaffAccount };
}

export const staffAuth = createStaffAuth();
