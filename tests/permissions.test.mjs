import assert from "node:assert/strict";
import test from "node:test";
import { getAdminNavViews, hasPermission, PERMISSIONS } from "../js/permissions.js";

test("admin has full content and administration permissions", () => {
  for (const permission of Object.values(PERMISSIONS)) {
    assert.equal(hasPermission("admin", permission), true);
  }
});

test("manager can manage and publish news but cannot delete or manage sensitive settings", () => {
  assert.equal(hasPermission("manager", PERMISSIONS.NEWS_CREATE), true);
  assert.equal(hasPermission("manager", PERMISSIONS.NEWS_UPDATE), true);
  assert.equal(hasPermission("manager", PERMISSIONS.NEWS_PUBLISH), true);
  assert.equal(hasPermission("manager", PERMISSIONS.NEWS_DELETE), false);
  assert.equal(hasPermission("manager", PERMISSIONS.CATEGORIES_MANAGE), false);
  assert.equal(hasPermission("manager", PERMISSIONS.USERS_MANAGE), false);
  assert.equal(hasPermission("manager", PERMISSIONS.STAFF_MANAGE), false);
  assert.equal(hasPermission("manager", PERMISSIONS.SETTINGS_MANAGE), false);
});

test("unknown roles do not receive permissions", () => {
  assert.equal(hasPermission("user", PERMISSIONS.NEWS_CREATE), false);
  assert.equal(hasPermission("unknown", PERMISSIONS.SETTINGS_MANAGE), false);
});

test("admin and manager navigation expose the editorial sections for their role", () => {
  assert.deepEqual(getAdminNavViews("admin"), ["overview", "homepage", "news", "sources", "reports", "categories", "users", "activity", "staff", "settings"]);
  assert.deepEqual(getAdminNavViews("manager"), ["overview", "homepage", "news", "reports", "activity"]);
  assert.deepEqual(getAdminNavViews("unknown"), []);
});
