import { approx } from "@/server/displayCurrency";

/** Shows an amount in the visitor's local currency, e.g. "≈ £12.40". Renders nothing when it would repeat the amount or no rate exists. */
export async function Approx({ amount, from, className = "text-xs font-normal text-muted" }: { amount: number; from: string; className?: string }) {
  const text = await approx(amount, from);
  if (!text) return null;
  return (
    <span className={className} title="Approximate, at today's market rate. You are charged in the currency shown on the price.">
      {" "}
      {text}
    </span>
  );
}
