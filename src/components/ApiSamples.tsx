import { formatMoney } from "@/lib/format";
import { productOf, type ProductKey } from "@/lib/api";

const out = "m-0 overflow-x-auto whitespace-pre rounded-lg bg-black p-3 text-[11px] leading-relaxed text-green-300";

/** The cheapest plan of a product, for the card. */
const from = (k: ProductKey) => formatMoney(Math.min(...(productOf(k)?.plans ?? []).map((p) => p.price)) / 100);

/** A small card showing what a product really gives back. Pictures: made by the real code with made-up names (public/images/api-samples). */
function Card({ k, children }: { k: ProductKey; children: React.ReactNode }) {
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-card p-4 text-ink">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="m-0 text-base font-extrabold">{productOf(k)?.name}</h3>
        <span className="text-xs font-bold text-muted">from {from(k)} / 30 days</span>
      </div>
      {children}
      <span className="mt-auto text-[11px] font-bold uppercase tracking-wide text-muted">Sample</span>
    </article>
  );
}

/** Samples of the Nigeria-business APIs, on the home advert, the docs and Dashboard → Developer API. */
export function ApiSamples() {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-3">
      <Card k="pictures">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/api-samples/picture.png" alt="Sample betting picture with three picks, one won and one lost" width={1200} height={630} loading="lazy" className="h-auto w-full rounded-lg" />
      </Card>
      <Card k="receipts">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/api-samples/receipt.png" alt="Sample invoice with items, discount, tax and total" width={1000} height={1046} loading="lazy" className="h-[180px] w-full rounded-lg border border-line object-cover object-top" />
      </Card>
      <Card k="nuban">
        <pre className={out}>{`GET /api/v1/nuban/check
  ?account=0000014579&bank=011

{ "account": "0000014579",
  "bank": { "code": "011",
    "name": "First Bank of Nigeria" },
  "valid": true, "wellFormed": true }`}</pre>
      </Card>
      <Card k="ngdata">
        <pre className={out}>{`GET /api/v1/nigeria/words
  ?amount=1250.50

{ "amount": 1250.5,
  "words": "one thousand, two hundred
    and fifty naira, fifty kobo" }`}</pre>
      </Card>
    </div>
  );
}
