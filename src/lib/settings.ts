/** Platform rules that admins can change in Admin → Settings (super admin only). Shared by the settings screen and the server. */
export type NumberKey =
  | "withdrawalThreshold"
  | "minWithdrawal"
  | "maxOpenDeposits"
  | "cardMin"
  | "cardMax"
  | "fxUsd"
  | "fxGbp"
  | "fxEur"
  | "referralReward"
  | "signupBonus"
  | "readPoints"
  | "readPointValue"
  | "readDailyLimit"
  | "marketFeePct"
  | "marketBandPct"
  | "marketMinHoldDays";

export type Settings = Record<NumberKey, number> & {
  signupsOpen: boolean;
  /** Members bet with their real Funding wallet. Off = demo (play) money only. */
  realBetting: boolean;
  cryptoTwoApprovers: boolean;
  /** Members can list units for other members to buy. */
  marketEnabled: boolean;
  /** Members see a "back soon" page; admins keep working. Payments still get recorded. */
  maintenanceMode: boolean;
  maintenanceMessage: string;
  /** A notice bar shown across the site. Empty = no bar. */
  bannerText: string;
  bannerLevel: "info" | "warning";
};

export type SettingDef = {
  key: NumberKey;
  group: "Money rules" | "Rewards" | "Read & Earn" | "Secondary market";
  label: string;
  help: string;
  unit: "₦" | "points" | "count" | "%" | "days";
  min: number;
  max: number;
};

export const SETTING_DEFS: SettingDef[] = [
  { key: "withdrawalThreshold", group: "Money rules", label: "Second-approver threshold", help: "Withdrawals and deposit credits above this amount need two different admins to approve.", unit: "₦", min: 10_000, max: 1_000_000_000 },
  { key: "minWithdrawal", group: "Money rules", label: "Minimum withdrawal", help: "Members can't request less than this.", unit: "₦", min: 100, max: 1_000_000 },
  { key: "maxOpenDeposits", group: "Money rules", label: "Deposits waiting for review, per member", help: "Stops one member flooding the review queue with claims.", unit: "count", min: 1, max: 50 },
  { key: "cardMin", group: "Money rules", label: "Online payment minimum", help: "Smallest card / bank / USSD payment (Paystack).", unit: "₦", min: 100, max: 1_000_000 },
  { key: "cardMax", group: "Money rules", label: "Online payment maximum", help: "Largest single online payment.", unit: "₦", min: 1_000, max: 100_000_000 },
  { key: "fxUsd", group: "Money rules", label: "Exchange rate: ₦ per US dollar", help: "Used to show naira amounts in US dollars and to value dollar bank deposits.", unit: "₦", min: 100, max: 100_000 },
  { key: "fxGbp", group: "Money rules", label: "Exchange rate: ₦ per British pound", help: "Same, for British pounds.", unit: "₦", min: 100, max: 100_000 },
  { key: "fxEur", group: "Money rules", label: "Exchange rate: ₦ per euro", help: "Same, for euros.", unit: "₦", min: 100, max: 100_000 },
  { key: "referralReward", group: "Rewards", label: "Referral reward", help: "Shown to members as what they earn when a friend verifies and deposits.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "signupBonus", group: "Rewards", label: "Welcome bonus for new members", help: "Paid into the Reward wallet once, when someone signs up. Set to 0 to switch it off.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "readPoints", group: "Read & Earn", label: "Points per new article", help: "The default for new posts. You can still set a different number on each post.", unit: "points", min: 1, max: 100 },
  { key: "readPointValue", group: "Read & Earn", label: "Value of one point", help: "Points are paid into the Reward wallet at this rate. 8 points × ₦10 = ₦80.", unit: "₦", min: 1, max: 1_000 },
  { key: "readDailyLimit", group: "Read & Earn", label: "Articles a member can earn from per day", help: "Daily cap per member (Africa/Lagos day).", unit: "count", min: 1, max: 100 },
  { key: "marketFeePct", group: "Secondary market", label: "Fee on each sale", help: "Taken from the seller's proceeds when units are sold to another member. 0 = no fee.", unit: "%", min: 0, max: 20 },
  { key: "marketBandPct", group: "Secondary market", label: "How far from the current value a price may be", help: "A seller's price per unit must be within this many percent of the unit's current value, above or below. Stops absurd prices.", unit: "%", min: 5, max: 100 },
  { key: "marketMinHoldDays", group: "Secondary market", label: "Days to hold before selling", help: "A member can list units only after holding them this many days. 0 = straight away.", unit: "days", min: 0, max: 365 },
];
