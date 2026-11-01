/**
 * Nigeria reference data and maths for the developer API (NUBAN Check and the Nigeria Data Pack). All public facts and public
 * formulas: nothing here comes from a paid feed, so it can be sold. Plain TypeScript with no imports, so scripts can run it too.
 */

/** Commercial, merchant and non-interest banks with a 3-digit CBN code. Fintechs (OPay, PalmPay, Moniepoint...) use longer codes and can't be checked by NUBAN maths. */
export const BANKS: { code: string; name: string }[] = [
  { code: "044", name: "Access Bank" }, { code: "023", name: "Citibank Nigeria" }, { code: "050", name: "Ecobank Nigeria" }, { code: "070", name: "Fidelity Bank" },
  { code: "011", name: "First Bank of Nigeria" }, { code: "214", name: "First City Monument Bank" }, { code: "103", name: "Globus Bank" }, { code: "058", name: "Guaranty Trust Bank" },
  { code: "301", name: "Jaiz Bank" }, { code: "082", name: "Keystone Bank" }, { code: "303", name: "Lotus Bank" }, { code: "104", name: "Parallex Bank" },
  { code: "076", name: "Polaris Bank" }, { code: "105", name: "PremiumTrust Bank" }, { code: "101", name: "Providus Bank" }, { code: "221", name: "Stanbic IBTC Bank" },
  { code: "068", name: "Standard Chartered Bank" }, { code: "232", name: "Sterling Bank" }, { code: "100", name: "SunTrust Bank" }, { code: "302", name: "TAJBank" },
  { code: "102", name: "Titan Trust Bank" }, { code: "032", name: "Union Bank of Nigeria" }, { code: "033", name: "United Bank for Africa" }, { code: "215", name: "Unity Bank" },
  { code: "035", name: "Wema Bank" }, { code: "057", name: "Zenith Bank" },
];

/** The CBN check digit for a 3-digit bank code + 9-digit serial. */
export function nubanCheckDigit(bank: string, serial: string): number {
  const weights = [3, 7, 3, 3, 7, 3, 3, 7, 3, 3, 7, 3];
  const sum = [...`${bank}${serial}`].reduce((a, d, i) => a + Number(d) * weights[i]!, 0);
  return (10 - (sum % 10)) % 10;
}

const bankOf = (q: string) => {
  const s = q.trim().toLowerCase();
  return BANKS.find((b) => b.code === s.padStart(3, "0") || b.name.toLowerCase() === s) ?? null;
};

/**
 * Is this a well-formed account number for this bank? Without a bank: the banks it could belong to (about 1 in 10 pass by chance,
 * so a match never proves the account exists or names its owner; only the bank can confirm that).
 */
export function checkNuban(account: string, bank?: string | null) {
  const a = account.replace(/[\s-]/g, "");
  if (!/^\d{10}$/.test(a)) return { account: a, wellFormed: false, reason: "A NUBAN account number has exactly 10 digits." };
  const ok = (code: string) => nubanCheckDigit(code, a.slice(0, 9)) === Number(a[9]);
  if (bank) {
    const b = bankOf(bank);
    if (!b) return { account: a, wellFormed: false, reason: "Unknown bank. See GET /api/v1/nigeria/banks; fintech wallets can't be checked this way." };
    return { account: a, bank: b, valid: ok(b.code), wellFormed: true };
  }
  return { account: a, wellFormed: true, possibleBanks: BANKS.filter((b) => ok(b.code)) };
}

const ZONES = { NC: "North Central", NE: "North East", NW: "North West", SE: "South East", SS: "South South", SW: "South West" } as const;
type Zone = keyof typeof ZONES;
const state = (name: string, capital: string, zone: Zone, lgas: string) => ({ name, capital, zone: ZONES[zone], lgas: lgas.split(",") });

