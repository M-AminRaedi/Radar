import assert from "node:assert/strict";
import test from "node:test";
import { createAuthGuard } from "../js/auth-guard.js";
import { PERMISSIONS } from "../js/permissions.js";

test("unauthenticated requests redirect away from admin pages", () => {
  let destination;
  const guard = createAuthGuard({
    getStaffUser: () => null,
    redirect: (path) => { destination = path; }
  });

  assert.equal(guard(PERMISSIONS.DASHBOARD_ACCESS), null);
  assert.equal(destination, "admin-login.html");
});

test("manager access is denied when the requested capability is not granted", () => {
  let destination;
  const guard = createAuthGuard({
    getStaffUser: () => ({ email: "manager@example.test", role: "manager" }),
    redirect: (path) => { destination = path; }
  });

  assert.equal(guard(PERMISSIONS.NEWS_DELETE), null);
  assert.equal(destination, "admin-login.html");
});

test("authorized staff identity is returned to the protected page", () => {
  let authorizedRole;
  const manager = { email: "manager@example.test", role: "manager" };
  const guard = createAuthGuard({
    getStaffUser: () => manager,
    onAuthorized: (user) => { authorizedRole = user.role; }
  });

  assert.equal(guard(PERMISSIONS.NEWS_PUBLISH), manager);
  assert.equal(authorizedRole, "manager");
});
