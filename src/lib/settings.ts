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
  | "fxGhs"
  | "fxKes"
  | "referralReward"
  | "signupBonus"
  | "readPoints"
  | "readPointValue"
  | "readDailyLimit"
  | "minStake"
  | "maxStake"
  | "maxPayout"
  | "maxPickLiability"
  | "cashOutMargin"
  | "welcomeFreeBet"
  | "freeBetMinOdds"
  | "freeBetDays"
  | "insuranceMinLegs"
  | "insuranceCap"
  | "instantPayoutMax"
  | "agentRate"
  | "agentMaxTransfer"
  | "agentDailyTransfer"
  | "jackpotSeed"
  | "dailySpinBase"
  | "tournamentFirst"
  | "tournamentSecond"
  | "tournamentThird"
  | "sportsFirst"
  | "sportsSecond"
  | "sportsThird"
  | "referralGamesPct"
  | "withdrawTurnoverPct"
  | "billsTurnoverPct"
  | "billsDailyMax"
  | "loginRewardBase"
  | "accaBoostTop"
  | "giftMax"
  | "giftDaily"
  | "referralAirtime"
  | "referralAirtimeEvery"
  | "airtimeDaily"
  | "battlePrize"
  | "ambassadorPrize1"
  | "ambassadorPrize2"
  | "ambassadorPrize3"
  | "tipsterShareBps"
  | "aiDailyQuestions"
  | "transferMax"
  | "proWeekPrice"
  | "liveMaxStake"
  | "liveDelaySec"
  | "proMonthPrice"
  | "dataCost"
  | "proTrialDays"
  | "proQuarterPrice"
  | "proInviteDays"
  | "adHomeWeek"
  | "adPageWeek"
  | "apiSmsPrice"
  | "billsLowBalance"
  | "ownOddsMargin"
  | "autoJackpotFee"
  | "autoJackpotHousePct"
  | "autoJackpotGuarantee"
  | "tipMarketCutPct"
  | "resellerDiscountPct"
  | "idPriceNin"
  | "idPriceBvn"
  | "idPricePhone"
  | "idPriceCac"
  | "transferDaily";

export type Settings = Record<NumberKey, number> & {
  signupsOpen: boolean;
  /** Members bet with their real Funding wallet. Off = demo (play) money only. */
  realBetting: boolean;
  /** Virtual Football uses real money (only while realBetting is on too). Off: virtual games are play money. */
  virtualReal: boolean;
  /** Members can settle an open bet early for the amount offered. */
  cashOut: boolean;
  /** Send money between members also while real-money betting is off (it is always on while betting is on). */
  transfersWhilePaused: boolean;
  /** Airtime & Bills only for members with verified ID (KYC). */
  billsKyc: boolean;
  /** Paid developer API plans can be bought (off until the data licences allow reselling predictions). */
  apiSales: boolean;
  /** Live match video only for members who have deposited (off: anyone can watch on the public match pages). */
  liveVideoMembersOnly: boolean;
  /** Live betting switches itself on for every match that kicks off in a league with live scores, with automatic live odds. */
  autoLive: boolean;
  /** AI Tips and Pro use the calibrated (live-test) chances for match-result and double-chance picks. Off until the test proves it. */
  calTips: boolean;
  /** Ghana is open: members there pay in and withdraw in cedis (mobile money). Only with the Gaming Commission of Ghana licence. */
  marketGH: boolean;
  /** Kenya is open: members there pay in and withdraw in shillings (M-Pesa). Only with the BCLB licence. */
  marketKE: boolean;
  /** Approved bank withdrawals up to instantPayoutMax are sent through Korapay (or Paystack) automatically. */
  instantPayouts: boolean;
  /** Daily missions and streaks are offered (rewards are small free bets, or play money in demo). */
  missions: boolean;
  /** Accumulators of enough picks get their stake back (up to a cap) if exactly one pick loses. */
  accaInsurance: boolean;
  /** Accumulators of 5 or more picks pay extra winnings. */
  accaBoost: boolean;
  /** Admins must set up two-step login before they can open the Admin Centre. */
  adminTwoStep: boolean;
  cryptoTwoApprovers: boolean;
  /** Members see a "back soon" page; admins keep working. Payments still get recorded. */
  maintenanceMode: boolean;
  maintenanceMessage: string;
  /** A notice bar shown across the site. Empty = no bar. */
  bannerText: string;
  /** Invite link to the private AI Tips Pro Telegram channel, shown only to Pro members. */
  proTelegramLink: string;
  /** WhatsApp numbers that get the admin alerts (comma-separated), through the WhatsApp Cloud API. */
  adminWhatsapp: string;
  /** Licensed live video providers (player host names, comma-separated) whose links the stream box accepts. */
  streamHosts: string;
  bannerLevel: "info" | "warning";
  /** Landing page pictures chosen in Admin → Content (addresses like /media/<id>). Empty = the built-in artwork. */
  heroImage: string;
  bannerImages: string[];
};

