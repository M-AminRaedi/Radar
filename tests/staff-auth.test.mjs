import assert from "node:assert/strict";
import test from "node:test";
import { createStaffAuth, STAFF_SESSION_KEY } from "../js/staff-auth.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key)
  };
}

const accounts = [
  { email: "admin@example.test", password: "local-admin-demo-only", role: "admin" },
  { email: "manager@example.test", password: "local-manager-demo-only", role: "manager" }
];

test("admin login creates a role session that survives a page refresh", () => {
  const storage = memoryStorage();
  const firstAuth = createStaffAuth({ accounts, storage, now: () => 10_000 });

  assert.deepEqual(firstAuth.signInWithPassword(" ADMIN@example.test ", "local-admin-demo-only"), {
    email: "admin@example.test",
    role: "admin"
  });
  assert.equal(JSON.stringify(storage.getItem(STAFF_SESSION_KEY)).includes("local-admin-demo-only"), false);

  const refreshedAuth = createStaffAuth({ accounts, storage, now: () => 11_000 });
  assert.deepEqual(refreshedAuth.getStaffUser(), {
    email: "admin@example.test",
    role: "admin"
  });
});

test("manager login returns the configured manager role", () => {
  const auth = createStaffAuth({ accounts, storage: memoryStorage(), now: () => 10_000 });

  assert.deepEqual(auth.signInWithPassword("manager@example.test", "local-manager-demo-only"), {
    email: "manager@example.test",
    role: "manager"
  });
});

test("incorrect credentials are rejected without creating a session", () => {
  const storage = memoryStorage();
  const auth = createStaffAuth({ accounts, storage, now: () => 10_000 });

  assert.throws(
    () => auth.signInWithPassword("manager@example.test", "wrong-password"),
    /ایمیل یا گذرواژه نادرست است/
  );
  assert.equal(storage.getItem(STAFF_SESSION_KEY), null);
});

test("expired sessions are cleared and logout removes the current session", () => {
  const storage = memoryStorage();
  const auth = createStaffAuth({ accounts, storage, now: () => 10_000, sessionDuration: 1000 });
  auth.signInWithPassword("admin@example.test", "local-admin-demo-only");

  assert.equal(createStaffAuth({ accounts, storage, now: () => 11_001 }).getStaffUser(), null);
  assert.equal(storage.getItem(STAFF_SESSION_KEY), null);

  auth.signInWithPassword("manager@example.test", "local-manager-demo-only");
  auth.signOut();
  assert.equal(auth.getStaffUser(), null);
});

test("malformed or unsupported account roles are rejected", () => {
  const auth = createStaffAuth({
    accounts: [{ email: "viewer@example.test", password: "local-demo-only", role: "viewer" }],
    storage: memoryStorage()
  });

  assert.throws(() => auth.signInWithPassword("viewer@example.test", "local-demo-only"), /حساب آزمایشی معتبر نیست/);
});

test("admin can manage local staff accounts without exposing stored passwords in the listing", () => {
  const storage = memoryStorage();
  const auth = createStaffAuth({ accounts, storage, accountStorage: storage });

  auth.upsertStaffAccount({
    email: "editor@example.test",
    password: "editor-local-pass",
    role: "manager"
  });
  assert.deepEqual(auth.listStaffAccounts().find((account) => account.email === "editor@example.test"), {
    email: "editor@example.test",
    role: "manager"
  });
  assert.equal(JSON.stringify(auth.listStaffAccounts()).includes("editor-local-pass"), false);
  assert.deepEqual(auth.signInWithPassword("editor@example.test", "editor-local-pass"), {
    email: "editor@example.test",
    role: "manager"
  });

  auth.removeStaffAccount("editor@example.test");
  assert.equal(auth.listStaffAccounts().some((account) => account.email === "editor@example.test"), false);
});

test("local staff management cannot remove the last admin or create duplicate emails", () => {
  const storage = memoryStorage();
  const auth = createStaffAuth({ accounts, storage, accountStorage: storage });

  assert.throws(() => auth.removeStaffAccount("admin@example.test"), /حداقل یک حساب مدیر اصلی/);
  auth.upsertStaffAccount({ email: "editor@example.test", password: "editor-local-pass", role: "manager" });
  assert.throws(
    () => auth.upsertStaffAccount({ email: "EDITOR@example.test", password: "other-local-pass", role: "manager" }),
    /ایمیل تکراری/
  );
});

test("changing a staff member's role invalidates their existing session", () => {
  const storage = memoryStorage();
  const auth = createStaffAuth({ accounts, storage, accountStorage: storage, now: () => 10_000 });
  auth.signInWithPassword("manager@example.test", "local-manager-demo-only");

  auth.upsertStaffAccount({
    existingEmail: "manager@example.test",
    email: "manager@example.test",
    role: "admin"
  });

  assert.equal(auth.getStaffUser(), null);
});
