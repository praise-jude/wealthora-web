/**
 * Legal documents. DRAFT TEXT written for this build. Have it reviewed and approved by a
 * qualified lawyer, and matched to the conditions of your betting licence, before you take real-money bets.
 */

export type LegalDoc = { title: string; summary: string; updated: string; sections: { heading: string; body: string[] }[] };

const UPDATED = "6 October 2026";

export const legalDocs: Record<string, LegalDoc> = {
  terms: {
    title: "Terms of Service",
    updated: UPDATED,
    summary: "The rules for using Wealthora Bet, including who can play, your wallet, placing bets, how bets are settled, and withdrawals.",
    sections: [
      {
        heading: "1. Who we are and what we do",
        body: [
          "Wealthora Bet is an online betting platform. Members can hold a wallet balance, place bets on sports fixtures at the odds shown, and withdraw their balance.",
          "Betting is entertainment, not a way to earn an income or to invest. Nothing on the platform is financial advice.",
        ],
      },
      {
        heading: "2. Who can open an account",
        body: [
          "You must be at least 18 years old, and old enough to bet legally where you live. Betting by anyone under 18 is prohibited. We may ask for proof of age and identity at any time and may suspend the account until we receive it.",
          "You must give accurate information, keep your login details secret, and tell us immediately if you suspect someone else has used your account. You are responsible for activity on your account.",
          "One person may hold one account. Duplicate, shared or automated accounts may be closed and their bets cancelled.",
          "You may not use Wealthora Bet where online betting is not lawful, or if you have asked to be excluded from betting.",
        ],
      },
      {
        heading: "3. Your wallet",
        body: [
          "Your Funding wallet holds money you deposit and money you win. Your Reward wallet holds bonuses and referral rewards and is kept separate. Every movement is recorded in a ledger you can see under Transactions.",
          "Deposits are credited only after the payment is confirmed. We do not offer credit. You can bet only with money already in your wallet.",
          "From time to time the platform may offer a demo balance of play money for practice. Demo money has no cash value and cannot be deposited, withdrawn or exchanged.",
        ],
      },
      {
        heading: "4. Placing a bet",
        body: [
          "A bet is placed when we confirm it and show you a bet reference. The odds are fixed at that moment, and your stake is taken from your wallet straight away. A placed bet cannot be cancelled or changed by you.",
          "Odds can change at any time before your bet is confirmed. If the odds change while you are choosing, we will show you the new odds and ask you to confirm again.",
          "Betting on a fixture closes at its scheduled start time, or earlier if we stop betting on it. Minimum and maximum stakes, the maximum number of picks, and the maximum payout for a single bet are shown on the bet slip and may change.",
          "An accumulator wins only if every pick in it wins. You can have one pick per fixture in a bet.",
        ],
      },
      {
        heading: "5. How bets are settled",
        body: [
          "Bets are settled on the official result at the end of normal time unless the market says otherwise. Winnings, including your stake, are paid into your Funding wallet when the fixture is settled.",
          "If a fixture is postponed, abandoned or cancelled, picks on it are made void. A single bet is refunded. In an accumulator the void pick is removed and the bet continues on the remaining picks at their odds.",
          "If we make an obvious error, for example odds that are clearly wrong or a fixture offered after it has started, we may void the affected bets and return the stakes.",
        ],
      },
      {
        heading: "6. Withdrawals",
        body: [
          "You can request a withdrawal of your Funding wallet balance once your identity has been verified. Withdrawals are reviewed before they are paid and are sent only to an account in your own name.",
          "We may delay or refuse a withdrawal while we check for fraud, error, or a breach of these terms.",
        ],
      },
      {
        heading: "7. Fair play",
        body: [
          "You must not cheat, collude with others, use inside information, exploit errors, or try to manipulate the outcome of an event. We may void bets, withhold winnings and close accounts where we reasonably believe this has happened, and report it to the authorities.",
        ],
      },
      {
        heading: "8. Safer gambling",
        body: [
          "Bet only what you can afford to lose. If betting stops being fun, stop. You can ask us at any time to pause or close your account. See our Responsible Gambling page for help.",
        ],
      },
      {
        heading: "9. Changes to these terms",
        body: ["We may update these terms and will tell you about important changes. Bets are governed by the terms in force when they were placed."],
      },
    ],
  },

  privacy: {
    title: "Privacy Policy",
    updated: UPDATED,
    summary: "What personal information Wealthora Bet collects, why we collect it, and the choices you have.",
    sections: [
      {
        heading: "1. What we collect",
        body: [
          "Account details: your name, email address, phone number and password (stored only as a one-way hash).",
          "Identity checks: the type of ID you submit and the last four characters of its number, plus the result of the check.",
          "Activity: deposits, withdrawals, bets and their results, rewards, support messages, and security records such as sign-in times and IP addresses.",
        ],
      },
      {
        heading: "2. Why we use it",
        body: [
          "To run your account and wallet, take and settle your bets, and pay withdrawals.",
          "To confirm you are 18 or over and who you say you are, to prevent fraud and money laundering, and to meet our legal and licence obligations.",
          "To support safer gambling, for example by honouring a request to pause or close your account.",
          "To contact you about your account. We send marketing only where you have agreed to it, and you can opt out at any time.",
        ],
      },
      {
        heading: "3. Who we share it with",
        body: [
          "Payment providers that process your deposits and withdrawals, identity-verification providers, and service providers that host the platform for us.",
          "Regulators, law enforcement and sports integrity bodies where the law or our licence requires it.",
          "We do not sell your personal information.",
        ],
      },
      {
        heading: "4. How long we keep it",
        body: ["We keep account, transaction and betting records for as long as your account is open and afterwards for the period the law requires."],
      },
      {
        heading: "5. Your rights under the Nigeria Data Protection Act",
        body: [
          "We handle your personal data in line with the Nigeria Data Protection Act 2023 (NDPA) and the General Application and Implementation Directive (GAID 2025) of the Nigeria Data Protection Commission (NDPC).",
          "You have the right to: access your data and get a copy of it; correct data that is wrong or incomplete; have your data deleted where we no longer need to keep it; object to, or ask us to restrict, how we use it (including marketing); withdraw your consent at any time, without affecting what was done before; and receive your data in a common format to move it to another service.",
          "To use any of these rights, contact our support team by email or WhatsApp (details below) from the email or phone number on your account. We reply within 30 days. Some records, such as transactions and identity checks, must be kept by law even after an account is closed, and we will tell you if that applies.",
        ],
      },
      {
        heading: "6. Complaints",
        body: [
          "If you are unhappy with how we handle your data, please tell us first so we can put it right. You also have the right to complain to the Nigeria Data Protection Commission (NDPC) at ndpc.gov.ng.",
        ],
      },
    ],
  },

  "risk-disclosure": {
    title: "Betting Risk Notice",
    updated: UPDATED,
    summary: "Betting involves a real risk of losing money. Please read this before you place a bet.",
    sections: [
      {
        heading: "1. You can lose your stake",
        body: [
          "Every bet can lose. When a bet loses, the whole stake is gone. Over time most people who bet lose more than they win.",
          "Odds show what a bet pays, not how likely it is to win. Accumulators pay more because they are much less likely to win.",
        ],
      },
      {
        heading: "2. Betting is not income",
        body: [
          "Betting is a form of entertainment. It is not an investment, a savings plan, or a way to pay debts or bills. Never bet with money you need for rent, food, school fees or other essentials, and never borrow to bet.",
        ],
      },
      {
        heading: "3. Keep control",
        body: [
          "Decide how much time and money you will spend before you start, and stop when you reach it. Do not chase losses. Do not bet when you are upset, tired, or have been drinking.",
          "If you are worried about your betting, see our Responsible Gambling page or contact support and ask us to pause or close your account.",
        ],
      },
    ],
  },

  "responsible-gambling": {
    title: "Responsible Gambling",
    updated: UPDATED,
    summary: "Betting should be fun. Here is how to stay in control, and what to do if it stops being fun.",
    sections: [
      {
        heading: "1. 18 and over only",
        body: [
          "You must be 18 or older to hold an account or place a bet. We check identity before paying withdrawals and may check at any other time. Accounts found to belong to anyone under 18 are closed.",
          "If you share a phone or computer with children, sign out after each visit and do not save your password on the device.",
        ],
      },
      {
        heading: "2. Staying in control",
        body: [
          "Set a budget before you start and treat it as the price of entertainment. Only bet what you can afford to lose.",
          "Set a time limit too, and take breaks. Winning and losing streaks both make it harder to stop.",
          "Never chase losses. Trying to win back what you lost usually leads to bigger losses.",
        ],
      },
      {
        heading: "3. Warning signs",
        body: [
          "Spending more money or time than you planned. Borrowing or selling things to bet. Hiding your betting from family or friends. Feeling anxious, guilty or irritable about betting. Missing work, school or family time because of it.",
          "If any of these sound familiar, it is time to take a break and talk to someone.",
        ],
      },
      {
        heading: "4. Taking a break or closing your account",
        body: [
          "You can do this yourself, at any time, under Safer Gambling in your dashboard. Set limits on how much you deposit, stake or lose. A lower limit applies at once; raising or removing a limit only takes effect after 24 hours.",
          "You can also take a time-out of 24 hours, 7 days or 30 days, or exclude yourself for 6 months, 1 year or 5 years. While a time-out or self-exclusion runs you cannot bet or deposit, and it cannot be shortened or cancelled by you or by us. You can still withdraw your money.",
          "You can also contact support and ask us to close your account for good.",
        ],
      },
      {
        heading: "5. Getting help",
        body: [
          "Talk to someone you trust, your doctor, or a counsellor. Free, confidential support for gambling problems is available in many countries, including helplines and online groups. Ask our support team and we will point you to one that serves your area.",
        ],
      },
    ],
  },

  "kyc-policy": {
    title: "Identity Verification (KYC) Policy",
    updated: UPDATED,
    summary: "Why we verify age and identity, what we ask for, and what happens to your information.",
    sections: [
      {
        heading: "1. Why we verify",
        body: [
          "To make sure every member is 18 or over, to protect accounts from fraud, and to meet anti-money-laundering rules that apply to betting operators.",
        ],
      },
      {
        heading: "2. What we ask for",
        body: [
          "Your date of birth and a valid government-issued ID. We store the type of ID and the last four characters of its number, not the full number.",
          "So that one ID cannot be used to open several accounts, we may also keep a scrambled fingerprint of the ID number. The fingerprint cannot be turned back into the number.",
          "We may ask for more information for larger deposits or withdrawals, or if something about the account looks unusual.",
        ],
      },
      {
        heading: "3. When verification is needed",
        body: [
          "Before any withdrawal is paid. We may also require it before you bet, before certain payment methods are available, or at any time the law requires.",
          "If you cannot be verified, or we find you are under 18, the account is closed. Deposits are returned as the law requires and winnings may be void.",
        ],
      },
      {
        heading: "4. The outcome",
        body: ["You will see your verification status in your profile. If we cannot approve a submission we will tell you why and what to send instead."],
      },
    ],
  },
};
