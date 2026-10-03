/**
 * Legal documents. DRAFT TEXT written for this build. Have it reviewed and approved by a
 * qualified lawyer in each country you operate in before launch.
 */

export type LegalDoc = { title: string; summary: string; updated: string; sections: { heading: string; body: string[] }[] };

const UPDATED = "2 October 2026";

export const legalDocs: Record<string, LegalDoc> = {
  terms: {
    title: "Terms of Service",
    updated: UPDATED,
    summary: "The rules for using Wealthora, including account eligibility, wallets, rewards, investments and withdrawals.",
    sections: [
      {
        heading: "1. Who we are and what we do",
        body: [
          "Wealthora provides a digital platform that lets eligible users hold separate wallet balances, earn promotional and referral rewards, and buy units in property offerings presented on the platform.",
          "Wealthora is not a bank and is not a regulated investment adviser unless we expressly state otherwise for a specific product. Nothing on the platform is personal financial advice.",
        ],
      },
      {
        heading: "2. Eligibility and your account",
        body: [
          "You must be at least 18 years old and legally able to enter into a binding contract in your country of residence.",
          "You must give accurate information, keep your login details secret, and tell us immediately if you suspect unauthorised access. You are responsible for activity on your account.",
          "One person may hold one account. Duplicate, shared or automated accounts may be suspended.",
        ],
      },
      {
        heading: "3. Verification (KYC)",
        body: [
          "We must verify your identity before you can invest or withdraw. We may ask for further documents at any time and may restrict your account until verification is complete. See our KYC Policy.",
        ],
      },
      {
        heading: "4. Wallets",
        body: [
          "Your Funding Wallet, Reward Wallet and Investment Ledger are kept separate. Rewards are never mixed with your funding or investment balances.",
          "Balances are derived from ledger entries. Deposits are credited only after the payment is confirmed by our payment partner. We may reverse credits made in error.",
        ],
      },
      {
        heading: "5. Rewards",
        body: [
          "Referral rewards are paid only after the person you referred verifies and completes a qualifying action. Self-referrals, duplicate accounts and manipulated activity are not eligible and may lead to forfeiture.",
          "Read & Earn rewards require genuine reading, measured by time and scroll completion, and are subject to daily limits. Promotional rewards follow the eligibility and expiry dates stated for each campaign.",
        ],
      },
      {
        heading: "6. Investments",
        body: [
          "Each property offering has its own terms, which you must read before buying units. Projected or target returns are estimates, not guarantees. You may lose some or all of the money you invest. See our Risk Disclosure.",
        ],
      },
      {
        heading: "7. Withdrawals",
        body: [
          "Withdrawals are reviewed before payout. Funds are held from your Funding Wallet while a request is reviewed and are returned in full if it is rejected. Large withdrawals require approval by two members of our team.",
          "We may delay or refuse a withdrawal where required by law, to prevent fraud, or while we complete verification.",
        ],
      },
      {
        heading: "8. Suspension and closure",
        body: ["We may suspend or close accounts that breach these terms, present a fraud or compliance risk, or where required by law. You may close your account at any time once outstanding transactions are settled."],
      },
      {
        heading: "9. Liability",
        body: [
          "To the extent permitted by law, we are not liable for indirect or consequential losses, or for losses caused by events outside our reasonable control. Nothing in these terms limits liability that cannot be limited by law.",
        ],
      },
      {
        heading: "10. Changes and contact",
        body: ["We may update these terms and will notify you of material changes. Continued use after the effective date means you accept the updated terms."],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    updated: UPDATED,
    summary: "How Wealthora collects, uses, stores and protects your personal data, including KYC documents.",
    sections: [
      {
        heading: "1. Data we collect",
        body: [
          "Account data: name, email, password (stored only as a one-way hash), referral relationships.",
          "Verification data: ID type and identifying details needed for KYC. We store only the minimum needed; full document checks are handled by our verification partner.",
          "Financial data: wallet ledger entries, deposits, investments and withdrawal requests.",
          "Technical data: IP address, device and browser details, and security logs used to protect your account.",
        ],
      },
      {
        heading: "2. Why we use it",
        body: [
          "To provide the service, verify identity, prevent fraud and money laundering, meet legal and regulatory obligations, keep an audit trail of financial changes, and communicate with you about your account.",
        ],
      },
      {
        heading: "3. Sharing",
        body: [
          "We share data only with service providers acting for us (payment processors, verification partners, hosting and email providers), with authorities where the law requires, and with your consent. We do not sell personal data.",
        ],
      },
      {
        heading: "4. Retention",
        body: ["We keep financial and verification records for as long as the law requires (often several years after an account closes) and delete or anonymise other data when no longer needed."],
      },
      {
        heading: "5. Security",
        body: ["We use encryption in transit, hashed passwords, access controls by role, and an append-only audit log of financial and administrative actions."],
      },
      {
        heading: "6. Your rights",
        body: [
          "Depending on your country (for example under the Nigeria Data Protection Act or UK/EU GDPR), you may have rights to access, correct, delete or port your data, and to object to certain processing. Contact us to exercise them.",
        ],
      },
    ],
  },
  "risk-disclosure": {
    title: "Risk Disclosure",
    updated: UPDATED,
    summary:
      "Property and crypto-related investments carry risk, including loss of capital. Projected and target figures are estimates and not guaranteed. Past performance does not indicate future results. Availability depends on your country and verification status.",
    sections: [
      {
        heading: "Capital at risk",
        body: ["The value of property units can fall as well as rise. You may get back less than you invested, or nothing."],
      },
      {
        heading: "Projections are not guarantees",
        body: [
          "Target and projected returns shown on Wealthora, including the projected bars in your portfolio chart, are estimates based on assumptions that may not hold. They are clearly marked and must not be relied on as a promise of future returns.",
        ],
      },
      {
        heading: "Liquidity",
        body: ["Property investments are illiquid. You may not be able to sell or exit before the end of an offering's stated period."],
      },
      {
        heading: "Currency and crypto risk",
        body: [
          "Exchange-rate movements between NGN, USD, GBP and EUR can affect the value of your holdings. Crypto deposits (BTC, ETH, USDT, USDC) are subject to price volatility, network fees and confirmation delays.",
        ],
      },
      {
        heading: "Platform and counterparty risk",
        body: ["Offerings depend on third parties such as developers, property managers and payment providers. Their failure can affect your investment."],
      },
      {
        heading: "Availability",
        body: ["Products are available only where permitted and only to users who have completed the required verification."],
      },
    ],
  },
  "kyc-policy": {
    title: "KYC Policy",
    updated: UPDATED,
    summary: "Why and how we verify identity before investment and withdrawal, what documents we accept, and how long checks take.",
    sections: [
      {
        heading: "Why we verify",
        body: ["Know-Your-Customer checks are required by anti-money-laundering law and protect you from fraud and account takeover."],
      },
      {
        heading: "When verification is required",
        body: ["You can create an account and earn eligible rewards before verifying. Investing and withdrawals unlock only after your identity is verified."],
      },
      {
        heading: "Accepted documents",
        body: ["National Identification Number (NIN), Bank Verification Number (BVN), international passport, or driver's licence. We may ask for proof of address or source of funds for higher limits (Level 2)."],
      },
      {
        heading: "How long it takes",
        body: ["Most reviews finish within 24 hours. If we need more information, we'll tell you exactly what to provide."],
      },
      {
        heading: "Decisions",
        body: [
          "Every decision is made by an authorised reviewer, recorded with a reason in our audit log, and communicated to you. If your verification is not approved, you can resubmit.",
        ],
      },
    ],
  },
};
