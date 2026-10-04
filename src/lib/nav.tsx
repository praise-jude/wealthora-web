import type { ReactNode } from "react";
import {
  FaArrowRightArrowLeft,
  FaBell,
  FaBitcoin,
  FaBookOpen,
  FaBuilding,
  FaChartPie,
  FaClipboardList,
  FaCompass,
  FaCreditCard,
  FaFileLines,
  FaGauge,
  FaGear,
  FaGift,
  FaHeartPulse,
  FaHouse,
  FaIdCard,
  FaLifeRing,
  FaMoneyBillTransfer,
  FaNewspaper,
  FaReceipt,
  FaShieldHalved,
  FaSliders,
  FaUser,
  FaUserPlus,
  FaUserShield,
  FaUsers,
  FaWallet,
} from "react-icons/fa6";

/** Navigation shared by sidebars, bottom nav, drawers and catch-all section pages. */

export type NavItem = { slug: string; label: string; icon: ReactNode; badge?: number };

export const userNav: NavItem[] = [
  { slug: "", label: "Dashboard", icon: <FaHouse /> },
  { slug: "explore", label: "Explore", icon: <FaCompass /> },
  { slug: "investments", label: "Investments", icon: <FaBuilding /> },
  { slug: "market", label: "Market", icon: <FaArrowRightArrowLeft /> },
  { slug: "wallet", label: "Wallet", icon: <FaWallet /> },
  { slug: "rewards", label: "Rewards", icon: <FaGift /> },
  { slug: "referrals", label: "Referrals", icon: <FaUserPlus /> },
  { slug: "read-and-earn", label: "Read & Earn", icon: <FaBookOpen /> },
  { slug: "transactions", label: "Transactions", icon: <FaReceipt /> },
  { slug: "notifications", label: "Notifications", icon: <FaBell /> },
  { slug: "support", label: "Support", icon: <FaLifeRing /> },
  { slug: "profile", label: "Profile", icon: <FaUser /> },
  { slug: "settings", label: "Settings", icon: <FaGear /> },
];

/** Mobile bottom tabs. Everything else lives in the "More" drawer. */
export const userBottomNav: NavItem[] = [
  { slug: "", label: "Home", icon: <FaHouse /> },
  { slug: "explore", label: "Explore", icon: <FaCompass /> },
  { slug: "wallet", label: "Wallet", icon: <FaWallet /> },
  { slug: "investments", label: "Invest", icon: <FaBuilding /> },
  { slug: "profile", label: "Profile", icon: <FaUser /> },
];

const bottomSlugs = new Set(userBottomNav.map((i) => i.slug));
export const userDrawerNav = userNav.filter((i) => !bottomSlugs.has(i.slug));

export const adminNav: NavItem[] = [
  { slug: "", label: "Overview", icon: <FaGauge /> },
  { slug: "users", label: "Users", icon: <FaUsers /> },
  { slug: "kyc", label: "KYC", icon: <FaIdCard />, badge: 37 },
  { slug: "properties", label: "Properties", icon: <FaBuilding /> },
  { slug: "investments", label: "Investments", icon: <FaChartPie /> },
  { slug: "market", label: "Market", icon: <FaArrowRightArrowLeft /> },
  { slug: "payments", label: "Payments", icon: <FaCreditCard />, badge: 4 },
  { slug: "crypto", label: "Crypto", icon: <FaBitcoin /> },
  { slug: "wallets", label: "Wallets", icon: <FaWallet /> },
  { slug: "withdrawals", label: "Withdrawals", icon: <FaMoneyBillTransfer />, badge: 12 },
  { slug: "rewards", label: "Rewards", icon: <FaGift /> },
  { slug: "referrals", label: "Referrals", icon: <FaUserPlus /> },
  { slug: "read-and-earn", label: "Read & Earn", icon: <FaBookOpen /> },
  { slug: "content", label: "Content", icon: <FaNewspaper /> },
  { slug: "notifications", label: "Notifications", icon: <FaBell /> },
  { slug: "support", label: "Support", icon: <FaLifeRing />, badge: 8 },
  { slug: "fraud", label: "Fraud", icon: <FaShieldHalved />, badge: 6 },
  { slug: "reports", label: "Reports", icon: <FaFileLines /> },
  { slug: "settings", label: "Settings", icon: <FaSliders /> },
  { slug: "roles", label: "Roles", icon: <FaUserShield /> },
  { slug: "audit-logs", label: "Audit Logs", icon: <FaClipboardList /> },
  { slug: "system-health", label: "System Health", icon: <FaHeartPulse /> },
];

export const findNav = (items: NavItem[], slug: string) => items.find((i) => i.slug === slug);

/** Active slug for a pathname under a base, e.g. ("/dashboard/wallet", "/dashboard") → "wallet". */
export function activeSlug(pathname: string, base: string): string {
  return pathname.slice(base.length).replace(/^\//, "").split("/")[0] ?? "";
}
