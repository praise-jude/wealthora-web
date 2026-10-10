/**
 * Member menu labels (sidebar, bottom tabs and the "More" drawer) in every site language, by menu slug. English is the source.
 * Drafted by machine like the other translations: names of games and products stay in English, as players know them.
 */
import type { Lang } from "./index";

type Menu = Record<string, string>;

const en: Menu = {
  group: "Group Tickets", assistant: "Ask Wealthora", savings: "Win & Save", "": "Dashboard", home: "Home", sports: "Sports", virtual: "Virtual Football", games: "Games", bets: "My Bets", leaderboard: "Leaderboard", ambassador: "Ambassador", developer: "Developer API", battle: "Tipster Battle", tips: "AI Tips", fantasy: "Fantasy 5", bills: "Airtime & Bills", coins: "Wealth Coins", duels: "Challenge a Friend", specials: "Specials", predict: "Predict & Win",
  missions: "Missions", vip: "VIP Club", tipsters: "Tipsters", stats: "My stats", wallet: "Wallet", rewards: "Rewards", referrals: "Referrals", agent: "Agent Portal",
  "read-and-earn": "Read & Earn", transactions: "Transactions", notifications: "Notifications", support: "Support", limits: "Safer Gambling", profile: "Profile",
  settings: "Settings", more: "More",
};

const pcm: Menu = {
  group: "Group Ticket", assistant: "Ask Wealthora", savings: "Win & Save", "": "Dashboard", home: "Home", sports: "Sports", virtual: "Virtual Football", games: "Games", bets: "My Bets", leaderboard: "Leaderboard", ambassador: "Ambassador", developer: "Developer API", battle: "Tipster Battle", tips: "AI Tips", fantasy: "Fantasy 5", bills: "Airtime & Bills", coins: "Wealth Coins", duels: "Challenge Your Paddy", specials: "Specials", predict: "Predict & Win",
  missions: "Missions", vip: "VIP Club", tipsters: "Tipsters", stats: "My stats", wallet: "Wallet", rewards: "Rewards", referrals: "Bring Your Padi", agent: "Agent Portal",
  "read-and-earn": "Read & Earn", transactions: "Money Wey Don Move", notifications: "Notifications", support: "Help", limits: "Play Safe", profile: "My Profile",
  settings: "Settings", more: "More",
};

const yo: Menu = {
  group: "Tẹ́tẹ́ Àjọ", assistant: "Bi Wealthora", savings: "Jẹ Kí O Fipamọ́", "": "Ojú-ìwé Àkọ́kọ́", home: "Ilé", sports: "Eré Ìdárayá", virtual: "Bọ́ọ̀lù Fífojúinú", games: "Àwọn Eré", bets: "Àwọn Tẹ́tẹ́ Mi", leaderboard: "Àwọn Olùborí", ambassador: "Aṣojú", developer: "Developer API", battle: "Tipster Battle", tips: "AI Tips", fantasy: "Fantasy 5", bills: "Káàdì Ìpè àti Owó Iná", coins: "Owó Wealth", duels: "Pe Ọ̀rẹ́ Níjà", specials: "Àwọn Àkànṣe", predict: "Sọtẹ́lẹ̀ Kí O Gba",
  missions: "Iṣẹ́ Ojoojúmọ́", vip: "Ẹgbẹ́ VIP", tipsters: "Àwọn Olùmọ̀ràn", stats: "Ìṣirò Mi", wallet: "Àpò Owó", rewards: "Ẹ̀bùn", referrals: "Pe Ọ̀rẹ́", agent: "Ojú-ìwé Aṣojú",
  "read-and-earn": "Kà Kí O Jèrè", transactions: "Ìṣòwò", notifications: "Ìfitónilétí", support: "Ìrànlọ́wọ́", limits: "Tẹ́tẹ́ Láìléwu", profile: "Àlàyé Mi",
  settings: "Ètò", more: "Síwájú Sí",
};

const ha: Menu = {
  group: "Caca ta Rukuni", assistant: "Tambayi Wealthora", savings: "Ci ka Ajiye", "": "Babban Shafi", home: "Gida", sports: "Wasanni", virtual: "Kwallon Kafa ta Kwamfuta", games: "Wasannin Caca", bets: "Caca Na", leaderboard: "Jadawalin Gwarzaye", ambassador: "Jakadan", developer: "Developer API", battle: "Tipster Battle", tips: "AI Tips", fantasy: "Fantasy 5", bills: "Katin Waya da Kudin Wuta", coins: "Tsabar Wealth", duels: "Kalubalanci Aboki", specials: "Na Musamman", predict: "Hasashe ka Ci",
  missions: "Ayyukan Yau", vip: "Kungiyar VIP", tipsters: "Masu Shawara", stats: "Kididdigata", wallet: "Jaka", rewards: "Kyaututtuka", referrals: "Gayyaci Abokai", agent: "Shafin Wakili",
  "read-and-earn": "Karanta ka Samu", transactions: "Ma'amaloli", notifications: "Sanarwa", support: "Taimako", limits: "Caca Lafiya", profile: "Bayanina",
  settings: "Saituna", more: "Kari",
};

const ig: Menu = {
  group: "Nzọ Otu", assistant: "Jụọ Wealthora", savings: "Merie Chekwaa", "": "Isi Ibe", home: "Ụlọ", sports: "Egwuregwu", virtual: "Bọọlụ Kọmputa", games: "Egwuregwu Ego", bets: "Nzọ M", leaderboard: "Ndị Mmeri", ambassador: "Onye Nnọchite", developer: "Developer API", battle: "Tipster Battle", tips: "AI Tips", fantasy: "Fantasy 5", bills: "Kaadị Ekwentị na Ụgwọ", coins: "Mkpụrụ Ego Wealth", duels: "Maa Enyi Aka", specials: "Ndị Pụrụ Iche", predict: "Buo Amụma Merie",
  missions: "Ọrụ Ụbọchị", vip: "Otu VIP", tipsters: "Ndị Ndụmọdụ", stats: "Ọnụ Ọgụgụ M", wallet: "Akpa Ego", rewards: "Onyinye", referrals: "Kpọọ Enyi", agent: "Ibe Onye Nnọchi",
  "read-and-earn": "Gụọ Nweta", transactions: "Azụmahịa", notifications: "Ọkwa", support: "Enyemaka", limits: "Nzọ N'enweghị Ihe Ize Ndụ", profile: "Profaịlụ M",
  settings: "Ntọala", more: "Ndị Ọzọ",
};

const MENUS: Record<Lang, Menu> = { en, pcm, yo, ha, ig };
export const menuFor = (lang: Lang): Menu => ({ ...en, ...MENUS[lang] });
