"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { site } from "@/lib/site";
import { count, create, first, newId, nowIso, Q, update } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { initializeTransaction, paystackEnabled } from "@/server/paystack";
import { settleCardPayment } from "@/server/payments";
import { getSettings } from "@/server/settings";
import { rgDepositBlock } from "@/server/rg";


export type CardPayState = { error?: string } | undefined;

/** Start an online payment: record it, send the member to Paystack's secure checkout, credit only after Paystack confirms. */
export async function startCardPayment(_prev: CardPayState, form: FormData): Promise<CardPayState> {
  const user = await requireUser();
  if (!paystackEnabled()) return { error: "Online payments aren't available yet. Please use bank transfer or crypto." };
  const text = String(form.get("amount") ?? "").trim().replace(/,/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return { error: "Enter the amount in naira, for example 50000." };
  const naira = Number(text);
  const cfg = await getSettings();
  if (naira < cfg.cardMin || naira > cfg.cardMax) return { error: `You can pay between ${cfg.cardMin.toLocaleString("en-NG")} and ${cfg.cardMax.toLocaleString("en-NG")} naira at a time.` };

  // Limits and breaks the member set for themselves (Safer Gambling).
  const blocked = await rgDepositBlock(user.id, Math.round(naira * 100));
  if (blocked) return { error: blocked };

  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  if ((await count("card_payments", [Q.equal("user_id", user.id), Q.gt("created_at", hourAgo)])) >= 10) return { error: "Too many payment attempts. Please wait a little and try again." };

  const id = newId();
  const reference = `WLP-${randomBytes(8).toString("hex")}`;
  const amount = Math.round(naira * 100);
  await create("card_payments", id, { user_id: user.id, reference, amount, status: "pending", created_at: nowIso() });

  let url: string;
  try {
    const init = await initializeTransaction({ email: user.email, amountKobo: amount, reference, callbackUrl: `${site.url}/dashboard/wallet`, userId: user.id });
    url = init.authorization_url;
  } catch (e) {
    console.error("[paystack] initialize failed:", e instanceof Error ? e.message : e);
    await update("card_payments", id, { status: "failed" }).catch(() => {});
    return { error: "We couldn't start the payment. Nothing was charged. Please try again." };
  }
  redirect(url);
}

export type ConfirmResult = { state: "credited" | "pending" | "failed"; message: string };

/** Called when the member comes back from Paystack. Asks Paystack directly; the webhook may already have credited it. */
export async function confirmCardPayment(reference: string): Promise<ConfirmResult> {
  const user = await requireUser();
  if (!/^WLP-[a-f0-9]{16}$/.test(reference)) return { state: "failed", message: "Unknown payment." };
  const row = await first<{ user_id: string; status: string }>("card_payments", [Q.equal("reference", reference)]);
  if (!row || row.user_id !== user.id) return { state: "failed", message: "Unknown payment." };
  if (row.status === "success") return { state: "credited", message: "Payment received. Your Funding wallet has been credited." };
  try {
    const outcome = await settleCardPayment(reference);
    if (outcome === "credited" || outcome === "already_credited") return { state: "credited", message: "Payment received. Your Funding wallet has been credited." };
    if (outcome === "not_successful") return { state: "pending", message: "We haven't received confirmation of this payment yet. If you were charged, it will be credited automatically within a few minutes." };
    return { state: "failed", message: "We couldn't confirm this payment. If you were charged, contact support with your reference." };
  } catch (e) {
    console.error("[paystack] confirm failed:", e instanceof Error ? e.message : e);
    return { state: "pending", message: "We couldn't reach the payment provider just now. If you were charged, it will be credited automatically." };
  }
}
