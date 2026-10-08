import QRCode from "qrcode";
import { site } from "@/lib/site";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { BetRow, LegRow } from "@/server/betting";

const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);
const RESULT: Record<string, string> = { open: "Open", won: "WON", lost: "Lost", void: "Cancelled", cashed: "Cashed out", edited: "Replaced by an edited bet" };

/**
 * A printable bet receipt, shaped for 80 mm receipt printers as well as A4. Only this block prints (see globals.css,
 * [data-receipt]). The QR code links to the public ticket checker for this bet.
 */
export async function BetReceipt({ bet, legs, lines, footer }: { bet: BetRow & { $id: string }; legs: (LegRow & { $id: string })[]; lines: string[]; footer: string }) {
  // The QR opens the public ticket checker for this bet, so any phone camera can check it.
  const qr = await QRCode.toDataURL(`${site.url}/check?code=${bet.ref}`, { margin: 1, width: 160, errorCorrectionLevel: "M" });
  return (
    <article data-receipt className="mx-auto flex w-full max-w-[380px] flex-col gap-3 rounded-lg border border-line bg-white p-5 font-mono text-[13px] text-black print:max-w-[72mm] print:border-0 print:p-0">
      <header className="flex flex-col items-center gap-0.5 border-b border-dashed border-gray-400 pb-3 text-center">
        <span className="text-base font-extrabold tracking-widest">WEALTHORA BET</span>
        <span className="text-[11px]">www.wealthorabet.com</span>
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
        <span>{formatDateTime(bet.created_at)}</span>
        <span className="text-sm font-bold">{bet.ref}</span>
      </header>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {legs.map((l) => (
          <li key={l.$id} className="flex justify-between gap-3">
            <span className="min-w-0">
              {l.label}
              {l.status !== "open" && <span className="block text-[11px] uppercase">{l.status === "void" ? "cancelled" : l.status}</span>}
            </span>
            <span className="font-bold">{formatOdds(l.odds)}</span>
          </li>
        ))}
      </ul>
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1 border-t border-dashed border-gray-400 pt-3">
        <dt>{legs.length > 1 ? `Accumulator · ${legs.length} picks` : "Single"}</dt>
        <dd className="m-0" />
        <dt>Total odds</dt>
        <dd className="m-0 text-right font-bold">{formatOdds(bet.odds)}</dd>
        <dt>{bet.free_bet_id ? "Free bet" : "Stake"}</dt>
        <dd className="m-0 text-right font-bold">{money(bet.stake)}</dd>
        <dt>{bet.status === "open" ? "Pays if it wins" : "Paid"}</dt>
        <dd className="m-0 text-right font-bold">{money(bet.status === "open" ? bet.potential : (bet.payout ?? 0))}</dd>
        <dt>Result</dt>
        <dd className="m-0 text-right font-bold">{RESULT[bet.status] ?? bet.status}</dd>
      </dl>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt={`QR code to check ${bet.ref}`} width={120} height={120} className="mx-auto" />
      <p className="m-0 -mt-1 text-center text-[11px]">Scan or visit wealthorabet.com/check to check this ticket</p>
      <p className="m-0 border-t border-dashed border-gray-400 pt-3 text-center text-[11px] leading-relaxed">{footer} Cancelled matches are refunded or dropped from the bet. 18+ only. Bet responsibly.</p>
    </article>
  );
}
