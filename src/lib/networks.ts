/**
 * Nigerian mobile network from a phone number's prefix (sold as the Phone Lookup API, and used to pre-pick the network when
 * buying airtime). Prefix tables as allocated by the NCC. A number that was ported to another network (MNP) keeps its old prefix,
 * so the answer is "the network this prefix belongs to", which is right for the vast majority of numbers.
 * Plain TypeScript, no imports.
 */
export type Network = "MTN" | "Glo" | "Airtel" | "9mobile";

const PREFIXES: Record<Network, string[]> = {
  MTN: ["0703", "0704", "0706", "0707", "0803", "0806", "0810", "0813", "0814", "0816", "0903", "0906", "0913", "0916", "07025", "07026"],
  Glo: ["0705", "0805", "0807", "0811", "0815", "0905", "0915"],
  Airtel: ["0701", "0708", "0802", "0808", "0812", "0901", "0902", "0904", "0907", "0911", "0912"],
  "9mobile": ["0809", "0817", "0818", "0908", "0909"],
};
/** Our airtime / data service ids for each network (see server/bills.ts). */
export const NETWORK_SERVICE: Record<Network, { airtime: string; data: string }> = {
  MTN: { airtime: "mtn", data: "mtn-data" },
  Glo: { airtime: "glo", data: "glo-data" },
  Airtel: { airtime: "airtel", data: "airtel-data" },
  "9mobile": { airtime: "etisalat", data: "etisalat-data" },
};

export type Lookup = { input: string; valid: boolean; local: string | null; international: string | null; network: Network | null; prefix: string | null };

/** "08031234567", "+2348031234567" or "2348031234567" → network. */
export function lookupNetwork(raw: string): Lookup {
  const input = String(raw ?? "").slice(0, 30);
  let d = input.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("234") && d.length === 13) d = `0${d.slice(3)}`;
  if (!/^0[789][01]\d{8}$/.test(d)) return { input, valid: false, local: null, international: null, network: null, prefix: null };
  // Longest prefix first (07025 before 0702).
  for (const len of [5, 4]) {
    const p = d.slice(0, len);
    for (const [net, list] of Object.entries(PREFIXES) as [Network, string[]][]) if (list.includes(p)) return { input, valid: true, local: d, international: `234${d.slice(1)}`, network: net, prefix: p };
  }
  return { input, valid: true, local: d, international: `234${d.slice(1)}`, network: null, prefix: d.slice(0, 4) };
}
