import type { ReactNode } from "react";
import {
  FaBell,
  FaBitcoin,
  FaBookOpen,
  FaBullseye,
  FaCrown,
  FaChartLine,
  FaUserGroup,
  FaListCheck,
  FaClipboardList,
  FaCreditCard,
  FaFileLines,
  FaFutbol,
  FaGamepad, FaDice,
  FaGauge,
  FaGear,
  FaGift,
  FaHand,
  FaHandshake,
  FaHeartPulse,
  FaHouse,
  FaIdCard,
  FaLifeRing,
  FaMoneyBillTransfer,
  FaNewspaper,
  FaReceipt,
  FaShieldHalved,
  FaSliders,
  FaTicket,
  FaTriangleExclamation,
  FaTrophy,
  FaUser,
  FaUserPlus,
  FaUserShield,
  FaUsers,
  FaWallet, FaPeopleGroup, FaPiggyBank, FaRobot, FaFire, FaStar, FaHandshakeAngle, FaCoins, FaMobileScreen, FaShirt, FaWandMagicSparkles, FaRankingStar, FaCode, FaBullhorn, FaGem, FaRectangleAd, FaStore, FaShop, FaTicketSimple, FaBagShopping } from "react-icons/fa6";

/** Navigation shared by sidebars, bottom nav, drawers and catch-all section pages. */

export type NavItem = { slug: string; label: string; icon: ReactNode; badge?: number };

export const userNav: NavItem[] = [
  { slug: "", label: "Dashboard", icon: <FaHouse /> },
  { slug: "sports", label: "Sports", icon: <FaFutbol /> },
  { slug: "virtual", label: "Virtual Football", icon: <FaGamepad /> },
  { slug: "specials", label: "Specials", icon: <FaStar /> },
  { slug: "games", label: "Games", icon: <FaDice /> },
  { slug: "bets", label: "My Bets", icon: <FaTicket /> },
  { slug: "group", label: "Group Tickets", icon: <FaPeopleGroup /> },
  { slug: "duels", label: "Challenge a Friend", icon: <FaHandshakeAngle /> },
  { slug: "assistant", label: "Ask Wealthora", icon: <FaRobot /> },
  { slug: "leaderboard", label: "Leaderboard", icon: <FaTrophy /> },
  { slug: "predict", label: "Predict & Win", icon: <FaBullseye /> },
  { slug: "fantasy", label: "Fantasy 5", icon: <FaShirt /> },
  { slug: "tips", label: "AI Tips", icon: <FaWandMagicSparkles /> },
  { slug: "tips-pro", label: "AI Tips Pro", icon: <FaGem /> },
  { slug: "battle", label: "Tipster Battle", icon: <FaRankingStar /> },
  { slug: "missions", label: "Missions", icon: <FaListCheck /> },
  { slug: "vip", label: "VIP Club", icon: <FaCrown /> },
  { slug: "tipsters", label: "Tipsters", icon: <FaUserGroup /> },
  { slug: "tip-market", label: "Tip Marketplace", icon: <FaStore /> },
  { slug: "stats", label: "My stats", icon: <FaChartLine /> },
  { slug: "predictions", label: "My predictions", icon: <FaListCheck /> },
  { slug: "wallet", label: "Wallet", icon: <FaWallet /> },
  { slug: "savings", label: "Win & Save", icon: <FaPiggyBank /> },
  { slug: "bills", label: "Airtime & Bills", icon: <FaMobileScreen /> },
  { slug: "markets", label: "Markets & Alerts", icon: <FaChartLine /> },
  { slug: "reseller", label: "Reseller", icon: <FaShop /> },
  { slug: "tickets", label: "Events & Tickets", icon: <FaTicketSimple /> },
  { slug: "store", label: "Store", icon: <FaBagShopping /> },
  { slug: "rewards", label: "Rewards", icon: <FaGift /> },
  { slug: "coins", label: "Wealth Coins", icon: <FaCoins /> },
  { slug: "referrals", label: "Referrals", icon: <FaUserPlus /> },
  { slug: "ambassador", label: "Ambassador", icon: <FaBullhorn /> },
  { slug: "agent", label: "Agent Portal", icon: <FaHandshake /> },
  { slug: "developer", label: "Developer API", icon: <FaCode /> },
  { slug: "advertise", label: "Advertise", icon: <FaRectangleAd /> },
  { slug: "read-and-earn", label: "Read & Earn", icon: <FaBookOpen /> },
  { slug: "transactions", label: "Transactions", icon: <FaReceipt /> },
  { slug: "notifications", label: "Notifications", icon: <FaBell /> },
  { slug: "support", label: "Support", icon: <FaLifeRing /> },
  { slug: "limits", label: "Safer Gambling", icon: <FaHand /> },
  { slug: "profile", label: "Profile", icon: <FaUser /> },
  { slug: "settings", label: "Settings", icon: <FaGear /> },
];

/** Mobile bottom tabs. Everything else lives in the "More" drawer. */
export const userBottomNav: NavItem[] = [
  { slug: "", label: "Home", icon: <FaHouse /> },
  { slug: "sports", label: "Sports", icon: <FaFutbol /> },
  { slug: "bets", label: "My Bets", icon: <FaTicket /> },
  { slug: "wallet", label: "Wallet", icon: <FaWallet /> },
  { slug: "profile", label: "Profile", icon: <FaUser /> },
];

const bottomSlugs = new Set(userBottomNav.map((i) => i.slug));
export const userDrawerNav = userNav.filter((i) => !bottomSlugs.has(i.slug));

export const adminNav: NavItem[] = [
  { slug: "", label: "Overview", icon: <FaGauge /> },
  { slug: "users", label: "Users", icon: <FaUsers /> },
  { slug: "kyc", label: "KYC", icon: <FaIdCard />, badge: 37 },
  { slug: "sportsbook", label: "Sportsbook", icon: <FaFutbol /> },
  { slug: "risk", label: "Risk", icon: <FaTriangleExclamation /> },
  { slug: "games", label: "Games", icon: <FaDice /> },
  { slug: "payments", label: "Payments", icon: <FaCreditCard />, badge: 4 },
  { slug: "crypto", label: "Crypto", icon: <FaBitcoin /> },
  { slug: "wallets", label: "Wallets", icon: <FaWallet /> },
  { slug: "withdrawals", label: "Withdrawals", icon: <FaMoneyBillTransfer />, badge: 12 },
  { slug: "rewards", label: "Rewards", icon: <FaGift /> },
  { slug: "promotions", label: "Promotions", icon: <FaFire /> },
  { slug: "specials", label: "Specials", icon: <FaStar /> },
  { slug: "developer", label: "Developer API", icon: <FaCode /> },
  { slug: "predict", label: "Predict & Win", icon: <FaBullseye /> },
  { slug: "referrals", label: "Referrals", icon: <FaUserPlus /> },
  { slug: "agents", label: "Agents", icon: <FaHandshake /> },
  { slug: "read-and-earn", label: "Read & Earn", icon: <FaBookOpen /> },
  { slug: "content", label: "Content", icon: <FaNewspaper /> },
  { slug: "ads", label: "Adverts", icon: <FaRectangleAd /> },
  { slug: "events", label: "Events", icon: <FaTicketSimple /> },
  { slug: "store", label: "Store", icon: <FaBagShopping /> },
  { slug: "notifications", label: "Notifications", icon: <FaBell /> },
  { slug: "support", label: "Support", icon: <FaLifeRing />, badge: 8 },
  { slug: "ai-chats", label: "AI chats", icon: <FaRobot /> },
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
