// حساب‌های محلی: همه‌چیز فقط در LocalStorage همین مرورگر نگه‌داری می‌شود.
// گذرواژه هیچ‌وقت خام ذخیره نمی‌شود؛ فقط PBKDF2-SHA256 با نمک تصادفی هر کاربر.
// توجه: بدون سرور، این لایه جلوی کاربری را که ابزار توسعه‌دهندهٔ مرورگر را باز می‌کند نمی‌گیرد.

export const USERS_KEY = "ai-radar-users-v1";
export const SESSION_KEY = "ai-radar-session-v1";
export const ATTEMPTS_KEY = "ai-radar-auth-attempts-v1";

export const PBKDF2_ITERATIONS = 210000;
export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MS = 5 * 60 * 1000;

export class AuthError extends Error {}

const encoder = new TextEncoder();
const DUMMY_SALT = new Uint8Array(16);

function toBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function derive(password, salt, iterations) {
  if (!globalThis.crypto?.subtle) {
    throw new AuthError("رمزنگاری امن در این نشانی در دسترس نیست؛ سایت را از localhost یا HTTPS باز کنید.");
  }
  const key = await crypto.subtle.importKey("raw", encoder.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function validateRegistration({ name, email, password, confirmation }) {
  const cleanName = String(name ?? "").trim();
  if (cleanName && (cleanName.length < 2 || cleanName.length > 60)) return "نام باید بین ۲ تا ۶۰ نویسه باشد.";
  const cleanEmail = normalizeEmail(email);
  if (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) return "ایمیل معتبر نیست.";
  const secret = String(password ?? "");
  if (secret.length < 8 || secret.length > 128) return "گذرواژه باید بین ۸ تا ۱۲۸ نویسه باشد.";
  if (!/\p{L}/u.test(secret) || !/\p{N}/u.test(secret)) return "گذرواژه باید هم حرف و هم عدد داشته باشد.";
  if (secret.toLowerCase() === cleanEmail) return "گذرواژه نباید با ایمیل یکی باشد.";
  if (confirmation !== undefined && secret !== confirmation) return "گذرواژه و تکرار آن یکسان نیستند.";
  return null;
}

export function normalizePhone(phone) {
  const digits = String(phone ?? "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+98")) return `0${digits.slice(3)}`;
  if (digits.startsWith("0098")) return `0${digits.slice(4)}`;
  if (digits.startsWith("98") && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

export function validateProfile({ firstName, lastName, phone }) {
  const cleanFirst = String(firstName ?? "").trim();
  const cleanLast = String(lastName ?? "").trim();
  const cleanPhone = normalizePhone(phone);
  if (cleanFirst.length < 2 || cleanFirst.length > 40) return "نام باید بین ۲ تا ۴۰ نویسه باشد.";
  if (cleanLast.length < 2 || cleanLast.length > 40) return "نام خانوادگی باید بین ۲ تا ۴۰ نویسه باشد.";
  if (!/^09\d{9}$/.test(cleanPhone)) return "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.";
  return null;
}

function displayName(user) {
  const full = [user.firstName, user.lastName].map((part) => String(part ?? "").trim()).filter(Boolean).join(" ");
  return full || String(user.name ?? "").trim();
}

function publicUser(user) {
  const firstName = String(user.firstName ?? "").trim();
  const lastName = String(user.lastName ?? "").trim();
  const phone = String(user.phone ?? "").trim();
  return {
    id: user.id,
    name: displayName(user),
    firstName,
    lastName,
    phone,
    email: user.email,
    role: "user",
    createdAt: user.createdAt,
    profileComplete: Boolean(firstName && lastName && phone)
  };
}

export function createAuthStore(
  storage = (() => { try { return globalThis.localStorage; } catch { return null; } })(),
  { iterations = PBKDF2_ITERATIONS, now = () => Date.now(), allowRegistration = true } = {}
) {
  function readJson(key, fallback) {
    try {
      const stored = storage.getItem(key);
      return stored === null ? fallback : JSON.parse(stored);
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      throw new AuthError("ذخیره‌سازی مرورگر در دسترس نیست؛ تغییرات ذخیره نشد.");
    }
  }

  function removeKey(key) {
    try { storage.removeItem(key); } catch { /* نادیده */ }
  }

  function getUsers() {
    const users = readJson(USERS_KEY, []);
    return Array.isArray(users)
      ? users.filter((user) => user && typeof user.id === "string" && typeof user.email === "string"
        && typeof user.salt === "string" && typeof user.hash === "string")
      : [];
  }

  function startSession(user) {
    writeJson(SESSION_KEY, { userId: user.id, expiresAt: now() + SESSION_MS });
  }

  function getSessionUser() {
    const session = readJson(SESSION_KEY, null);
    if (!session || typeof session.userId !== "string" || !(session.expiresAt > now())) {
      if (session) removeKey(SESSION_KEY);
      return null;
    }
    const user = getUsers().find((item) => item.id === session.userId);
    if (!user) {
      removeKey(SESSION_KEY);
      return null;
    }
    return publicUser(user);
  }

  async function register({ name, email, password, confirmation }) {
    if (!allowRegistration) throw new AuthError("ثبت‌نام عمومی در این نسخه غیرفعال است.");
    const problem = validateRegistration({ name, email, password, confirmation });
    if (problem) throw new AuthError(problem);
    const users = getUsers();
    const cleanEmail = normalizeEmail(email);
    if (users.some((user) => user.email === cleanEmail)) throw new AuthError("این ایمیل قبلاً ثبت شده است.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await derive(password, salt, iterations);
    const user = {
      id: crypto.randomUUID(),
      name: String(name ?? "").trim(),
      firstName: "",
      lastName: "",
      phone: "",
      email: cleanEmail,
      role: "user",
      salt: toBase64(salt),
      hash: toBase64(hash),
      iterations,
      createdAt: new Date(now()).toISOString()
    };
    writeJson(USERS_KEY, [...users, user]);
    startSession(user);
    return publicUser(user);
  }

  async function login({ email, password }) {
    const cleanEmail = normalizeEmail(email);
    const attempts = readJson(ATTEMPTS_KEY, {});
    const record = attempts[cleanEmail] ?? { count: 0, lockedUntil: 0 };
    if (record.lockedUntil > now()) {
      const minutes = Math.ceil((record.lockedUntil - now()) / 60000).toLocaleString("fa-IR");
      throw new AuthError(`تلاش‌های ناموفق زیاد بود. حدود ${minutes} دقیقهٔ دیگر دوباره امتحان کنید.`);
    }
    const user = getUsers().find((item) => item.email === cleanEmail);
    // برای یکسان‌ماندن زمان پاسخ، حتی اگر کاربر وجود نداشته باشد هش محاسبه می‌شود.
    const salt = user ? fromBase64(user.salt) : DUMMY_SALT;
    const computed = await derive(String(password ?? ""), salt, user?.iterations ?? iterations);
    const valid = Boolean(user) && safeEqual(computed, fromBase64(user.hash));
    if (!valid) {
      const count = record.count + 1;
      attempts[cleanEmail] = count >= MAX_FAILED_ATTEMPTS
        ? { count: 0, lockedUntil: now() + LOCK_MS }
        : { count, lockedUntil: 0 };
      writeJson(ATTEMPTS_KEY, attempts);
      throw new AuthError("ایمیل یا گذرواژه نادرست است.");
    }
    delete attempts[cleanEmail];
    writeJson(ATTEMPTS_KEY, attempts);
    startSession(user);
    return publicUser(user);
  }

  function logout() {
    removeKey(SESSION_KEY);
  }

  function updateProfile({ name, firstName, lastName, phone }) {
    const session = getSessionUser();
    if (!session) throw new AuthError("نشست کاربری معتبر نیست؛ دوباره وارد شوید.");
    const users = getUsers();
    const current = users.find((item) => item.id === session.id);
    if (!current) throw new AuthError("نشست کاربری معتبر نیست؛ دوباره وارد شوید.");
    let next = { ...current };
    if (firstName !== undefined || lastName !== undefined || phone !== undefined) {
      const problem = validateProfile({
        firstName: firstName ?? current.firstName,
        lastName: lastName ?? current.lastName,
        phone: phone ?? current.phone
      });
      if (problem) throw new AuthError(problem);
      next = {
        ...next,
        firstName: String(firstName ?? current.firstName).trim(),
        lastName: String(lastName ?? current.lastName).trim(),
        phone: normalizePhone(phone ?? current.phone)
      };
      next.name = `${next.firstName} ${next.lastName}`.trim();
    } else {
      const cleanName = String(name ?? "").trim();
      if (cleanName.length < 2 || cleanName.length > 60) {
        throw new AuthError("نام نمایشی باید بین ۲ تا ۶۰ نویسه باشد.");
      }
      next.name = cleanName;
    }
    writeJson(USERS_KEY, users.map((item) => item.id === session.id ? next : item));
    return publicUser(next);
  }

  return { register, login, logout, getSessionUser, getUsers, updateProfile };
}

export const authStore = createAuthStore();