/** The 36 states and the FCT with their 774 local government areas. */
export const STATES = [
  state("Abia", "Umuahia", "SE", "Aba North,Aba South,Arochukwu,Bende,Ikwuano,Isiala Ngwa North,Isiala Ngwa South,Isuikwuato,Obi Ngwa,Ohafia,Osisioma,Ugwunagbo,Ukwa East,Ukwa West,Umuahia North,Umuahia South,Umu Nneochi"),
  state("Adamawa", "Yola", "NE", "Demsa,Fufore,Ganye,Gayuk,Gombi,Grie,Hong,Jada,Lamurde,Madagali,Maiha,Mayo Belwa,Michika,Mubi North,Mubi South,Numan,Shelleng,Song,Toungo,Yola North,Yola South"),
  state("Akwa Ibom", "Uyo", "SS", "Abak,Eastern Obolo,Eket,Esit Eket,Essien Udim,Etim Ekpo,Etinan,Ibeno,Ibesikpo Asutan,Ibiono-Ibom,Ika,Ikono,Ikot Abasi,Ikot Ekpene,Ini,Itu,Mbo,Mkpat-Enin,Nsit-Atai,Nsit-Ibom,Nsit-Ubium,Obot Akara,Okobo,Onna,Oron,Oruk Anam,Udung-Uko,Ukanafun,Uruan,Urue-Offong/Oruko,Uyo"),
  state("Anambra", "Awka", "SE", "Aguata,Anambra East,Anambra West,Anaocha,Awka North,Awka South,Ayamelum,Dunukofia,Ekwusigo,Idemili North,Idemili South,Ihiala,Njikoka,Nnewi North,Nnewi South,Ogbaru,Onitsha North,Onitsha South,Orumba North,Orumba South,Oyi"),
  state("Bauchi", "Bauchi", "NE", "Alkaleri,Bauchi,Bogoro,Damban,Darazo,Dass,Gamawa,Ganjuwa,Giade,Itas/Gadau,Jama'are,Katagum,Kirfi,Misau,Ningi,Shira,Tafawa Balewa,Toro,Warji,Zaki"),
  state("Bayelsa", "Yenagoa", "SS", "Brass,Ekeremor,Kolokuma/Opokuma,Nembe,Ogbia,Sagbama,Southern Ijaw,Yenagoa"),
  state("Benue", "Makurdi", "NC", "Ado,Agatu,Apa,Buruku,Gboko,Guma,Gwer East,Gwer West,Katsina-Ala,Konshisha,Kwande,Logo,Makurdi,Obi,Ogbadibo,Ohimini,Oju,Okpokwu,Otukpo,Tarka,Ukum,Ushongo,Vandeikya"),
  state("Borno", "Maiduguri", "NE", "Abadam,Askira/Uba,Bama,Bayo,Biu,Chibok,Damboa,Dikwa,Gubio,Guzamala,Gwoza,Hawul,Jere,Kaga,Kala/Balge,Konduga,Kukawa,Kwaya Kusar,Mafa,Magumeri,Maiduguri,Marte,Mobbar,Monguno,Ngala,Nganzai,Shani"),
  state("Cross River", "Calabar", "SS", "Abi,Akamkpa,Akpabuyo,Bakassi,Bekwarra,Biase,Boki,Calabar Municipal,Calabar South,Etung,Ikom,Obanliku,Obubra,Obudu,Odukpani,Ogoja,Yakuur,Yala"),
  state("Delta", "Asaba", "SS", "Aniocha North,Aniocha South,Bomadi,Burutu,Ethiope East,Ethiope West,Ika North East,Ika South,Isoko North,Isoko South,Ndokwa East,Ndokwa West,Okpe,Oshimili North,Oshimili South,Patani,Sapele,Udu,Ughelli North,Ughelli South,Ukwuani,Uvwie,Warri North,Warri South,Warri South West"),
  state("Ebonyi", "Abakaliki", "SE", "Abakaliki,Afikpo North,Afikpo South,Ebonyi,Ezza North,Ezza South,Ikwo,Ishielu,Ivo,Izzi,Ohaozara,Ohaukwu,Onicha"),
  state("Edo", "Benin City", "SS", "Akoko-Edo,Egor,Esan Central,Esan North-East,Esan South-East,Esan West,Etsako Central,Etsako East,Etsako West,Igueben,Ikpoba Okha,Oredo,Orhionmwon,Ovia North-East,Ovia South-West,Owan East,Owan West,Uhunmwonde"),
  state("Ekiti", "Ado Ekiti", "SW", "Ado Ekiti,Efon,Ekiti East,Ekiti South-West,Ekiti West,Emure,Gbonyin,Ido Osi,Ijero,Ikere,Ikole,Ilejemeje,Irepodun/Ifelodun,Ise/Orun,Moba,Oye"),
  state("Enugu", "Enugu", "SE", "Aninri,Awgu,Enugu East,Enugu North,Enugu South,Ezeagu,Igbo Etiti,Igbo Eze North,Igbo Eze South,Isi Uzo,Nkanu East,Nkanu West,Nsukka,Oji River,Udenu,Udi,Uzo Uwani"),
  state("FCT", "Abuja", "NC", "Abaji,Abuja Municipal,Bwari,Gwagwalada,Kuje,Kwali"),
  state("Gombe", "Gombe", "NE", "Akko,Balanga,Billiri,Dukku,Funakaye,Gombe,Kaltungo,Kwami,Nafada,Shongom,Yamaltu/Deba"),
  state("Imo", "Owerri", "SE", "Aboh Mbaise,Ahiazu Mbaise,Ehime Mbano,Ezinihitte,Ideato North,Ideato South,Ihitte/Uboma,Ikeduru,Isiala Mbano,Isu,Mbaitoli,Ngor Okpala,Njaba,Nkwerre,Nwangele,Obowo,Oguta,Ohaji/Egbema,Okigwe,Onuimo,Orlu,Orsu,Oru East,Oru West,Owerri Municipal,Owerri North,Owerri West"),
  state("Jigawa", "Dutse", "NW", "Auyo,Babura,Biriniwa,Birnin Kudu,Buji,Dutse,Gagarawa,Garki,Gumel,Guri,Gwaram,Gwiwa,Hadejia,Jahun,Kafin Hausa,Kaugama,Kazaure,Kiri Kasama,Kiyawa,Maigatari,Malam Madori,Miga,Ringim,Roni,Sule Tankarkar,Taura,Yankwashi"),
  state("Kaduna", "Kaduna", "NW", "Birnin Gwari,Chikun,Giwa,Igabi,Ikara,Jaba,Jema'a,Kachia,Kaduna North,Kaduna South,Kagarko,Kajuru,Kaura,Kauru,Kubau,Kudan,Lere,Makarfi,Sabon Gari,Sanga,Soba,Zangon Kataf,Zaria"),
  state("Kano", "Kano", "NW", "Ajingi,Albasu,Bagwai,Bebeji,Bichi,Bunkure,Dala,Dambatta,Dawakin Kudu,Dawakin Tofa,Doguwa,Fagge,Gabasawa,Garko,Garun Mallam,Gaya,Gezawa,Gwale,Gwarzo,Kabo,Kano Municipal,Karaye,Kibiya,Kiru,Kumbotso,Kunchi,Kura,Madobi,Makoda,Minjibir,Nasarawa,Rano,Rimin Gado,Rogo,Shanono,Sumaila,Takai,Tarauni,Tofa,Tsanyawa,Tudun Wada,Ungogo,Warawa,Wudil"),
  state("Katsina", "Katsina", "NW", "Bakori,Batagarawa,Batsari,Baure,Bindawa,Charanchi,Dandume,Danja,Dan Musa,Daura,Dutsi,Dutsin Ma,Faskari,Funtua,Ingawa,Jibia,Kafur,Kaita,Kankara,Kankia,Katsina,Kurfi,Kusada,Mai'Adua,Malumfashi,Mani,Mashi,Matazu,Musawa,Rimi,Sabuwa,Safana,Sandamu,Zango"),
  state("Kebbi", "Birnin Kebbi", "NW", "Aleiro,Arewa Dandi,Argungu,Augie,Bagudo,Birnin Kebbi,Bunza,Dandi,Fakai,Gwandu,Jega,Kalgo,Koko/Besse,Maiyama,Ngaski,Sakaba,Shanga,Suru,Wasagu/Danko,Yauri,Zuru"),
  state("Kogi", "Lokoja", "NC", "Adavi,Ajaokuta,Ankpa,Bassa,Dekina,Ibaji,Idah,Igalamela Odolu,Ijumu,Kabba/Bunu,Kogi,Lokoja,Mopa Muro,Ofu,Ogori/Magongo,Okehi,Okene,Olamaboro,Omala,Yagba East,Yagba West"),
  state("Kwara", "Ilorin", "NC", "Asa,Baruten,Edu,Ekiti,Ifelodun,Ilorin East,Ilorin South,Ilorin West,Irepodun,Isin,Kaiama,Moro,Offa,Oke Ero,Oyun,Pategi"),
  state("Lagos", "Ikeja", "SW", "Agege,Ajeromi-Ifelodun,Alimosho,Amuwo-Odofin,Apapa,Badagry,Epe,Eti Osa,Ibeju-Lekki,Ifako-Ijaiye,Ikeja,Ikorodu,Kosofe,Lagos Island,Lagos Mainland,Mushin,Ojo,Oshodi-Isolo,Shomolu,Surulere"),
  state("Nasarawa", "Lafia", "NC", "Akwanga,Awe,Doma,Karu,Keana,Keffi,Kokona,Lafia,Nasarawa,Nasarawa Egon,Obi,Toto,Wamba"),
  state("Niger", "Minna", "NC", "Agaie,Agwara,Bida,Borgu,Bosso,Chanchaga,Edati,Gbako,Gurara,Katcha,Kontagora,Lapai,Lavun,Magama,Mariga,Mashegu,Mokwa,Moya,Paikoro,Rafi,Rijau,Shiroro,Suleja,Tafa,Wushishi"),
  state("Ogun", "Abeokuta", "SW", "Abeokuta North,Abeokuta South,Ado-Odo/Ota,Egbado North,Egbado South,Ewekoro,Ifo,Ijebu East,Ijebu North,Ijebu North East,Ijebu Ode,Ikenne,Imeko Afon,Ipokia,Obafemi Owode,Odeda,Odogbolu,Ogun Waterside,Remo North,Shagamu"),
  state("Ondo", "Akure", "SW", "Akoko North-East,Akoko North-West,Akoko South-East,Akoko South-West,Akure North,Akure South,Ese Odo,Idanre,Ifedore,Ilaje,Ile Oluji/Okeigbo,Irele,Odigbo,Okitipupa,Ondo East,Ondo West,Ose,Owo"),
  state("Osun", "Osogbo", "SW", "Aiyedaade,Aiyedire,Atakunmosa East,Atakunmosa West,Boluwaduro,Boripe,Ede North,Ede South,Egbedore,Ejigbo,Ife Central,Ife East,Ife North,Ife South,Ifedayo,Ifelodun,Ila,Ilesa East,Ilesa West,Irepodun,Irewole,Isokan,Iwo,Obokun,Odo Otin,Ola Oluwa,Olorunda,Oriade,Orolu,Osogbo"),
  state("Oyo", "Ibadan", "SW", "Afijio,Akinyele,Atiba,Atisbo,Egbeda,Ibadan North,Ibadan North-East,Ibadan North-West,Ibadan South-East,Ibadan South-West,Ibarapa Central,Ibarapa East,Ibarapa North,Ido,Irepo,Iseyin,Itesiwaju,Iwajowa,Kajola,Lagelu,Ogbomosho North,Ogbomosho South,Ogo Oluwa,Olorunsogo,Oluyole,Ona Ara,Orelope,Ori Ire,Oyo East,Oyo West,Saki East,Saki West,Surulere"),
  state("Plateau", "Jos", "NC", "Barkin Ladi,Bassa,Bokkos,Jos East,Jos North,Jos South,Kanam,Kanke,Langtang North,Langtang South,Mangu,Mikang,Pankshin,Qua'an Pan,Riyom,Shendam,Wase"),
  state("Rivers", "Port Harcourt", "SS", "Abua/Odual,Ahoada East,Ahoada West,Akuku-Toru,Andoni,Asari-Toru,Bonny,Degema,Eleme,Emuoha,Etche,Gokana,Ikwerre,Khana,Obio/Akpor,Ogba/Egbema/Ndoni,Ogu/Bolo,Okrika,Omuma,Opobo/Nkoro,Oyigbo,Port Harcourt,Tai"),
  state("Sokoto", "Sokoto", "NW", "Binji,Bodinga,Dange Shuni,Gada,Goronyo,Gudu,Gwadabawa,Illela,Isa,Kebbe,Kware,Rabah,Sabon Birni,Shagari,Silame,Sokoto North,Sokoto South,Tambuwal,Tangaza,Tureta,Wamako,Wurno,Yabo"),
  state("Taraba", "Jalingo", "NE", "Ardo Kola,Bali,Donga,Gashaka,Gassol,Ibi,Jalingo,Karim Lamido,Kumi,Lau,Sardauna,Takum,Ussa,Wukari,Yorro,Zing"),
  state("Yobe", "Damaturu", "NE", "Bade,Bursari,Damaturu,Fika,Fune,Geidam,Gujba,Gulani,Jakusko,Karasuwa,Machina,Nangere,Nguru,Potiskum,Tarmuwa,Yunusari,Yusufari"),
  state("Zamfara", "Gusau", "NW", "Anka,Bakura,Birnin Magaji/Kiyaw,Bukkuyum,Bungudu,Gummi,Gusau,Kaura Namoda,Maradun,Maru,Shinkafi,Talata Mafara,Tsafe,Zurmi"),
];

