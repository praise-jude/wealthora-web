import "server-only";
import type { BetLimits } from "@/lib/betting";
import { SETTING_DEFS, type Settings } from "@/lib/settings";
import { forget, listAll, ttl } from "./appwrite";

const env = (name: string, fallback: number) => {
  const v = process.env[name];
  return v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : fallback;
};

/** Starting values: environment variables if set, otherwise built-in defaults. Admin changes (Settings table) override them. */
export function defaultSettings(): Settings {
  return {
    withdrawalThreshold: env("NEXT_PUBLIC_WITHDRAWAL_APPROVAL_THRESHOLD", 2_000_000),
    minWithdrawal: env("MIN_WITHDRAWAL_NGN", 1_000),
    maxOpenDeposits: 5,
    cardMin: env("CARD_MIN_NGN", 1_000),
    cardMax: env("CARD_MAX_NGN", 5_000_000),
    fxUsd: env("FX_NGN_PER_USD", 1_500),
    fxGbp: env("FX_NGN_PER_GBP", 2_000),
    fxEur: env("FX_NGN_PER_EUR", 1_700),
    fxGhs: env("FX_NGN_PER_100_GHS", 12_000),
    fxKes: env("FX_NGN_PER_100_KES", 1_150),
    signupBonus: env("SIGNUP_BONUS_NGN", 1_000),
    referralReward: env("REFERRAL_REWARD_NGN", 2_000),
    readPoints: env("READ_DEFAULT_POINTS", 8),
    readPointValue: env("READ_POINT_VALUE_NGN", 10),
    readDailyLimit: env("READ_DAILY_LIMIT", 10),
    minStake: 100,
    maxStake: 5_000,
    maxPayout: 1_000_000,
    maxPickLiability: 0,
    cashOutMargin: 10,
    welcomeFreeBet: 0,
    freeBetMinOdds: 150,
    freeBetDays: 7,
    insuranceMinLegs: 5,
    insuranceCap: 5_000,
    instantPayoutMax: 50_000,
    agentRate: 20,
    agentMaxTransfer: 200_000,
    agentDailyTransfer: 2_000_000,
    jackpotSeed: 50_000,
    dailySpinBase: 50,
    tournamentFirst: 20_000,
    tournamentSecond: 10_000,
    tournamentThird: 5_000,
    sportsFirst: 20_000,
    sportsSecond: 10_000,
    sportsThird: 5_000,
    referralGamesPct: 50,
    withdrawTurnoverPct: 100,
    billsTurnoverPct: 100,
    billsDailyMax: 200_000,
    loginRewardBase: 20,
    accaBoostTop: 200,
    giftMax: 10_000,
    giftDaily: 50_000,
    referralAirtime: 0,
    referralAirtimeEvery: 3,
    airtimeDaily: 50_000,
    battlePrize: 0,
    ambassadorPrize1: 0,
    ambassadorPrize2: 0,
    ambassadorPrize3: 0,
    tipsterShareBps: 100,
    aiDailyQuestions: 15,
    transferMax: 50_000,
    transferDaily: 200_000,
    proWeekPrice: 500,
    liveMaxStake: 5_000,
    liveDelaySec: 10,
    proMonthPrice: 1_500,
    dataCost: 43_500,
    proTrialDays: 3,
    proQuarterPrice: 8_000,
    proInviteDays: 3,
    adHomeWeek: 15_000,
    adPageWeek: 7_500,
    apiSmsPrice: 6,
    billsLowBalance: 10_000,
    ownOddsMargin: 8,
    autoJackpotFee: 100,
    autoJackpotHousePct: 20,
    autoJackpotGuarantee: 0,
    tipMarketCutPct: 30,
    resellerDiscountPct: 2,
    // ID Verification (idservice.ts): off (0) until the owner sets prices, after Prembly's written OK to serve the public.
    idPriceNin: 0,
    idPriceBvn: 0,
    idPricePhone: 0,
    idPriceCac: 0,
    signupsOpen: true,
    realBetting: false,
    marketGH: false,
    marketKE: false,
    virtualReal: false,
    cashOut: true,
    transfersWhilePaused: false,
    billsKyc: false,
    apiSales: false,
    liveVideoMembersOnly: false,
    autoLive: false,
    calTips: false,
    accaBoost: true,
    accaInsurance: true,
    missions: true,
    instantPayouts: false,
    adminTwoStep: false,
    cryptoTwoApprovers: false,
    maintenanceMode: false,
    maintenanceMessage: "",
    bannerText: "",
    streamHosts: "",
    proTelegramLink: "",
    adminWhatsapp: "2348036305562",
    bannerLevel: "info",
    heroImage: "",
    bannerImages: [],
  };
}

