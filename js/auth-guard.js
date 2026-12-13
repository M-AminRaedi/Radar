import { staffAuth } from "./staff-auth.js";
import { hasPermission } from "./permissions.js";

export function createAuthGuard({
  getStaffUser = () => staffAuth.getStaffUser(),
  canAccess = hasPermission,
  redirect = (path) => window.location.replace(path),
  onAuthorized = (user) => { document.body.dataset.staffRole = user.role; }
} = {}) {
  return function requireStaff(permission) {
    const user = getStaffUser();
    if (!user || (permission && !canAccess(user.role, permission))) {
      redirect("admin-login.html");
      return null;
    }
    onAuthorized(user);
    return user;
  };
}

export const requireStaff = createAuthGuard();
