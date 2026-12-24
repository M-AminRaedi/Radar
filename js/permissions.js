export const PERMISSIONS = Object.freeze({
  DASHBOARD_ACCESS: "dashboard:access",
  NEWS_CREATE: "news:create",
  NEWS_UPDATE: "news:update",
  NEWS_DELETE: "news:delete",
  NEWS_PUBLISH: "news:publish",
  CATEGORIES_MANAGE: "categories:manage",
  USERS_MANAGE: "users:manage",
  STAFF_MANAGE: "staff:manage",
  SETTINGS_MANAGE: "settings:manage",
  ACTIVITY_VIEW: "activity:view",
  NEWS_RESET: "news:reset",
  SOURCES_MANAGE: "sources:manage",
  REPORTS_VIEW: "reports:view"
});

const ROLE_PERMISSIONS = Object.freeze({
  admin: new Set(Object.values(PERMISSIONS)),
  manager: new Set([
    PERMISSIONS.DASHBOARD_ACCESS,
    PERMISSIONS.NEWS_CREATE,
    PERMISSIONS.NEWS_UPDATE,
    PERMISSIONS.NEWS_PUBLISH,
    PERMISSIONS.ACTIVITY_VIEW,
    PERMISSIONS.REPORTS_VIEW
  ])
});

const ADMIN_NAV_VIEWS = Object.freeze({
  admin: ["overview", "homepage", "news", "sources", "reports", "categories", "users", "activity", "staff", "settings"],
  manager: ["overview", "homepage", "news", "reports", "activity"]
});

export function hasPermission(role, permission) {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getAdminNavViews(role) {
  return [...(ADMIN_NAV_VIEWS[role] ?? [])];
}