async function load(): Promise<Settings> {
  const s = defaultSettings();
  const rows = await listAll<{ value: string }>("settings");
  const byKey = new Map(rows.map((r) => [r.$id, r.value]));
  for (const def of SETTING_DEFS) {
    const raw = byKey.get(def.key);
    const n = raw === undefined ? NaN : Number(raw);
    // Ignore anything out of range so a bad value can never break withdrawals or payments.
    if (Number.isFinite(n) && n >= def.min && n <= def.max) s[def.key] = n;
  }
  const signups = byKey.get("signupsOpen");
  if (signups !== undefined) s.signupsOpen = signups !== "false";
  const two = byKey.get("cryptoTwoApprovers");
  if (two !== undefined) s.cryptoTwoApprovers = two === "true";
  const flag = (k: string) => byKey.get(k) === "true";
  s.maintenanceMode = flag("maintenanceMode");
  s.realBetting = flag("realBetting");
  s.virtualReal = flag("virtualReal");
  s.adminTwoStep = flag("adminTwoStep");
  // On unless an admin switched them off.
  s.cashOut = byKey.get("cashOut") !== "false";
  s.accaBoost = byKey.get("accaBoost") !== "false";
  s.accaInsurance = byKey.get("accaInsurance") !== "false";
  s.missions = byKey.get("missions") !== "false";
  s.instantPayouts = flag("instantPayouts");
  s.transfersWhilePaused = flag("transfersWhilePaused");
  s.billsKyc = flag("billsKyc");
  s.apiSales = flag("apiSales");
  s.liveVideoMembersOnly = flag("liveVideoMembersOnly");
  s.autoLive = flag("autoLive");
  s.calTips = flag("calTips");
  s.marketGH = flag("marketGH");
  s.marketKE = flag("marketKE");
  s.maintenanceMessage = byKey.get("maintenanceMessage") ?? "";
  s.bannerText = byKey.get("bannerText") ?? "";
  s.streamHosts = byKey.get("streamHosts") ?? "";
  s.proTelegramLink = byKey.get("proTelegramLink") ?? "";
  s.adminWhatsapp = byKey.get("adminWhatsapp") ?? s.adminWhatsapp;
  s.bannerLevel = byKey.get("bannerLevel") === "warning" ? "warning" : "info";
  const photo = (v: string | undefined) => (v && /^\/media\/[a-f0-9]{20}$/.test(v) ? v : "");
  s.heroImage = photo(byKey.get("landingHero"));
  s.bannerImages = (byKey.get("landingBanners") ?? "").split(",").map((v) => photo(v.trim())).filter(Boolean).slice(0, 3);
  return s;
}

/** The effective rules right now (cached for a few seconds, cleared whenever an admin saves). */
export const getSettings = (): Promise<Settings> => ttl("settings", 5_000, load);
export const clearSettingsCache = () => forget("settings");

/** Stake and payout limits in kobo, in the shape the betting engine takes. */
export function betLimits(s: Settings): BetLimits {
  return { minStake: s.minStake * 100, maxStake: Math.max(s.minStake, s.maxStake) * 100, maxPayout: s.maxPayout * 100, liveMaxStake: s.liveMaxStake > 0 ? s.liveMaxStake * 100 : undefined, liveDelayMs: s.liveDelaySec * 1000 };
}

/** What the win-target withdrawal needs from the settings. */
export const savingsRules = async () => {
  const cfg = await getSettings();
  return { minWithdrawal: cfg.minWithdrawal, threshold: cfg.withdrawalThreshold, turnoverPct: cfg.withdrawTurnoverPct };
};
