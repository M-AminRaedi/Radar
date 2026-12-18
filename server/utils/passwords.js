import { scrypt as scryptCallback, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

export const STAFF_PASSWORD_MIN_LENGTH = 8;
export const STAFF_PASSWORD_MAX_LENGTH = 200;

export function isValidStaffPassword(password) {
  return typeof password === "string"
    && password.length >= STAFF_PASSWORD_MIN_LENGTH
    && password.length <= STAFF_PASSWORD_MAX_LENGTH;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 32, SCRYPT_OPTIONS);
  return `scrypt$${salt}$${key.toString("hex")}`;
}

export async function verifyPassword(password, stored) {
  const [algorithm, salt, hex] = String(stored || "").split("$");
  if (algorithm !== "scrypt" || !salt || !hex) return false;
  const actual = await scrypt(String(password), salt, 32, SCRYPT_OPTIONS);
  const expected = Buffer.from(hex, "hex");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(actual, expected);
}

export function newSessionToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashSessionToken(token) };
}

export function hashSessionToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}
