/** Role-based access control. Checked server-side on every admin page and action. */

export type Role = "user" | "super_admin" | "finance_admin" | "kyc_admin" | "investment_admin" | "support_admin";

export type Permission =
  | "admin.access"
  | "users.read"
  | "users.manage"
  | "kyc.review"
  | "withdrawals.review"
  | "deposits.review"
  | "payments.read"
  | "sportsbook.manage"
  | "rewards.manage"
  | "content.manage"
  | "support.manage"
  | "fraud.review"
  | "reports.export"
  | "settings.manage"
  | "roles.manage"
  | "audit.read"
  | "health.read";

const all: Permission[] = [
  "admin.access", "users.read", "users.manage", "kyc.review", "withdrawals.review", "deposits.review", "payments.read", "sportsbook.manage",
  "rewards.manage", "content.manage", "support.manage", "fraud.review", "reports.export", "settings.manage", "roles.manage", "audit.read", "health.read",
];
const base: Permission[] = ["admin.access", "users.read", "audit.read", "health.read"];

const grants: Record<Role, Permission[]> = {
  user: [],
  super_admin: all,
  finance_admin: [...base, "withdrawals.review", "deposits.review", "payments.read", "reports.export", "fraud.review"],
  kyc_admin: [...base, "kyc.review", "fraud.review"],
  investment_admin: [...base, "sportsbook.manage", "reports.export"],
  support_admin: [...base, "users.manage", "support.manage", "content.manage", "rewards.manage"],
};

export const roleLabel: Record<Role, string> = {
  user: "User",
  super_admin: "Super Admin",
  finance_admin: "Finance Admin",
  kyc_admin: "KYC Admin",
  investment_admin: "Sportsbook Admin",
  support_admin: "Support Admin",
};

export function can(role: Role, permission: Permission): boolean {
  return grants[role].includes(permission);
}

export const isAdminRole = (role: Role) => can(role, "admin.access");

/** Which permission each admin section needs. "" is the Overview. */
export const sectionPermission: Record<string, Permission> = {
  "": "admin.access",
  users: "users.read",
  online: "users.read",
  "ai-tips": "users.read",
  "pro-sales": "reports.export",
  kyc: "kyc.review",
  sportsbook: "sportsbook.manage",
  risk: "sportsbook.manage",
  payments: "deposits.review",
  crypto: "deposits.review",
  wallets: "payments.read",
  withdrawals: "withdrawals.review",
  rewards: "rewards.manage",
  promotions: "rewards.manage",
  specials: "sportsbook.manage",
  developer: "users.manage",
  "ai-chats": "support.manage",
  predict: "rewards.manage",
  games: "sportsbook.manage",
  referrals: "rewards.manage",
  agents: "rewards.manage",
  "read-and-earn": "rewards.manage",
  content: "content.manage",
  ads: "content.manage",
  events: "content.manage",
  store: "content.manage",
  notifications: "content.manage",
  social: "content.manage",
  support: "support.manage",
  fraud: "fraud.review",
  reports: "reports.export",
  settings: "settings.manage",
  roles: "roles.manage",
  "audit-logs": "audit.read",
  "system-health": "health.read",
  search: "users.read",
};