export const stateOf = (name: string) => {
  const s = name.trim().toLowerCase().replace(/ state$/, "");
  return STATES.find((x) => x.name.toLowerCase() === s || (s === "abuja" && x.name === "FCT")) ?? null;
};

/** Easter Sunday (Gregorian), as "YYYY-MM-DD". */
function easter(y: number): number {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(y, month - 1, day);
}

/** Nigerian public holidays that can be worked out in advance. Eid and Id el Maulud follow the moon and are announced by the Federal Government, so they aren't listed. */
export function holidays(year: number) {
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const e = easter(year), DAY = 86_400_000;
  const fixed: [string, string][] = [["01-01", "New Year's Day"], ["05-01", "Workers' Day"], ["06-12", "Democracy Day"], ["10-01", "Independence Day"], ["12-25", "Christmas Day"], ["12-26", "Boxing Day"]];
  return [...fixed.map(([d, name]) => ({ date: `${year}-${d}`, name })), { date: iso(e - 2 * DAY), name: "Good Friday" }, { date: iso(e + DAY), name: "Easter Monday" }].sort((a, b) => a.date.localeCompare(b.date));
}

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = ["", " thousand", " million", " billion", " trillion"];
function under1000(n: number): string {
  const rest = n % 100, r = rest < 20 ? ONES[rest]! : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${ONES[rest % 10]}` : ""}`;
  return n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred${r ? ` and ${r}` : ""}` : r;
}
function whole(n: number): string {
  if (n === 0) return "zero";
  const parts: string[] = [];
  for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) {
    const g = n % 1000;
    if (g) parts.unshift(`${under1000(g)}${SCALES[i]}`);
  }
  // "one thousand and five", as written on cheques: a last group under 100 joins with "and".
  const last = parts[parts.length - 1]!;
  return parts.length > 1 && !last.includes("hundred") && !SCALES.slice(1).some((s) => last.endsWith(s)) ? `${parts.slice(0, -1).join(", ")} and ${last}` : parts.join(", ");
}

/** A naira amount in words, for cheques and receipts: 1250.5 → "one thousand, two hundred and fifty naira, fifty kobo". */
export function nairaInWords(amount: number): string | null {
  if (!Number.isFinite(amount) || amount < 0 || amount >= 1e15) return null;
  const kobo = Math.round(amount * 100), n = Math.floor(kobo / 100), k = kobo % 100;
  return `${whole(n)} naira${k ? `, ${whole(k)} kobo` : ""}`;
}
