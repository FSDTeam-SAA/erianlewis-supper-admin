// Roles allowed to use the admin dashboard. Keep in sync with the backend
// (erianlewis_backend/src/lib/types.js → ADMIN_ROLES).
export const SUPER_ADMIN = "SUPER_ADMIN";
export const ADMIN = "ADMIN";
export const ADMIN_ROLES = [SUPER_ADMIN, ADMIN] as const;

export const isAdminRole = (role?: string | null): boolean =>
  !!role && (ADMIN_ROLES as readonly string[]).includes(role);

export const isSuperAdmin = (role?: string | null): boolean => role === SUPER_ADMIN;
