import type { Dict } from "./en";

/** Hausa. Machine-drafted: have a fluent speaker check it before relying on it. */
export const ha: Dict = {
  langName: "Hausa",
  nav: {
    tips: "AI Tips",
    app: "Sami manhaja",
    battle: "Tipster Battle",
    proof: "Tarihinmu",
    how: "Yadda yake aiki", matches: "Wasanni", bonuses: "Kyaututtuka", agent: "Zama wakili", responsibly: "Yi caca cikin hankali", check: "Duba Tikiti", help: "Taimako", signIn: "Shiga",
    createAccount: "Buɗe asusu", menu: "Menu", language: "Harshe",
  },
  hero: {
    title: "Goyi bayan ƙungiyarka. Bayyanannun odds, biya cikin sauri.",
    body: "Yi caca kan wasannin da kake bi da bet slip mai sauƙi, single da accumulator, kuma kuɗin nasararka zai shiga walat ɗinka kai tsaye.",
    cta: "Buɗe asusu", matches: "Duba wasannin yau", adult: "Daga shekara 18 kawai", locked: "Odds ba za su canza ba bayan ka yi caca", payBank: "Bank transfer ko crypto",
    payCard: "Kati, bank transfer ko crypto",
  },
  slides: {
    newHere: { tag: "SABO NE?", title: "Goyi bayan ƙungiyarka cikin mintuna", body: "Buɗe asusunka, saka kuɗi ka yi cacarka ta farko. Odds suna tsayawa da zarar ka yi caca.", cta: "Buɗe asusu" },
    boost: { tag: "ACCUMULATOR BOOST", title: "Har ƙarin kashi 25% kan ribar accumulator ɗinka", body: "Zaɓuɓɓuka 5 ko fiye a odds 1.20 zuwa sama. Yawan zaɓuɓɓuka, girman ƙarin, kuma yana nunawa a slip ɗinka kafin ka yi caca.", cta: "Gina accumulator" },
    cashOut: { tag: "CASH OUT", title: "Ka gani isa? Karɓi kuɗinka da wuri", body: "Kammala caca a buɗe kan adadin da aka bayar yayin da cacar kan wasanninta ke a buɗe.", cta: "Duba yadda yake aiki" },
    codes: { tag: "LAMBOBIN AJIYA", title: "Raba slip ɗinka da lamba ɗaya", body: "Mayar da zaɓuɓɓukanka zuwa lamba mai haruffa 6. Abokai za su iya saka zaɓuɓɓuka iri ɗaya a slip ɗinsu.", cta: "Fara yanzu" },
  },
  sportsTitle: "Zaɓi wasanka",
  tipsTitle: "Zaɓuɓɓukan yau",
  how: {
    title: "Yadda Wealthora Bet yake aiki",
    sub: "Matakai biyar daga yin rajista zuwa karɓar kuɗi.",
    steps: ["Buɗe asusunka", "Saka kuɗi a walat ɗinka", "Zaɓi wasanninka", "Yi cacarka", "Karɓi kuɗinka idan ka ci"],
  },
  matches: {
    title: "Wasanni masu zuwa",
    sub: "Odds na iya canzawa har sai an tabbatar da cacarka. Lokutan farawa lokacin Najeriya ne.",
    signUp: "Yi rajista don yin caca →",
    empty: "Ana ƙara sababbin wasanni. Ka dawo nan ba da jimawa ba.",
  },
  features: {
    title: "Komai a slip ɗaya",
    items: {
      odds: { title: "Bayyanannun odds", body: "Ka ga farashin kafin ka yi caca. Odds ɗinka za su tsaya da zarar an tabbatar da cacarka." },
      acca: { title: "Single da accumulator", body: "Goyi bayan sakamako ɗaya, ko haɗa wasanni har 10 a slip ɗaya don samun riba mafi girma." },
      markets: { title: "Ƙwallon ƙafa, kwando da tennis", body: "Sakamakon wasa, double chance, ƙwallaye, duka ƙungiyoyi su ci, handicap, ainihin sakamako da ƙari." },
      payout: { title: "Biya cikin sauri", body: "Kuɗin nasararka yana shiga walat ɗinka da zarar an tabbatar da sakamakon." },
      wallet: { title: "Walat ɗaya mai sauƙi", body: "Saka kuɗi ta bank transfer ko crypto. Kowace naira da ta shiga ko ta fita tana cikin bayananka." },
      withdraw: { title: "Cire kuɗin nasararka", body: "Nemi cire kuɗi zuwa asusun bankinka da zarar an tantance shaidarka." },
    },
  },
  rewards: {
    title: "Kyaututtuka masu bayyanannun ƙa'idoji",
    body: "Kyaututtuka da ladan gayyata suna cikin Reward wallet daban, don ka san wanne kyauta ne wanne kuma kuɗinka ne.",
    items: {
      welcome: { title: "Kyautar maraba", body: "Sababbin mambobi suna samun kyauta a Reward wallet ɗinsu. Akwai sharuɗɗa." },
      referral: { title: "Gayyaci aboki", body: "Raba lambarka ka sami lada idan abokinka ya tantance shaidarsa ya kuma saka kuɗi. Ba za ka iya gayyatar kanka ba." },
      promo: { title: "Tallace-tallace", body: "Tayi na ɗan lokaci masu bayyanannun ƙa'idoji da ranar ƙarewa." },
    },
  },
  security: {
    title: "Tsaro da adalci",
    items: {
      account: { title: "Tsaron asusu", body: "Shiga mai tsaro, ana kulle shi bayan an yi kuskure sau da yawa." },
      kyc: { title: "Tantance shekaru da shaida", body: "Daga shekara 18 kawai. Ana tantance shaida kafin a biya kowane cire kuɗi." },
      ledger: { title: "Cikakken bayani", body: "Kowane ajiya, caca, nasara da cire kuɗi yana da nasa bayanin." },
      payments: { title: "Biyan kuɗi da aka tabbatar", body: "Ana saka ajiya ne kawai bayan an tabbatar da biyan." },
      audit: { title: "Shawarwarin da aka rubuta", body: "Ana rubuta sakamako, biyan kuɗi da ayyukan masu gudanarwa." },
    },
  },
  faq: {
    title: "Tambayoyin da ake yawan yi",
    items: [
      { q: "Wa zai iya buɗe asusu?", a: "Duk wanda ya kai shekara 18 ko fiye, inda caca ta intanet ta halatta. Muna tantance shaida kafin mu biya cire kuɗi." },
      { q: "Yaushe odds ɗina suke tsayawa?", a: "Da zarar an tabbatar da cacarka. Idan odds sun canza yayin da kake zaɓi, za mu nuna maka sababbin odds tukuna." },
      { q: "Me zai faru idan an ɗage wasa?", a: "Zaɓuɓɓukan kan wasan za su soke. Za a mayar da kuɗin single bet, accumulator kuma zai ci gaba da sauran zaɓuɓɓukansa." },
      { q: "Ta yaya zan karɓi kuɗin nasarata?", a: "Ana biyan kuɗin nasara cikin walat ɗinka idan an kammala wasan. Sannan za ka iya neman cire kuɗi zuwa asusun bankinka." },
      { q: "Akwai iyaka kan yawan cacar da zan iya yi?", a: "Eh. Mafi ƙanƙanta da mafi girman kuɗin caca, da mafi girman biya, suna nunawa a bet slip ɗinka." },
    ],
    responsibleStrong: "Daga shekara 18 kawai. Don Allah ka yi caca cikin hankali.",
    responsibleBody: "Caca na iya zama jaraba kuma za ka iya rasa kuɗinka. Ka yi caca da abin da za ka iya rasawa kawai, kada ka bi asara, ka huta idan ba ta yi maka daɗi ba. Karanta shafinmu na",
    responsibleLink: "Responsible Gambling",
    responsibleAfter: "don samun taimako.",
  },
  cta: { title: "Ka shirya?", body: "Buɗe asusunka cikin mintuna ka yi cacarka ta farko. Daga shekara 18 kawai." },
  agent: {
    eyebrow: "WAKILAN WEALTHORA BET",
    title: "Gudanar da cibiyar Wealthora Bet a yankinka",
    body: "Kana da shago, kiosk ko mutanen da ke son ƙwallon ƙafa? Zama wakili ka sami kuɗi daga kowane abokin ciniki da ka yi wa hidima. Za ka sami wurin wakili naka don gudanar da komai daga wayarka.",
    apply: "Nemi zama wakili",
    signInApply: "Kana da asusu? Shiga don nema",
  },
  auth: {
    signInTitle: "Barka da dawowa", signInBody: "Shiga don yin caca da sarrafa walat ɗinka.",
    signUpTitle: "Shiga Wealthora Bet", signUpBody: "Buɗe asusunka cikin mintuna ka yi cacarka ta farko. Daga shekara 18 kawai.",
    fullName: "Cikakken suna", namePh: "Kamar yadda yake a katin shaidarka", email: "Imel", phone: "Lambar waya",
    phoneHelp: "Lambobin Najeriya suna aiki kamar yadda suke. A wajen Najeriya, fara da + da lambar ƙasarka (misali +44 7700 900123).",
    password: "Kalmar sirri", passwordHelp: "Aƙalla haruffa 10. Kada ka yi amfani da sunanka ko imel ɗinka.", forgot: "Ka manta kalmar sirri?",
    referral: "Lambar gayyata", optional: "(ba dole ba)",
    adultStrong: "Na kai shekara 18 ko fiye.", adultRest: "Na fahimci za a tantance shaidata da shekaruna kafin a biya kowane cire kuɗi.",
    termsA: "Na yarda da", terms: "Sharuɗɗa", termsAnd: "da", privacy: "Manufar Sirri", termsB: ", kuma na karanta", risk: "sanarwar haɗarin caca",
    wait: "Don Allah jira…", submitUp: "Buɗe asusu", submitIn: "Shiga",
    haveAccount: "Kana da asusu tuni?", newHere: "Sabo ne a Wealthora Bet?", createAnAccount: "Buɗe asusu",
  },
};