export type SettingDef = {
  key: NumberKey;
  group: "Money rules" | "Betting limits" | "Promotions" | "Games" | "Agents" | "Rewards" | "Read & Earn" | "Business";
  label: string;
  help: string;
  unit: "₦" | "points" | "count" | "%" | "days" | "odds ×100";
  min: number;
  max: number;
};

export const SETTING_DEFS: SettingDef[] = [
  { key: "withdrawalThreshold", group: "Money rules", label: "Second-approver threshold", help: "Withdrawals and deposit credits above this amount need two different admins to approve.", unit: "₦", min: 10_000, max: 1_000_000_000 },
  { key: "transferMax", group: "Money rules", label: "Send money: most per transfer", help: "Members can send money from their wallet to another member's Wallet ID. This is the most one transfer can be. 0 switches member transfers off (admins can always send). Senders need verified KYC, and money received must be played through once before it can be withdrawn.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "transferDaily", group: "Money rules", label: "Send money: most a member can send in 24 hours", help: "Caps how much one member can send to others in a day.", unit: "₦", min: 0, max: 1_000_000_000 },
  { key: "withdrawTurnoverPct", group: "Money rules", label: "Deposits to stake before withdrawing", help: "Anti-money-laundering rule: members must stake this share of what they deposited (last 60 days) in bets or games before they can withdraw. 100% = each deposit played once. Winnings never need staking again. 0 switches it off.", unit: "%", min: 0, max: 300 },
  { key: "billsTurnoverPct", group: "Money rules", label: "Deposits to stake before paying bills", help: "Like the withdrawal rule, but for Airtime & Bills only: members must stake this share of what they deposited (last 60 days) before deposits can pay bills. 0 lets members pay bills with deposits straight away (withdrawals keep their own rule). Winnings can always pay bills.", unit: "%", min: 0, max: 300 },
  { key: "billsDailyMax", group: "Money rules", label: "Airtime & Bills: most a member can pay in 24 hours", help: "Caps how much one member can spend on airtime, data, TV and electricity in a day (each payment is at most ₦50,000). Keep it low if deposits can pay bills straight away.", unit: "₦", min: 1_000, max: 100_000_000 },
  { key: "minWithdrawal", group: "Money rules", label: "Minimum withdrawal", help: "Members can't request less than this.", unit: "₦", min: 100, max: 1_000_000 },
  { key: "maxOpenDeposits", group: "Money rules", label: "Deposits waiting for review, per member", help: "Stops one member flooding the review queue with claims.", unit: "count", min: 1, max: 50 },
  { key: "instantPayoutMax", group: "Money rules", label: "Instant payouts up to", help: "With instant payouts on, approved bank withdrawals up to this amount are sent through Korapay (or Paystack) automatically. Larger ones wait for an admin to press Pay now.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "cardMin", group: "Money rules", label: "Online payment minimum", help: "Smallest card / bank / USSD payment (Korapay).", unit: "₦", min: 100, max: 1_000_000 },
  { key: "cardMax", group: "Money rules", label: "Online payment maximum", help: "Largest single online payment.", unit: "₦", min: 1_000, max: 100_000_000 },
  { key: "fxUsd", group: "Money rules", label: "Exchange rate: ₦ per US dollar", help: "Used to show naira amounts in US dollars and to value dollar bank deposits.", unit: "₦", min: 100, max: 100_000 },
  { key: "fxGbp", group: "Money rules", label: "Exchange rate: ₦ per British pound", help: "Same, for British pounds.", unit: "₦", min: 100, max: 100_000 },
  { key: "fxEur", group: "Money rules", label: "Exchange rate: ₦ per euro", help: "Same, for euros.", unit: "₦", min: 100, max: 100_000 },
  { key: "fxGhs", group: "Money rules", label: "Exchange rate: ₦ per 100 Ghana cedis", help: "Values cedi deposits and withdrawals (Ghana). Fixed for each payment when the member pays. Set it a little under the market rate to cover conversion costs.", unit: "₦", min: 100, max: 10_000_000 },
  { key: "fxKes", group: "Money rules", label: "Exchange rate: ₦ per 100 Kenyan shillings", help: "Same, for shilling deposits and withdrawals (Kenya, M-Pesa).", unit: "₦", min: 10, max: 1_000_000 },
  { key: "minStake", group: "Betting limits", label: "Minimum stake", help: "The smallest bet a member can place.", unit: "₦", min: 10, max: 100_000 },
  { key: "maxStake", group: "Betting limits", label: "Maximum stake", help: "The largest stake on one bet.", unit: "₦", min: 100, max: 100_000_000 },
  { key: "maxPayout", group: "Betting limits", label: "Maximum payout per bet", help: "A bet that could pay more than this is refused, so one bet can never cost you more.", unit: "₦", min: 1_000, max: 1_000_000_000 },
  { key: "maxPickLiability", group: "Betting limits", label: "Most you accept to owe on one pick", help: "Real money only. When the open bets on one outcome could already pay this much, new bets on it are refused. 0 = no cap.", unit: "₦", min: 0, max: 10_000_000_000 },
  { key: "autoJackpotFee", group: "Promotions", label: "Weekly Jackpot (automatic): entry fee", help: "The site starts a Predict & Win jackpot round by itself whenever none is running: the 12 soonest football matches 12 hours to 7 days away. Members pay this to enter; top scorers share the pool. Rounds are paid automatically when every result is in, and refunded if nobody scores. 0 = no automatic rounds.", unit: "₦", min: 0, max: 100_000 },
  { key: "autoJackpotHousePct", group: "Promotions", label: "Weekly Jackpot (automatic): our share of entry fees", help: "Kept by the site from each automatic round's entry fees; the rest is the prize pool.", unit: "%", min: 0, max: 50 },
  { key: "autoJackpotGuarantee", group: "Promotions", label: "Weekly Jackpot (automatic): guaranteed pool", help: "The smallest pool an automatic round pays, topped up by the site when fewer people enter. Draws players in, but you pay the difference. 0 = no guarantee.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "ownOddsMargin", group: "Betting limits", label: "Our own odds: margin", help: "Football (Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Championship, Eredivisie, Primeira Liga) is priced by our own model, and basketball, ice hockey, NFL and tennis winners by our own ratings once both sides have 10+ results on the site, with this margin on top of the chances. No paid odds feed is used for those. It adjusts itself once a day between 6% and 14%: up 1 when members got back more than they staked on these matches in the last 30 days, down 1 when they got back under 88% (needs 100+ settled picks). Higher = safer for the house, lower = better prices for members. 0 = bookmaker odds from The Odds API instead (and no automatic changes).", unit: "%", min: 0, max: 25 },
  { key: "liveMaxStake", group: "Betting limits", label: "Live betting: maximum stake", help: "The largest stake on a bet with a match that has already started. Keep it lower than the normal maximum: live scores reach the site about a minute after TV. 0 = the normal maximum stake.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "liveDelaySec", group: "Betting limits", label: "Live betting: wait before accepting", help: "A live bet waits this many seconds and is refused if a price moved meanwhile (a goal moves the prices). Longer is safer.", unit: "count", min: 3, max: 60 },
  { key: "cashOutMargin", group: "Betting limits", label: "Cash-out margin", help: "How much is kept back from the fair value when a member cashes out. 10 means they are offered 90% of what the bet is worth.", unit: "%", min: 0, max: 50 },
  { key: "welcomeFreeBet", group: "Promotions", label: "Welcome free bet", help: "Given once, after a member's first deposit of at least the online payment minimum. If the free bet wins they keep the winnings, not the stake. 0 = off.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "freeBetMinOdds", group: "Promotions", label: "Free bet minimum odds", help: "Total odds a bet needs before a free bet can be used on it. Enter the odds times 100: 150 means 1.50.", unit: "odds ×100", min: 101, max: 10_000 },
  { key: "freeBetDays", group: "Promotions", label: "Free bet lasts", help: "Days before an unused free bet expires.", unit: "days", min: 1, max: 365 },
  { key: "insuranceMinLegs", group: "Promotions", label: "Acca insurance: fewest picks", help: "Accumulators with at least this many picks, each at odds of 1.20 or more, are insured.", unit: "count", min: 3, max: 20 },
  { key: "jackpotSeed", group: "Games", label: "Games jackpot: starting amount", help: "The jackpot starts at this amount, grows by 1% of every games stake, and goes back to it after a win (about 1 play in 50,000 wins it). 0 switches the jackpot off.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "loginRewardBase", group: "Games", label: "Daily login reward: base amount", help: "Members who have deposited claim a free bet each day: day 1–7 of a streak pay 1, 1, 2, 2, 3, 4 and 10 times this amount (missing a day starts again at day 1). 0 switches it off.", unit: "₦", min: 0, max: 100_000 },
  { key: "dailySpinBase", group: "Games", label: "Daily free spin: base amount", help: "Once a day each member who has deposited can spin the wheel free. The segment's multiplier × this amount is given as a free bet (most spins win nothing). 0 switches it off.", unit: "₦", min: 0, max: 100_000 },
  { key: "tournamentFirst", group: "Games", label: "Weekly games tournament: 1st prize", help: "The member with the biggest win multiplier in the games this week (Monday to Sunday, stake ₦200 or more) wins this, paid into their wallet automatically. 0 switches the tournament off.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "tournamentSecond", group: "Games", label: "Weekly games tournament: 2nd prize", help: "Paid to the second-biggest multiplier.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "tournamentThird", group: "Games", label: "Weekly games tournament: 3rd prize", help: "Paid to the third-biggest multiplier.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "sportsFirst", group: "Promotions", label: "Weekly sports prize race: 1st prize", help: "The member whose winning real-money sports bet had the highest odds this week (stake ₦200 or more) wins this, paid into their wallet automatically on Monday. 0 switches the race off.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "sportsSecond", group: "Promotions", label: "Weekly sports prize race: 2nd prize", help: "Paid to the second-highest winning odds.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "sportsThird", group: "Promotions", label: "Weekly sports prize race: 3rd prize", help: "Paid to the third-highest winning odds.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "referralGamesPct", group: "Promotions", label: "Referral share of friends' games (100 = 1%)", help: "Each Monday, members earn this share of what the friends they referred staked in the games the week before, paid into their wallet. 50 = 0.5%. 0 switches it off.", unit: "count", min: 0, max: 500 },
  { key: "accaBoostTop", group: "Promotions", label: "Acca boost: boost for 20 picks", help: "Extra winnings on accumulators grow with the number of picks (each at odds of 1.20 or more), from 5 picks up to 20. This is the boost at 20 picks; every step scales with it. 200% gives 5% at 5 picks, 25% at 10, 75% at 15 and 200% at 20. Paid on the winnings, never the stake.", unit: "%", min: 0, max: 1000 },
  { key: "tipsterShareBps", group: "Promotions", label: "Tipster share of copied wins (100 = 1%)", help: "When a member copies a public tipster's bet (from the tipster's page or their booking code) and wins, the tipster earns this share of the profit, paid by the site into their wallet. 100 = 1%. 0 switches it off.", unit: "count", min: 0, max: 1000 },
  { key: "aiDailyQuestions", group: "Promotions", label: "Ask Wealthora: questions per member per day", help: "How many questions each member can ask the AI betting assistant in 24 hours Needs an AI key in the server settings: GEMINI_API_KEY or GROQ_API_KEY (free tiers) or ANTHROPIC_API_KEY (Claude, paid). 0 switches the assistant off.", unit: "count", min: 0, max: 200 },
  { key: "giftMax", group: "Promotions", label: "Gift a free bet: most per gift", help: "Members can send a friend a free bet paid from their own wallet. This is the most one gift can be. 0 switches gifting off.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "giftDaily", group: "Promotions", label: "Gift a free bet: most a member can send in 24 hours", help: "Caps how much one member can gift in a day.", unit: "₦", min: 0, max: 10_000_000 },
  { key: "referralAirtime", group: "Promotions", label: "Airtime for referrals: amount", help: "Members earn this much airtime for every group of verified friends they invite (see the next setting). Paid from your VTpass wallet, claimed under Rewards. 0 switches it off.", unit: "₦", min: 0, max: 50_000 },
  { key: "referralAirtimeEvery", group: "Promotions", label: "Airtime for referrals: friends needed", help: "How many invited friends must pass ID verification for each airtime reward.", unit: "count", min: 1, max: 100 },
  { key: "ambassadorPrize1", group: "Promotions", label: "Ambassador of the month: 1st prize (airtime)", help: "Airtime for the month's top ambassador (10+ points: 10 per invited friend verified that month, 5 per verified friend active on 3+ days). Given automatically after the month ends. 0 = no prize.", unit: "₦", min: 0, max: 200_000 },
  { key: "ambassadorPrize2", group: "Promotions", label: "Ambassador of the month: 2nd prize (airtime)", help: "0 = no prize.", unit: "₦", min: 0, max: 200_000 },
  { key: "ambassadorPrize3", group: "Promotions", label: "Ambassador of the month: 3rd prize (airtime)", help: "0 = no prize.", unit: "₦", min: 0, max: 200_000 },
  { key: "battlePrize", group: "Promotions", label: "Tipster Battle: weekly airtime prize", help: "The free weekly tipping contest's top tipster (5+ graded picks, 3+ players) gets this much airtime, given automatically on Monday. 0 = no prize.", unit: "₦", min: 0, max: 100_000 },
  { key: "airtimeDaily", group: "Promotions", label: "Airtime rewards: most sent in 24 hours (whole site)", help: "A safety cap on all airtime rewards going out in a day. Members over the cap can claim the next day. 0 = no cap.", unit: "₦", min: 0, max: 10_000_000 },
  { key: "insuranceCap", group: "Promotions", label: "Acca insurance: most paid back", help: "If exactly one pick loses, the stake comes back as a free bet, up to this amount.", unit: "₦", min: 0, max: 10_000_000 },
  { key: "proWeekPrice", group: "Business", label: "AI Tips Pro: price for 7 days", help: "Members pay this from their wallet for 7 days of Pro: 10 extra tips a day, the Pro accumulator and the private Pro Telegram channel. 0 = the weekly plan isn't sold.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "proMonthPrice", group: "Business", label: "AI Tips Pro: price for 30 days", help: "The same for 30 days. 0 = the monthly plan isn't sold. With both at 0, Pro can't be bought.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "proQuarterPrice", group: "Business", label: "AI Tips Pro: price for 90 days", help: "The 3-month plan, best value for loyal members (e.g. less than 3 months at the monthly price). 0 = the 3-month plan isn't sold.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "proInviteDays", group: "Business", label: "AI Tips Pro: free days for an invite", help: "When a friend who joined with a member's invite link buys Pro for the first time, the member gets this many free Pro days. 0 = off.", unit: "days", min: 0, max: 30 },
  { key: "proTrialDays", group: "Business", label: "AI Tips Pro: free trial for new members (days)", help: "Members who have never had Pro can try it free once, for this many days (confirmed email needed). Nothing is charged when it ends unless they switch auto-renew on. 0 = no trial.", unit: "days", min: 0, max: 14 },
  { key: "dataCost", group: "Business", label: "Paid data feeds: cost per month", help: "What the paid data subscriptions cost you each month in naira (e.g. football-data.org Deep Data, about ₦43,500). Admin → Overview compares it with this month's AI Tips Pro income. 0 = no paid feeds.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "adHomeWeek", group: "Business", label: "Adverts: home page, price per week", help: "What a business pays (from its wallet) for one week of its banner on the home page. You approve every advert before it shows; rejected ones are refunded. 0 = this spot isn't sold.", unit: "₦", min: 0, max: 10_000_000 },
  { key: "adPageWeek", group: "Business", label: "Adverts: match pages or AI Tips page, price per week", help: "One week of a banner on the match pages, or on the AI Tips page. 0 = these spots aren't sold.", unit: "₦", min: 0, max: 10_000_000 },
  { key: "billsLowBalance", group: "Business", label: "Bills provider wallet: warn below", help: "Auto-repair warns (\"needs you\") when your Paybeta / VTpass wallet falls below this. Members' airtime and bills are paid from that wallet, so keep it above what they buy in a day. 0 = never warn.", unit: "₦", min: 0, max: 100_000_000 },
  { key: "tipMarketCutPct", group: "Business", label: "Tip marketplace: our share", help: "The share of each tipster slip sale the site keeps; the rest goes to the tipster's wallet at once.", unit: "%", min: 0, max: 90 },
  { key: "resellerDiscountPct", group: "Business", label: "Reseller discount on airtime and data", help: "Approved resellers (Dashboard → Reseller) pay this much less than face value for airtime and data. Keep it below your provider commission (Paybeta pays about 2–4%), or you lose money on every sale. 0 switches the discount off.", unit: "%", min: 0, max: 10 },
  { key: "idPriceNin", group: "Business", label: "ID Verification: price of a NIN check", help: "What a customer pays from their wallet to verify a NIN and get a printable report (Bills → ID Verification, checked through Prembly). Keep it above Prembly's price. 0 = not sold. Switch on only after Prembly has confirmed in writing that you may offer checks to the public.", unit: "₦", min: 0, max: 100_000 },
  { key: "idPriceBvn", group: "Business", label: "ID Verification: price of a BVN check", help: "The same for a BVN. 0 = not sold.", unit: "₦", min: 0, max: 100_000 },
  { key: "idPricePhone", group: "Business", label: "ID Verification: price of a phone number check", help: "Who a phone number is registered to. 0 = not sold.", unit: "₦", min: 0, max: 100_000 },
  { key: "idPriceCac", group: "Business", label: "ID Verification: price of a CAC business check", help: "A registered business (RC, BN or IT number): name, status, address. 0 = not sold.", unit: "₦", min: 0, max: 100_000 },
  { key: "apiSmsPrice", group: "Business", label: "Messaging API: price per SMS page", help: "What an approved business pays from its wallet for each 160-character SMS page sent through the Messaging API. Keep it above your Termii cost per SMS.", unit: "₦", min: 1, max: 100 },
  { key: "agentMaxTransfer", group: "Agents", label: "Most an agent can send or pay out at once", help: "The limit on one transfer from an agent to a customer, and on one cash collection by a customer.", unit: "₦", min: 100, max: 100_000_000 },
  { key: "agentDailyTransfer", group: "Agents", label: "Most an agent can send to customers in 24 hours", help: "Caps how much one agent can move to customers' wallets in a day.", unit: "₦", min: 100, max: 1_000_000_000 },
  { key: "agentRate", group: "Agents", label: "Agent commission for new agents", help: "Share of net revenue (stakes less payouts) from the members an agent referred. You can set a different rate for each agent.", unit: "%", min: 0, max: 50 },
  { key: "referralReward", group: "Rewards", label: "Referral reward", help: "Shown to members as what they earn when a friend verifies and deposits.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "signupBonus", group: "Rewards", label: "Welcome bonus for new members", help: "Paid into the Reward wallet once, when someone signs up. Set to 0 to switch it off.", unit: "₦", min: 0, max: 1_000_000 },
  { key: "readPoints", group: "Read & Earn", label: "Points per new article", help: "The default for new posts. You can still set a different number on each post.", unit: "points", min: 1, max: 100 },
  { key: "readPointValue", group: "Read & Earn", label: "Value of one point", help: "Points are paid into the Reward wallet at this rate. 8 points × ₦10 = ₦80.", unit: "₦", min: 1, max: 1_000 },
  { key: "readDailyLimit", group: "Read & Earn", label: "Articles a member can earn from per day", help: "Daily cap per member (Africa/Lagos day).", unit: "count", min: 1, max: 100 },
];
