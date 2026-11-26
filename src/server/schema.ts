/**
 * Appwrite table definitions. Money is stored as integer minor units (kobo / cents).
 * Timestamps are datetime columns. Foreign keys are string row ids ($id).
 * `npm run db:setup` creates anything missing (safe to re-run).
 */
export type Col = { key: string; type: "string" | "mediumtext" | "integer" | "boolean" | "datetime" | "bytea"; size?: number; required?: boolean };
export type Idx = { key: string; type: "key" | "unique" | "fulltext"; columns: string[] };
export type TableDef = { columns: Col[]; indexes: Idx[] };

const s = (key: string, size: number, required = false): Col => ({ key, type: "string", size, required });
const t = (key: string, required = false): Col => ({ key, type: "mediumtext", required });
const i = (key: string, required = false): Col => ({ key, type: "integer", required });
const b = (key: string): Col => ({ key, type: "boolean" });
const d = (key: string, required = false): Col => ({ key, type: "datetime", required });
const by = (key: string, required = false): Col => ({ key, type: "bytea", required });
const k = (column: string): Idx => ({ key: `k_${column}`, type: "key", columns: [column] });
const u = (column: string): Idx => ({ key: `u_${column}`, type: "unique", columns: [column] });

export const tables: Record<string, TableDef> = {
  users: {
    columns: [s("email", 254, true), s("name", 200, true), s("password_hash", 300, true), s("role", 30, true), s("referral_code", 40, true), s("referred_by", 40), s("currency", 3), s("phone", 20), s("country", 2), b("disabled"), d("created_at", true),
      // Two-step login (authenticator app). totp_secret is stored encrypted when SECRETS_KEY is set; totp_codes = hashed one-time recovery codes.
      s("totp_secret", 200), b("totp_on"), i("totp_last"), s("totp_codes", 700),
      // chat_muted: an admin stopped this member posting in match chat.
      b("chat_muted"),
      // Agents earn a share (basis points) of the net revenue from the members they referred.
      // agent_sales_bps: commission on the stakes of bets the agent places at their own counter. registered_by: the agent who opened this account for a customer.
      b("agent"), i("agent_bps"), i("agent_sales_bps"), s("registered_by", 40),
      // Which alerts the member asked for besides the in-app ones.
      b("notify_email"), b("notify_sms"), b("notify_whatsapp"),
      // false: signed up and hasn't opened the email confirmation link yet (see emailverify.ts). null = account from before confirmation existed.
      b("email_verified"),
      // Daily AI Tips each morning (by push to their devices and by email).
      b("notify_tips"),
      // Joined the Ambassador programme (shown on the monthly ambassador table; see ambassador.ts).
      b("ambassador"),
      // Public tipster: others can see this member's bets (never stakes), follow and copy them.
      b("tipster"),
      // USSD betting PIN (hashed like a password).
      s("ussd_pin", 300),
      // wallet_code: the member's Wallet ID (e.g. WB-7K3M-9QX2) others send money to; made the first time it is shown.
      s("wallet_code", 14)],
    indexes: [u("email"), u("referral_code"), k("referred_by"), k("role"), k("phone"), k("created_at"), u("wallet_code")],
  },
  // Row id = SHA-256 of the cookie token, so the raw token is never stored.
  sessions: { columns: [s("user_id", 40, true), d("expires_at", true), s("ip", 64), s("user_agent", 300)], indexes: [k("user_id"), k("expires_at")] },
  login_attempts: { columns: [s("email", 254, true), s("ip", 64), b("success"), d("created_at", true)], indexes: [k("email"), k("ip"), k("created_at")] },
  kyc_submissions: {
    columns: [s("user_id", 40, true), s("status", 20, true), i("level"), s("id_type", 40), s("id_last4", 8), s("id_hash", 64), s("dob", 10), s("reason", 500), s("reviewed_by", 40), d("reviewed_at"), d("created_at", true),
      // Result of the automatic NIN/BVN check (Dojah), shown to the KYC admin. Never the ID number itself.
      s("auto_check", 200)],
    indexes: [k("user_id"), k("status"), k("created_at"), k("id_hash")],
  },
  // Every money movement. Wallets are separate (funding / reward). Balances are always derived from here.
  ledger_entries: {
    columns: [s("user_id", 40, true), s("wallet", 10, true), i("amount", true), s("kind", 30, true), s("status", 20, true), s("ref", 40, true), s("description", 300, true), s("provider", 30), d("created_at", true)],
    indexes: [k("user_id"), k("kind"), k("status"), k("created_at"), u("ref")],
  },
  properties: {
    columns: [s("slug", 80, true), s("name", 200, true), s("location", 100, true), s("type", 50, true), s("status", 20, true), i("total_units", true), i("units_sold"), i("unit_price", true), i("minimum", true), s("currency", 3), i("period_months", true), i("target_annual_bps", true), s("image_url", 500), b("featured"), d("created_at", true)],
    indexes: [u("slug"), k("featured"), k("status")],
  },
  investments: {
    columns: [s("user_id", 40, true), s("property_id", 40, true), i("units", true), i("amount", true), i("current_value", true), s("status", 20, true), s("valuation_id", 40), d("created_at", true)],
    indexes: [k("user_id"), k("status"), k("property_id")],
  },
  // Revaluations an admin applied to every holding of a property (basis points: 250 = +2.50%).
  valuations: {
    columns: [s("property_id", 40, true), i("bps", true), s("reason", 300, true), s("applied_by", 40, true), s("status", 10, true), i("holdings", true), i("total_before", true), i("total_after"), d("created_at", true)],
    indexes: [k("property_id"), k("status")],
  },
  // Actual (valuation-backed) portfolio value per user per day.
  portfolio_snapshots: { columns: [s("user_id", 40, true), s("date", 10, true), i("value", true)], indexes: [k("user_id")] },
  withdrawals: {
    columns: [s("ref", 40, true), s("user_id", 40, true), i("amount", true), s("method", 120, true), s("risk", 10, true), s("status", 30, true), s("first_approver_id", 40), d("first_approved_at"), s("decided_by", 40), d("decided_at"), s("reason", 500), s("destination", 300), s("payout_ref", 100), d("paid_at"), s("paid_by", 40), d("created_at", true)],
    indexes: [u("ref"), k("status"), k("user_id"), k("created_at")],
  },
  fraud_flags: {
    columns: [s("user_id", 40), s("kind", 30, true), s("detail", 300, true), s("status", 10, true), s("note", 500), s("reviewed_by", 40), d("reviewed_at"), d("created_at", true)],
    indexes: [k("status"), k("user_id")],
  },
  support_tickets: {
    columns: [s("user_id", 40, true), s("subject", 200, true), s("status", 10, true), s("category", 30), s("last_from", 10), d("updated_at"), d("created_at", true)],
    indexes: [k("status"), k("user_id"), k("updated_at")],
  },
  // Conversation on a support ticket. author_role is "member" or "admin".
  ticket_messages: { columns: [s("ticket_id", 40, true), s("author_id", 40, true), s("author_role", 10, true), t("body", true), d("created_at", true)], indexes: [k("ticket_id"), k("created_at")] },
  notifications: { columns: [s("user_id", 40, true), s("title", 200, true), s("body", 1000, true), d("read_at"), d("created_at", true)], indexes: [k("user_id"), k("created_at")] },
  // Crypto deposit claims: the customer sends coins to the company wallet, then submits the tx hash for admin verification.
  crypto_deposits: {
    columns: [s("user_id", 40, true), s("asset", 20, true), s("amount_text", 40, true), s("from_address", 100, true), s("wallet_id", 40), s("to_address", 100), s("tx_hash", 128, true), s("status", 30, true), i("credit_amount"), s("first_approver_id", 40), d("first_approved_at"), s("decided_by", 40), d("decided_at"), s("reason", 500), s("ledger_ref", 40), d("created_at", true)],
    indexes: [u("tx_hash"), k("status"), k("user_id"), k("created_at")],
  },
  // One-time password reset links. Row id = 128 bits of SHA-256(token); the token itself is never stored.
  password_resets: { columns: [s("user_id", 40, true), d("expires_at", true), b("used"), s("ip", 64), d("created_at", true)], indexes: [k("user_id"), k("expires_at")] },
  // Reset-link requests (including for unknown emails) so the endpoint can be rate-limited without leaking which emails exist.
  reset_requests: { columns: [s("email", 254, true), s("ip", 64), d("created_at", true)], indexes: [k("email"), k("ip"), k("created_at")] },
  // Company bank accounts members can pay into (any currency). Added by admins; pooled and paired to members.
  bank_accounts: {
    columns: [s("currency", 3, true), s("bank_name", 100, true), s("account_number", 40, true), s("account_name", 150, true), s("note", 300), s("status", 10, true), s("created_by", 40), d("created_at", true)],
    indexes: [{ key: "u_currency_account", type: "unique", columns: ["currency", "account_number"] }, k("currency"), k("status")],
  },
  // Which company account each member pays into, per currency. Row id = bp + userId + currency (one pairing each).
  bank_pairings: { columns: [s("user_id", 40, true), s("currency", 3, true), s("account_id", 40, true), i("expected_amount"), s("status", 10), d("accepted_at"), d("created_at", true)], indexes: [k("user_id"), k("account_id"), k("currency")] },
  // Bank transfer claims awaiting admin verification against the bank statement.
  bank_deposits: {
    columns: [s("user_id", 40, true), s("currency", 3, true), i("amount", true), s("account_id", 40, true), s("bank_name", 100), s("account_number", 40), s("sender_name", 150, true), s("reference", 100, true), s("ref_key", 120, true), s("status", 30, true), i("credit_amount"), s("first_approver_id", 40), d("first_approved_at"), s("decided_by", 40), d("decided_at"), s("reason", 500), s("ledger_ref", 40), d("created_at", true)],
    indexes: [u("ref_key"), k("status"), k("user_id"), k("created_at")],
  },
  // Online (card / bank / USSD) payments through Paystack. Credited only after the provider confirms, once.
  card_payments: {
    columns: [s("user_id", 40, true), s("reference", 60, true), i("amount", true), s("status", 20, true), s("channel", 30), s("provider", 20), s("currency", 3), i("local_amount"), i("fx"), d("credited_at"), d("created_at", true)],
    indexes: [u("reference"), k("user_id"), k("status"), k("created_at")],
  },
  // Company crypto wallets members can pay into (per coin). Added by admins; pooled and paired to members like bank accounts.
  crypto_wallets: {
    columns: [s("asset", 20, true), s("address", 100, true), s("label", 100), s("status", 10, true), s("created_by", 40), d("created_at", true)],
    indexes: [{ key: "u_asset_address", type: "unique", columns: ["asset", "address"] }, k("asset"), k("status")],
  },
  // Which wallet each member pays into, per coin. Row id = cp + userId + asset (one pairing each).
  crypto_pairings: { columns: [s("user_id", 40, true), s("asset", 20, true), s("wallet_id", 40, true), d("created_at", true)], indexes: [k("user_id"), k("wallet_id"), k("asset")] },
  // Read & Earn: articles posted by admins (members only read them). Reward is in points (see lib/rewards.ts).
  // First-half tips (halftips.ts): free information picks on first-half markets, graded from the half-time score. id = ht + fixture id.
  half_tips: { columns: [s("day", 10, true), s("fixture_id", 40, true), s("match", 200, true), s("league", 100, true), d("starts_at", true), s("market", 10, true), s("outcome", 10, true), s("label", 120, true), i("chance", true), s("result", 10, true), s("ht", 10), d("created_at", true)], indexes: [k("day"), k("result")] },
  // Corner tips (corners.ts): free information picks on total corners, graded from the stats file a few days later. id = ct + fixture id.
  corner_tips: { columns: [s("day", 10, true), s("fixture_id", 40, true), s("match", 200, true), s("league", 100, true), d("starts_at", true), i("line", true), s("pick", 6, true), i("chance", true), s("result", 10, true), i("actual"), d("created_at", true)], indexes: [k("day"), k("result")] },
  // Football archive (archive.ts): our own copy of every finished match from the paid feed, kept even if the subscription ends.
  // id = fa + football-data match id. detail = JSON (goals, cards, substitutions, line-ups); null until the details are saved.
  football_archive: {
    columns: [s("code", 10, true), d("utc_date", true), i("home_id", true), s("home", 100, true), i("away_id", true), s("away", 100, true), i("hg"), i("ag"), i("ht_h"), i("ht_a"), i("matchday"), s("status", 12, true), s("venue", 150), s("referee", 100), t("detail"), d("saved_at", true)],
    indexes: [k("code"), k("utc_date"), k("home_id"), k("away_id")],
  },
  // Football hub news (scores.ts): round-ups written from real results. id = kind + league + day, so each is written once.
  football_news: { columns: [s("kind", 20, true), s("league", 60, true), s("code", 10), s("day", 10, true), s("title", 200, true), t("body", true), d("created_at", true)], indexes: [k("day"), k("created_at")] },
  articles: {
    columns: [s("title", 200, true), s("summary", 400), t("body", true), i("points", true), i("min_seconds", true), i("words"), s("status", 10, true), s("publish_on", 10, true), s("created_by", 40), d("created_at", true), d("published_at")],
    indexes: [k("status"), k("publish_on"), k("created_at")],
  },
  // One row per member per article. Row id = ar + hash(userId:articleId), so a member can earn from an article only once.
  article_reads: { columns: [s("user_id", 40, true), s("article_id", 40, true), d("started_at", true), b("rewarded"), i("points"), d("completed_at")], indexes: [k("user_id"), k("article_id"), k("completed_at")] },
  // Admin-editable platform rules (row id = setting key). Falls back to environment defaults when a key has no row.
  // value is wide (not 500): the engine's sync bookkeeping (engineSync: done + xgDone + refreshed across every league
  // and season) is stored here as JSON and grows well past 500 characters, so saveSync needs the room (see engine.ts).
  settings: { columns: [s("value", 4000, true), s("updated_by", 40), d("updated_at", true)], indexes: [] },
  // Distributed locks (row id = hash of the lock name). A row exists only while the lock is held; stale rows expire.
  // Units a member offers to other members. "units" is what is still for sale; prices are naira in kobo per unit.
  listings: {
    columns: [s("seller_id", 40, true), s("investment_id", 40, true), s("property_id", 40, true), i("units", true), i("initial_units", true), i("unit_price", true), s("status", 10, true), s("cancel_reason", 300), d("created_at", true)],
    indexes: [k("status"), k("seller_id"), k("investment_id"), k("property_id")],
  },
  // One row per completed sale between members.
  market_trades: {
    columns: [s("listing_id", 40, true), s("buyer_id", 40, true), s("seller_id", 40, true), s("property_id", 40, true), i("units", true), i("unit_price", true), i("gross", true), i("fee", true), s("ref", 40, true), d("created_at", true)],
    indexes: [k("buyer_id"), k("seller_id"), k("created_at"), { key: "u_ref", type: "unique", columns: ["ref"] }],
  },
  // ---------- Betting ----------
  // A match members can bet on. status: open (taking bets) | closed (no new bets) | settled | void (postponed / cancelled).
  fixtures: {
    columns: [s("sport", 30, true), s("league", 100, true), s("home", 100, true), s("away", 100, true), d("starts_at", true), s("status", 10, true), i("home_score"), i("away_score"), b("featured"), s("created_by", 40), d("settled_at"), d("created_at", true),
      // Live (in-play) betting: bets are taken after kick-off while in_play is on. live_* is the score shown to members during the match.
      b("in_play"), i("live_home"), i("live_away"), s("live_note", 40),
      // Pre-match expected goals (x1000), kept at kick-off for automatic live odds (live.ts).
      i("pre_lh"), i("pre_la"),
      // Live video: an embeddable player link the admin has the rights to show (YouTube, Twitch, Vimeo or a licensed provider).
      s("stream_url", 400),
      // Half-time score, entered with the result when the fixture has first-half markets.
      i("ht_home"), i("ht_away"),
      // Imported from the data feed: the provider's id ("apif:<id>") and when its odds were last copied.
      s("ext_id", 40), d("odds_at")],
    indexes: [k("status"), k("starts_at"), u("ext_id")],
  },
  // Fixtures the data feed found in the chosen leagues, waiting for the bookmaker to publish odds. Row id = the provider's fixture id.
  // checked_at: when odds were last looked for (a waiting match is checked at most every 2 hours, to save API calls).
  feed_queue: { columns: [s("league", 100, true), s("home", 100, true), s("away", 100, true), d("starts_at", true), d("created_at", true), d("checked_at")], indexes: [k("starts_at")] },
  // One price per outcome of a market. Row id = sel + fixtureId + market + outcome. Odds are decimal odds x100 (185 = 1.85).
  selections: {
    columns: [s("fixture_id", 40, true), s("market", 10, true), s("outcome", 10, true), i("odds", true), s("status", 10, true)],
    indexes: [k("fixture_id"), k("status")],
  },
  // A bet slip. wallet = "real" (Funding wallet) or "demo" (play money). One leg = single, several = accumulator. Odds are the combined decimal odds x100, locked when the bet was placed.
  bets: {
    columns: [s("wallet", 10), s("user_id", 40, true), s("ref", 40, true), i("stake", true), i("odds", true), i("potential", true), i("legs", true), s("status", 10, true), i("payout"), d("settled_at"), d("created_at", true),
      // boost_bps > 0: an accumulator boost applies. free_bet_id: placed with a free bet (winnings only are paid). status also takes "cashed" (cashed out early).
      // placed_by: the agent who placed (and paid for) this bet at their counter on the member's behalf.
      i("boost_bps"), s("free_bet_id", 40), s("placed_by", 40),
      // cut: Flexi Cut (wins with up to this many losing picks). system_k: system bet, every combination of this many picks is a line.
      // special_id: placed on an admin's boosted combo (tips row) at its boosted price (held in builder_odds).
      i("cut"), i("system_k"), s("special_id", 40),
      // group_id: a group ticket (the stake came from several members, winnings are split by share). insure_fee: insurance the member
      // bought (stake back in cash if exactly one pick loses). copied_from / copy_bps: copied from a tipster, who earns copy_bps of the profit.
      s("group_id", 40), i("insure_fee"), s("copied_from", 40), i("copy_bps"),
      // promo_id / promo_bps: a league special was running: a win pays promo_bps of the profit on top, as a bonus.
      s("promo_id", 40), i("promo_bps"),
      // insured: what acca insurance pays back if exactly one pick loses (0/null = not insured).
      // part_bps: share of the bet still running after partial cash-outs (null = all of it); cashed_part: paid out so far by them.
      // auto_cashout: cash the rest out automatically once the offer reaches this (kobo). status "edited": replaced by an edited bet.
      i("insured"), i("part_bps"), i("cashed_part"), i("auto_cashout"),
      // builder_odds: a Bet Builder (picks from one match priced together, x100); paid only if every pick wins.
      i("builder_odds"),
      // cash_paid_at: an agent's cash ticket (no customer account) was paid out to its holder; set once, never cleared.
      d("cash_paid_at")],
    indexes: [u("ref"), k("user_id"), k("status"), k("created_at"), k("settled_at"), k("placed_by")],
  },
  bet_legs: {
    columns: [s("bet_id", 40, true), s("user_id", 40, true), s("fixture_id", 40, true), s("selection_id", 80, true), s("market", 10, true), s("outcome", 10, true), s("label", 250, true), i("odds", true), s("status", 10, true), d("created_at", true), b("live")],
    indexes: [k("bet_id"), k("fixture_id"), k("status"), k("user_id"), k("selection_id")],
  },
  // Demo (play-money) balance, kept apart from ledger_entries so it can never mix with real money. Balance = sum of amount.
  play_entries: {
    columns: [s("user_id", 40, true), i("amount", true), s("kind", 20, true), s("ref", 40, true), s("description", 300, true), d("created_at", true)],
    indexes: [k("user_id"), k("created_at")],
  },
  // A free bet: a stake the house pays for. Winnings are paid, the stake is not. status: available | used | expired | cancelled.
  free_bets: {
    columns: [s("user_id", 40, true), i("amount", true), s("status", 10, true), i("min_odds", true), d("expires_at", true), s("source", 20, true), s("note", 200), s("bet_id", 40), s("granted_by", 40), d("created_at", true),
      // The deposit bonus campaign that gave it, if any.
      s("campaign_id", 40)],
    indexes: [k("user_id"), k("status"), k("expires_at"), k("campaign_id")],
  },
  // Predict & Win: a free game. fixtures = JSON list of fixture ids; closes_at = first kick-off. prize_amount (kobo) is optional:
  // without it the prize is described only. status: open | cancelled | paid. Entries: row id = pe + round id + user id (one each).
  predict_rounds: {
    columns: [s("title", 80, true), s("prize", 120, true), i("prize_amount"), t("fixtures", true), d("closes_at", true), s("status", 10, true), s("created_by", 40), d("created_at", true), d("paid_at"),
      // Jackpot rounds: entry fee (kobo, 0/null = free), house share of the fees (%), guaranteed minimum pool (kobo), and the money used.
      i("entry_fee"), i("house_pct"), i("guarantee"), s("wallet", 10),
      // Free rounds: pay the prize as airtime instead of Reward wallet money ("airtime"), and the sponsor shown on the round.
      s("prize_type", 10), s("sponsor", 60)],
    indexes: [k("status"), k("created_at")],
  },
  // Football players we offer player markets on (row id "us<understat id>"), for labels.
  players: { columns: [s("name", 80, true), s("league", 20), d("updated_at")], indexes: [] },
  // A match's player and card model for Bet Builder prices (row id = fixture id; model = JSON, see lib/builder.ts EventModel).
  event_models: { columns: [t("model", true), d("created_at", true)], indexes: [] },
  // White-label prediction contests run by API customers (product "contests"): free to enter, prizes given by the business.
  // fixtures = JSON list of fixture ids; test = made with a sandbox key. status: open | closed (ended early by the business).
  contests: {
    columns: [s("user_id", 40, true), s("title", 80, true), s("brand", 60, true), s("prize", 200), t("fixtures", true), d("closes_at", true), s("status", 10, true), b("test"), d("created_at", true)],
    indexes: [k("user_id"), k("status")],
  },
  // One entry per phone number per contest (row id from contest + phone hash). picks = JSON fixture id → home | draw | away.
  contest_entries: {
    columns: [s("contest_id", 40, true), s("name", 40, true), s("phone_hash", 64, true), s("phone_last4", 4), t("picks", true), d("created_at", true), d("updated_at", true), s("ip", 64)],
    indexes: [k("contest_id")],
  },
  predict_entries: { columns: [s("round_id", 40, true), s("user_id", 40, true), t("picks", true), d("created_at", true), d("updated_at", true), i("paid")], indexes: [k("round_id"), k("user_id")] },
  // Deposit bonus campaigns: a share of a qualifying deposit given as a free bet (min odds + expiry are the wagering rules).
  // kind: first (a member's first deposit only) | reload (any deposit). Amounts kobo; percent whole %; min_odds x100;
  // per_member = most bonuses one member can get from the campaign.
  bonus_campaigns: {
    columns: [s("name", 80, true), s("kind", 10, true), i("percent", true), i("max_bonus", true), i("min_deposit", true), i("min_odds", true), i("days", true), i("per_member", true),
      d("starts_at", true), d("ends_at", true), b("active"), s("created_by", 40), d("created_at", true)],
    indexes: [k("active"), k("ends_at")],
  },
  // Virtual Football bets. wallet: real | demo. round = round number (see lib/virtual.ts). picks = JSON [{ match, outcome, odds }].
  virtual_bets: {
    columns: [s("user_id", 40, true), s("wallet", 10, true), i("round", true), t("picks", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("round"), u("ref")],
  },
  // Rocket (crash game) rounds. Row id = "cr" + n. starts_at = take-off; crash = crash point x100, kept secret until ends_at.
  crash_rounds: { columns: [i("n", true), d("starts_at", true), i("crash", true), d("ends_at", true), d("created_at", true)], indexes: [u("n"), k("ends_at")] },
  // Rocket bets, real money only. One per member per round (row id "kb" + n + "_" + user id). auto = auto cash-out x100.
  crash_bets: {
    columns: [s("user_id", 40, true), i("round", true), i("stake", true), i("auto"), s("status", 10, true), i("cashout"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("round"), k("status"), u("ref")],
  },
  // Jet: a second crash game with its own rounds and bets (same shape as Rocket's).
  jet_rounds: { columns: [i("n", true), d("starts_at", true), i("crash", true), d("ends_at", true), d("created_at", true)], indexes: [u("n"), k("ends_at")] },
  jet_bets: {
    columns: [s("user_id", 40, true), i("round", true), i("stake", true), i("auto"), s("status", 10, true), i("cashout"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("round"), k("status"), u("ref")],
  },
  // Danfo Rush: the Lagos-themed crash game (same shape as Rocket's).
  danfo_rounds: { columns: [i("n", true), d("starts_at", true), i("crash", true), d("ends_at", true), d("created_at", true)], indexes: [u("n"), k("ends_at")] },
  danfo_bets: {
    columns: [s("user_id", 40, true), i("round", true), i("stake", true), i("auto"), s("status", 10, true), i("cashout"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("round"), k("status"), u("ref")],
  },
  // Instant games (Dice, Plinko, Wheel), real money only. Settled the moment they are played. params/result are JSON.
  game_bets: {
    columns: [s("user_id", 40, true), s("game", 10, true), i("stake", true), t("params", true), t("result", true), i("mult", true), i("payout", true), s("ref", 40, true), d("created_at", true)],
    indexes: [k("user_id"), k("game"), k("created_at"), u("ref")],
  },
  // Mines games. mines_at = JSON tile numbers of the mines, never sent to the browser while the game is open. revealed = JSON safe tiles.
  mines_games: {
    columns: [s("user_id", 40, true), i("stake", true), i("mines", true), t("mines_at", true), t("revealed", true), s("status", 10, true), i("mult"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("created_at"), u("ref")],
  },
  // Card games in progress and finished: game = hilo | blackjack. state = JSON (cards, guesses); the dealer's hidden card and the
  // next cards are drawn only when needed, so nothing secret is stored ahead. stake includes a Blackjack double.
  card_games: {
    columns: [s("user_id", 40, true), s("game", 10, true), i("stake", true), t("state", true), s("status", 10, true), i("mult"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("game"), k("status"), k("created_at"), u("ref")],
  },
  // The growing games jackpot (one row, id "games"), and who won it.
  jackpot: { columns: [i("amount", true), d("updated_at", true)], indexes: [] },
  jackpot_wins: { columns: [s("user_id", 40, true), i("amount", true), s("game_ref", 40, true), d("created_at", true)], indexes: [k("created_at")] },
  // Daily free spin: row id = "fs" + user id + YYYYMMDD (once a day). reward = free bet amount won (0 for none).
  free_spins: { columns: [s("user_id", 40, true), i("segment", true), i("reward", true), d("created_at", true)], indexes: [k("user_id"), k("created_at")] },
  // Lucky 6 tickets: 6 numbers (JSON) for one 5-minute draw. Real money only.
  lotto_bets: {
    columns: [s("user_id", 40, true), i("draw", true), t("picks", true), i("stake", true), s("status", 10, true), i("hits"), i("mult"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("draw"), k("status"), k("created_at"), u("ref")],
  },
  // Virtual Basketball bets (real money only). picks = JSON [{ match, outcome, odds }].
  bb_bets: {
    columns: [s("user_id", 40, true), i("round", true), t("picks", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("round"), u("ref")],
  },
  // Virtual racing bets (Greyhounds, Horses): one runner, Win or Place, real money only.
  vr_bets: {
    columns: [s("user_id", 40, true), s("kind", 10, true), i("race", true), i("runner", true), s("market", 10, true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("race"), u("ref")],
  },
  // Virtual Nations Cup bets (real money only). round = global 3-minute round; picks = JSON [{ match, outcome, odds }].
  cup_bets: {
    columns: [s("user_id", 40, true), i("round", true), t("picks", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("round"), u("ref")],
  },
  // Keno 80 tickets: 1–10 numbers (JSON) for one 4-minute draw. Real money only.
  keno_bets: {
    columns: [s("user_id", 40, true), i("draw", true), t("picks", true), i("stake", true), s("status", 10, true), i("hits"), i("mult"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("draw"), k("status"), k("created_at"), u("ref")],
  },
  // Lotto 5/90 tickets: 1–5 numbers (JSON) for one 5-minute draw. Real money only.
  l90_bets: {
    columns: [s("user_id", 40, true), i("draw", true), t("picks", true), i("stake", true), s("status", 10, true), i("hits"), i("mult"), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("draw"), k("status"), k("created_at"), u("ref")],
  },
  // Virtual Boxing bets (real money only). picks = JSON [{ match, outcome, odds }].
  bx_bets: {
    columns: [s("user_id", 40, true), i("round", true), t("picks", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("round"), u("ref")],
  },
  // Instant Virtual Football tickets (real money only), played and settled the moment they are placed. Row id fixed per member and board.
  // results = JSON [[home, away], ...] for the board's 8 matches.
  iv_bets: {
    columns: [s("user_id", 40, true), i("board", true), t("picks", true), t("results", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout", true), s("ref", 40, true), d("created_at", true)],
    indexes: [k("user_id"), k("created_at"), u("ref")],
  },
  // Group tickets: friends pay shares into one bet slip (picks = JSON selection ids). status: open, placed, won, lost, refunded, cancelled.
  group_tickets: {
    columns: [s("owner_id", 40, true), s("code", 10, true), s("title", 60, true), t("picks", true), i("target", true), i("pool", true), s("status", 10, true), s("bet_id", 40), s("bet_ref", 40), d("deadline", true), d("created_at", true)],
    indexes: [u("code"), k("owner_id"), k("status"), k("deadline")],
  },
  // A member's share of a group ticket. Row id = "gs" + ticket id + user id (one share per member).
  group_shares: { columns: [s("ticket_id", 40, true), s("user_id", 40, true), i("amount", true), d("created_at", true)], indexes: [k("ticket_id"), k("user_id"), k("created_at")] },
  // Win & Save and win targets, one row per member (row id = user id). pct: share of each win moved to the "savings" wallet;
  // swept_at: wins up to this time are done. target / wd_*: request a withdrawal of wd_amount to wd_dest when the wallet reaches target.
  save_plans: { columns: [i("pct", true), d("locked_until"), d("swept_at", true), i("target"), i("wd_amount"), s("wd_dest", 300), s("wd_label", 80), d("updated_at", true)], indexes: [] },
  // Ask Wealthora (AI assistant) questions and answers, also used for the daily question limit.
  // flagged / flag_note: an admin marked the answer as wrong or unsuitable (Admin → AI chats).
  ai_chats: { columns: [s("user_id", 40, true), t("question", true), t("answer", true), d("created_at", true), b("flagged"), s("flag_note", 300)], indexes: [k("user_id"), k("created_at")] },
  // Betting by WhatsApp: a bet waiting for its PIN, per phone number (row id = phone). state = JSON { code, stake, at } or "".
  chat_sessions: { columns: [t("state"), d("updated_at", true)], indexes: [] },
  // Watch-party chat on a match page. hidden: removed by an admin.
  match_chat: { columns: [s("fixture_id", 40, true), s("user_id", 40, true), s("name", 40, true), s("text", 300, true), b("hidden"), d("created_at", true)], indexes: [k("fixture_id"), k("user_id"), k("created_at")] },
  // Sponsors shown on the home page. logo = /media/<id> (uploaded photo). tier: "headline" (big) or "partner".
  sponsors: { columns: [s("name", 100, true), s("logo", 80, true), s("url", 300), s("tier", 20, true), b("active"), i("sort"), d("created_at", true)], indexes: [k("active")] },
  // Promotions run from Admin → Promotions. kind: acca_x (acca boost multiplied), cashback (share of net sports losses back as a free
  // bet after it ends), special (extra winnings on bets with every pick in one league). params = JSON. paid_at: cashback paid out.
  promos: { columns: [s("title", 80, true), s("kind", 20, true), s("banner", 200), d("starts_at", true), d("ends_at", true), b("active"), t("params", true), d("paid_at"), s("created_by", 40), d("created_at", true)], indexes: [k("active"), k("ends_at")] },
  // Auto-repair runs (Admin → System Health): what each check found and fixed. items = JSON list of { check, state, detail }.
  repair_runs: { columns: [d("at", true), i("ms", true), t("items", true), i("fixed", true), i("warnings", true), i("errors", true)], indexes: [k("at")] },
  // Airtime, data, TV and electricity paid through VTpass (see bills.ts). status: pending, delivered, refunded.
  // token = electricity token / provider code shown to the member.
  bill_payments: {
    columns: [s("user_id", 40, true), s("kind", 10, true), s("service", 30, true), s("target", 30, true), s("variation", 60), i("amount", true), s("request_id", 60, true), s("status", 10, true),
      // charged: what the wallet paid when that differs from amount (reseller discount); refunds give back charged.
      s("token", 200), s("customer", 100), s("note", 200), d("created_at", true), d("updated_at", true), i("charged")],
    indexes: [k("user_id"), u("request_id"), k("status"), k("created_at")],
  },
  // Paid ID Verification (idservice.ts, through Prembly). kind: nin, bvn, phone, cac. status: pending, verified, not_found, failed
  // (failed = refunded). number = the number checked, masked except the last 4. result = JSON [[label, value], ...] + photo.
  id_checks: {
    columns: [s("user_id", 40, true), s("kind", 10, true), s("number", 30, true), s("status", 12, true), i("price", true), t("result"), s("reference", 80), d("created_at", true)],
    indexes: [k("user_id"), k("created_at")],
  },
  // Event tickets (eventtickets.ts). types = JSON [{ key, name, price (kobo), qty, sold }]. status: on_sale, closed, cancelled.
  events: { columns: [s("title", 120, true), s("venue", 120, true), s("city", 60, true), d("starts_at", true), t("description"), s("image", 320), s("status", 12, true), t("types"), d("created_at", true)], indexes: [k("status"), k("starts_at")] },
  // One row per ticket. code = 8 characters shown at the door. status: valid, used, refunded.
  event_tickets: { columns: [s("event_id", 40, true), s("user_id", 40, true), s("type_key", 20, true), s("type_name", 40, true), i("price", true), s("code", 8, true), s("status", 10, true), d("created_at", true), d("used_at")], indexes: [k("event_id"), k("user_id"), u("code")] },
  // Wealthora Store (store.ts): products, and members' orders (status: pending, shipped, delivered, cancelled).
  products: { columns: [s("name", 100, true), t("description"), i("price", true), i("stock", true), s("image", 320), b("active"), d("created_at", true)], indexes: [k("active")] },
  orders: { columns: [s("user_id", 40, true), s("product_id", 40, true), s("name", 100, true), i("qty", true), i("total", true), s("address", 300, true), s("phone", 20, true), s("status", 10, true), s("note", 200), d("created_at", true), d("updated_at", true)], indexes: [k("user_id"), k("status"), k("created_at")] },
  // Tipster marketplace (tipmarket.ts): slips tipsters sell. legs = JSON list of selection ids; price in kobo; odds ×100.
  // status: open, won, lost, void.
  paid_tips: { columns: [s("tipster_id", 40, true), s("title", 80, true), s("note", 300), i("price", true), t("legs"), i("odds", true), d("starts_at", true), s("status", 10, true), i("sales"), d("created_at", true), d("settled_at")], indexes: [k("tipster_id"), k("status"), k("starts_at")] },
  // One purchase per buyer per slip. Row id = tip id + ":" + buyer id. cut = our share (kobo).
  tip_sales: { columns: [s("tip_id", 40, true), s("buyer_id", 40, true), s("tipster_id", 40, true), i("price", true), i("cut", true), d("created_at", true)], indexes: [k("tip_id"), k("buyer_id"), k("tipster_id")] },
  // Match reminders (reminders.ts). Row id = user id + ":" + fixture id.
  match_follows: { columns: [s("user_id", 40, true), s("fixture_id", 60, true), b("kickoff_sent"), b("result_sent"), d("created_at", true)], indexes: [k("user_id"), k("fixture_id"), k("result_sent")] },
  // Markets price alerts (markets.ts): asset = fx:USD / crypto:bitcoin / gold; target and price_at in kobo. status: active, triggered, removed.
  market_alerts: {
    columns: [s("user_id", 40, true), s("asset", 40, true), s("direction", 6, true), i("target", true), s("status", 10, true), d("created_at", true), d("triggered_at"), i("price_at")],
    indexes: [k("user_id"), k("status")],
  },
  // Wealthora AI Tips (free public predictions, see aitips.ts). Row id = tp + fixture id (one tip per match). chance = per mille.
  // result: pending, won, lost, void. xg = model's expected goals "1.6–0.9".
  ai_tips: {
    columns: [s("day", 10, true), s("fixture_id", 40, true), s("match", 210, true), s("league", 100, true), d("starts_at", true), s("market", 20, true), s("outcome", 20, true),
      s("label", 200, true), i("chance", true), i("odds"), s("xg", 20, true), s("reason", 300), s("result", 10, true), s("score", 20), d("created_at", true), d("settled_at"),
      // pro: an extra tip only AI Tips Pro members see (see tipspro.ts).
      b("pro"),
      // The pre-kick-off re-check (tiprecheck.ts): when it ran and the chance it found; result "withdrawn" = taken off before kick-off.
      d("rechecked_at"), i("recheck_chance")],
    indexes: [k("day"), k("result"), k("starts_at")],
  },
  // AI Tips Pro subscriptions (see tipspro.ts). Row id = user id. until = when Pro ends; plan = the last plan bought (week | month).
  // Members let into the private Pro Telegram channel through their personal link (prochannel.ts). id = tg + Telegram user id.
  tg_pro_members: { columns: [s("user_id", 40, true), s("tg_user_id", 20, true), s("tg_name", 100), d("joined_at", true)], indexes: [k("user_id")] },
  tips_pro: { columns: [d("until", true), s("plan", 10, true), d("updated_at", true), b("auto_renew")], indexes: [k("until")] },
  // "Tips I played" (tipplays.ts): a member's own note of the AI tips they bet elsewhere, for their personal profit and loss.
  // Row id = pl + user id + tip id. stake in naira, odds x100 (the price the member actually got).
  tip_plays: { columns: [s("user_id", 40, true), s("tip_id", 50, true), i("stake", true), i("odds", true), d("created_at", true)], indexes: [k("user_id")] },
  // Social Media Manager (social.ts): one row per picture post. kind: live | ht | ft | fixtures | custom. status: review (waiting for
  // approval) | queued | posted | failed | deleted. card = the picture's JSON (drawn at /social/card/<id>); results = each platform's
  // answer. Automatic posts have id sp + a hash of their source (e.g. goal:<match>:2-1), so one event is never posted twice.
  social_posts: {
    columns: [s("kind", 10, true), s("day", 10, true), s("title", 150, true), t("caption", true), t("card", true), s("status", 10, true), d("post_at", true), i("attempts"),
      t("results"), s("created_by", 40), d("created_at", true), d("posted_at")],
    indexes: [k("status"), k("day"), k("post_at")],
  },
  // Adverts booked by businesses (see ads.ts). slot: home | matches | tips. status: pending (paid, waiting for an admin), live (approved;
  // shown until ends_at), rejected (refunded), ended (taken down early; unused days refunded). price = kobo paid.
  ads: {
    columns: [s("user_id", 40, true), s("business", 80, true), s("headline", 120), s("image", 80, true), s("link", 300, true), s("slot", 10, true), i("weeks", true), i("price", true),
      s("status", 10, true), d("starts_at"), d("ends_at"), s("note", 300), i("clicks"), s("decided_by", 40), d("created_at", true)],
    indexes: [k("user_id"), k("status"), k("slot"), k("ends_at")],
  },
  // Naija Fantasy 5 entries (see fantasy.ts). Row id = fe + user id + YYYYMMDD (one per member per day). picks = JSON [{ fixture, side }];
  // captain = index of the captain pick. status: open, settled, refunded.
  fantasy_entries: {
    columns: [s("user_id", 40, true), s("name", 40, true), s("day", 10, true), t("picks", true), i("captain", true), i("fee", true), i("points"), i("rank"), i("payout"), s("status", 10, true), d("created_at", true), d("updated_at", true)],
    indexes: [k("user_id"), k("day"), k("status")],
  },
  // Airtime rewards paid by the house (see airtime.ts). Row id fixed per reward (arR<user>m<k> referral milestone, arA admin gift,
  // arC coins). status: available, sending, sent.
  airtime_rewards: {
    columns: [s("user_id", 40, true), i("amount", true), s("reason", 120, true), s("status", 10, true), s("network", 20), s("phone", 20), s("request_id", 60), s("note", 200), d("created_at", true), d("claimed_at")],
    indexes: [k("user_id"), k("status"), k("claimed_at")],
  },
  // Tipster Battle picks (free, see battle.ts). Row id = bp + user id + fixture id (one pick per match). week = Monday (Lagos) date.
  battle_picks: {
    columns: [s("user_id", 40, true), s("name", 40, true), s("week", 10, true), s("fixture_id", 40, true), s("match", 210, true), d("starts_at", true), s("market", 20, true), s("outcome", 20, true),
      s("label", 200, true), i("odds", true), s("result", 10, true), i("points"), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("week"), k("result"), k("created_at")],
  },
  // Site visitors (see traffic.ts): one row per browser session; visitor = a random id the browser keeps (no IP). app = opened as the installed app.
  site_visits: {
    columns: [s("visitor", 40, true), s("path", 120, true), s("referrer", 80), s("country", 4), s("city", 60), s("device", 10, true), b("app"), s("user_id", 40), d("created_at", true)],
    indexes: [k("visitor"), k("created_at")],
  },
  // App installs: one row per device (row id = ai + visitor id). how: prompt (browser install event) or opened (first open as an app).
  // Who is online right now (traffic.ts): one row per browser/app, refreshed by a heartbeat about once a minute. id = pr + visitor.
  presence: { columns: [s("visitor", 40, true), s("user_id", 40), b("app"), s("device", 10, true), s("path", 120), s("country", 4), s("city", 60), d("last_seen", true)], indexes: [k("last_seen"), k("user_id")] },
  app_installs: { columns: [s("visitor", 40, true), s("platform", 10, true), s("how", 10, true), s("user_id", 40), d("created_at", true)], indexes: [k("created_at")] },
  // Questions to the AI on public match pages (see matchai.ts). who = hashed IP (for the hourly limit), never the IP itself.
  match_asks: { columns: [s("who", 40, true), s("fixture_id", 40, true), s("question", 200, true), t("answer", true), d("created_at", true)], indexes: [k("who"), k("created_at")] },
  // Developer API (see apiplatform.ts). Keys are stored only as SHA-256 hashes; prefix = the first characters, to recognise a key.
  api_keys: { columns: [s("user_id", 40, true), s("name", 40, true), s("key_hash", 64, true), s("prefix", 20, true), s("status", 10, true), d("created_at", true), d("last_used_at")], indexes: [k("user_id"), u("key_hash")] },
  // One row per API customer (row id = user id): paid plan, and bills (reseller) access with its limits (kobo).
  // messaging: approved to send SMS through the API (paid per page from the wallet), up to sms_daily pages a day.
  api_accounts: { columns: [s("plan", 20), d("paid_until"), b("bills"), i("bills_max"), i("bills_daily"), s("company", 80), d("updated_at", true), b("messaging"), i("sms_daily")], indexes: [] },
  // Product subscriptions (analytics, ai, markets, sports). Row id = user id + ":" + product. plan = a key from lib/api.ts.
  api_subs: { columns: [s("user_id", 40, true), s("product", 20, true), s("plan", 30, true), d("paid_until", true), d("updated_at", true)], indexes: [k("user_id")] },
  // VTU Store (vtustore.ts): resellers' branded store pages (row id = the store's address slug) and their customers' orders.
  vtu_stores: { columns: [s("user_id", 40, true), s("brand", 60, true), s("whatsapp", 15, true), s("bank_name", 60, true), s("bank_account", 10, true), s("account_name", 80, true), i("markup_pct", true), s("status", 10, true), d("created_at", true)], indexes: [k("user_id")] },
  vtu_orders: { columns: [s("store_id", 30, true), s("owner_id", 40, true), s("kind", 10, true), s("service", 30, true), s("target", 20, true), s("variation", 60), s("label", 120, true), i("amount", true), i("price", true), s("status", 12, true), s("bill_ref", 40), s("note", 200), s("ip", 64), d("created_at", true), d("updated_at", true)], indexes: [k("store_id"), k("owner_id"), k("created_at")] },
  // Tipster Telegram Bot (tgbot.ts): channels connected by API customers. Row id = Telegram chat id. status: active, removed.
  bot_channels: { columns: [s("user_id", 40, true), s("title", 100, true), s("brand", 40), s("footer", 200), s("status", 10, true), d("created_at", true), s("last_tips_day", 10), s("last_results_day", 10)], indexes: [k("user_id"), k("status")] },
  // OTP verification API (apiotp.ts): only a hash of each code. status: sent, verified, expired, failed.
  api_otps: { columns: [s("user_id", 40, true), s("to", 20, true), s("code_hash", 64, true), d("expires_at", true), i("attempts", true), s("status", 10, true), d("created_at", true)], indexes: [k("user_id")] },
  // API text messages sent for businesses: what each cost (kobo, from the wallet) and Termii's answer. status: sent, failed (refunded).
  api_sms: { columns: [s("user_id", 40, true), s("to", 20, true), i("pages", true), i("cost", true), s("status", 10, true), s("note", 200), d("created_at", true)], indexes: [k("user_id"), k("created_at")] },
  // Calls per key per day. Row id = au + key id + YYYYMMDD.
  api_usage: { columns: [s("key_id", 40, true), s("user_id", 40, true), s("day", 10, true), i("n", true), d("updated_at", true)], indexes: [k("user_id"), k("day")] },
  // "Games for partners" enquiries from other operators.
  partner_leads: { columns: [s("company", 100, true), s("name", 80, true), s("email", 254, true), s("country", 60), s("licence", 120), t("message"), d("created_at", true)], indexes: [k("created_at")] },
  // Member reviews (see proof.ts). Row id = rv + user id (one per member). Shown only when status = "approved" by an admin.
  reviews: { columns: [s("user_id", 40, true), s("name", 40, true), s("city", 40), s("text", 400, true), i("rating", true), s("status", 10, true), d("created_at", true)], indexes: [k("status"), k("created_at")] },
  // Wealth Coins swapped in the shop (see coins.ts). The coin balance is earned (from stakes) less the sum of cost here.
  coin_spends: { columns: [s("user_id", 40, true), s("item", 20, true), i("cost", true), d("created_at", true)], indexes: [k("user_id"), k("created_at")] },
  // Challenge a friend (P2P duels) on a real match. pick = home/draw/away (the challenger's side; the friend takes the rest).
  // status: open (waiting for a friend), matched, settled, expired (nobody accepted), cancelled, void (match void).
  duels: {
    columns: [s("code", 8, true), s("creator_id", 40, true), s("creator_name", 40, true), s("opponent_id", 40), s("opponent_name", 40), s("fixture_id", 40, true), s("pick", 10, true),
      i("stake", true), s("message", 140), s("status", 10, true), s("winner_id", 40), i("payout"), d("created_at", true), d("settled_at")],
    indexes: [u("code"), k("creator_id"), k("opponent_id"), k("status"), k("fixture_id")],
  },
  // Specials: markets written by an admin (Admin → Specials). options = JSON [{ key, label, odds }]. status: open, settled, void.
  // result = the winning option's key. max_stake: most per bet (kobo), null = the site limit.
  specials: {
    columns: [s("title", 120, true), s("category", 20, true), t("options", true), d("closes_at", true), s("status", 10, true), s("result", 10), i("max_stake"), s("created_by", 40), d("created_at", true), d("settled_at")],
    indexes: [k("status"), k("closes_at"), k("created_at")],
  },
  // Bets on specials (real money only). status: open, won, lost, void.
  sp_bets: {
    columns: [s("user_id", 40, true), s("special_id", 40, true), s("option", 10, true), s("label", 80, true), i("odds", true), i("stake", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("special_id"), k("status"), k("created_at"), u("ref")],
  },
  // Ayo Showdown bets (real money only). picks = JSON [{ match, outcome, odds }].
  ay_bets: {
    columns: [s("user_id", 40, true), i("round", true), t("picks", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("round"), u("ref")],
  },
  // Daily login rewards: row id = "lr" + user id + YYYYMMDD (once a day). step = day 1–7 of the streak; reward = free bet (kobo).
  login_rewards: { columns: [s("user_id", 40, true), s("day", 10, true), i("step", true), i("reward", true), d("created_at", true)], indexes: [k("user_id"), k("day")] },
  // Live Wheel bets: a value (2/4/6/12/24) on one 2-minute spin. Real money only.
  wheel_bets: {
    columns: [s("user_id", 40, true), i("spin", true), i("value", true), i("stake", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("spin"), k("status"), k("created_at"), u("ref")],
  },
  // Virtual Tennis bets (real money only). picks = JSON [{ match, outcome, odds }].
  tn_bets: {
    columns: [s("user_id", 40, true), i("round", true), t("picks", true), i("stake", true), i("odds", true), i("potential", true), s("status", 10, true), i("payout"), s("ref", 40, true), d("created_at", true), d("settled_at")],
    indexes: [k("user_id"), k("status"), k("round"), u("ref")],
  },
  // Days a member opened the dashboard (for streaks). Row id = ud + user id + YYYYMMDD.
  user_days: { columns: [s("user_id", 40, true), s("day", 10, true), d("created_at", true)], indexes: [k("user_id"), k("day")] },
  // Mission rewards claimed. Row id = mc + user id + mission + period, so each can be claimed once per day or week.
  mission_claims: { columns: [s("user_id", 40, true), s("mission", 20, true), s("period", 10, true), i("reward", true), s("wallet", 10, true), d("created_at", true)], indexes: [k("user_id"), k("created_at")] },
  // A member following a tipster. Row id = fl + follower id + tipster id.
  follows: { columns: [s("follower_id", 40, true), s("tipster_id", 40, true), d("created_at", true)], indexes: [k("follower_id"), k("tipster_id")] },
  // A member's favourite teams and leagues. kind: team | league. Row id = fv + user id + hash of kind and name.
  favourites: { columns: [s("user_id", 40, true), s("kind", 10, true), s("name", 100, true), d("created_at", true)], indexes: [k("user_id"), k("name")] },
  // Match centre data cached from the sports data feed (live events and stats, head-to-head, table). Row id = fixture id.
  match_info: { columns: [t("data", true), d("fetched_at", true)], indexes: [] },
  // Featured picks an admin puts on the home and Sports pages ("Bet of the day", "Weekend 5-fold"). code = the booking code holding the picks.
  // boost_odds (x100): a boosted price for the whole slip ("Boosted combo"); max_stake (kobo): the most one member can stake on it.
  tips: { columns: [s("title", 80, true), s("note", 200), s("code", 10, true), b("active"), s("created_by", 40), d("created_at", true), i("boost_odds"), i("max_stake")], indexes: [k("active"), k("created_at")] },
  // A member sharing one of their bets. Row id = random share id (the public link /share/<id>). amounts: stake and winnings are shown.
  // code: a booking code for the picks, when they could still be bet on at the time of sharing.
  shares: { columns: [s("bet_id", 40, true), s("user_id", 40, true), s("code", 10), b("amounts"), d("created_at", true)], indexes: [k("bet_id"), k("user_id"), k("created_at")] },
  // A shared bet slip. Row id = the booking code. picks = JSON list of selection ids. Anyone with the code can load the same picks.
  bookings: { columns: [t("picks", true), s("created_by", 40), i("uses"), d("created_at", true)], indexes: [k("created_at")] },
  // Safer-gambling settings a member chose for themselves. Row id = user id. Amounts are kobo; empty = no limit.
  // pending = JSON of increases waiting out the 24-hour cooling-off. exclude_* = time-out or self-exclusion (no betting or deposits until then).
  rg_limits: {
    // reality_min: reality-check reminder every N minutes (0 = off, null = the default 60).
    columns: [i("deposit_day"), i("deposit_week"), i("deposit_month"), i("stake_day"), i("loss_week"), t("pending"), d("exclude_until"), s("exclude_kind", 12), d("updated_at", true), i("reality_min")],
    indexes: [k("exclude_until")],
  },
  // Sign-in waiting for its two-step code. Row id = SHA-256 of the cookie token. Short-lived, limited attempts.
  // Prediction engine (engine.ts). Finished league matches from football-data.org. Row id = fd + their match id.
  // xgh / xga: expected goals for each side (from understat), null where we have no xG for the match. The engine fits a second
  // set of ratings on xG instead of goals (see xgmodel.ts): shot quality predicts future results better than the scoreline does,
  // so an xG rating is less fooled by a fluke finish. Matches without xG still contribute to the goals-only model.
  match_history: {
    columns: [s("comp", 10, true), i("season", true), s("home", 100, true), s("away", 100, true), i("hg", true), i("ag", true), d("at", true),
      i("xgh"), i("xga")],
    indexes: [k("comp"), k("at")],
  },
  // One prediction per upcoming fixture, kept up to date until kick-off, then graded on the result. Row id = fixture id.
  // Chances are per mille: m_ = bookmakers (margin removed), mo_ = our model, b_ = the blend we publish. value = the outcome
  // where the blend sees an edge over the price (home | draw | away | over | under), value_odds its price (x100).
  engine_preds: {
    columns: [s("league", 100, true), s("home", 100, true), s("away", 100, true), d("starts_at", true),
      i("m_home"), i("m_draw"), i("m_away"), i("mo_home"), i("mo_draw"), i("mo_away"), i("b_home", true), i("b_draw", true), i("b_away", true),
      i("m_over"), i("mo_over"), i("b_over"), i("odds_home"), i("odds_draw"), i("odds_away"), i("odds_over"), i("odds_under"),
      s("value", 10), i("value_odds"), i("value_edge"), s("result", 10), i("hg"), i("ag"), d("graded_at"), d("updated_at", true),
      // Closing-line value (see engineClv): the price when the prediction was first stored, and again just before kick-off.
      // Beating the closing line is the industry's test of a real edge: it works on a far smaller sample than profit does.
      i("open_odds"), i("close_odds"), d("open_at"), d("closed_at")],
    indexes: [k("starts_at"), k("result")],
  },
  // A member's own prediction slip (see picks.ts): they save the picks they agree with, free, and see how they did. One row per
  // member per fixture (row id = pk + user id + fixture id), so a pick can be changed until kick-off but never duplicated.
  // picks = JSON [{ market, outcome, label, chance }]; result: pending | won | lost | void (settled from the match result).
  user_picks: {
    columns: [s("user_id", 40, true), s("fixture_id", 40, true), s("match", 210, true), s("league", 100, true), d("starts_at", true),
      t("picks", true), s("result", 10, true), i("right"), i("total"), s("score", 20), d("created_at", true), d("updated_at", true), d("settled_at")],
    indexes: [k("user_id"), k("starts_at"), k("result")],
  },
  // Email confirmation links. Row id = SHA-256 of the link token (the token itself is never stored).
  email_checks: { columns: [s("user_id", 40, true), d("expires_at", true), d("created_at", true)], indexes: [k("user_id"), k("expires_at")] },
  login_challenges: { columns: [s("user_id", 40, true), d("expires_at", true), i("attempts"), s("ip", 64)], indexes: [k("expires_at")] },
  // Commission paid to an agent for one calendar month. Row id = ac + agent id + YYYYMM, so a month can only be paid once.
  agent_payouts: {
    columns: [s("agent_id", 40, true), s("period", 7, true), i("players", true), i("staked", true), i("paid_out", true), i("net", true), i("bps", true), i("amount", true), s("paid_by", 40), d("created_at", true), i("shop_staked"), i("sales_bps"), i("sales_amount")],
    indexes: [k("agent_id"), k("period")],
  },
  // A customer asking to collect cash from an agent. The amount is held from their wallet when the code is made; the agent who enters the
  // code (and the customer's phone or email) receives it and hands over the cash. status: open | paid | cancelled | expired.
  agent_cashouts: {
    columns: [s("user_id", 40, true), i("amount", true), s("code_hash", 64, true), s("status", 10, true), d("expires_at", true), i("attempts"), s("agent_id", 40), d("paid_at"), d("created_at", true)],
    indexes: [k("user_id"), k("status"), k("agent_id"), k("created_at")],
  },
  // Browsers that asked for push alerts. Row id = hash of the endpoint.
  push_subscriptions: { columns: [s("user_id", 40, true), t("endpoint", true), s("p256dh", 200, true), s("auth", 100, true), d("created_at", true)], indexes: [k("user_id")] },
  // Admin-uploaded photos. Small (4 MB max each) and few, so they live in the database and are served at /media/<id>.
  media: { columns: [s("name", 200, true), s("mime", 40, true), i("size", true), by("data", true), d("created_at", true)], indexes: [k("created_at")] },
  locks: { columns: [s("owner", 40, true), d("expires_at", true)], indexes: [k("expires_at")] },
  // Append-only: the app has no update/delete path, and a database trigger (db-setup.ts) refuses UPDATE, DELETE and TRUNCATE.
  audit_log: { columns: [s("actor_id", 40), s("actor_label", 200, true), s("action", 1000, true), s("target", 100), s("reason", 500), s("ip", 64), d("created_at", true)], indexes: [k("created_at")] },
};
