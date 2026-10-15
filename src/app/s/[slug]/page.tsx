import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoreOrderForm } from "@/components/StoreOrderForm";
import { storeBySlug, storeCatalogue } from "@/server/vtustore";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await storeBySlug((await params).slug).catch(() => null);
  return s ? { title: `${s.brand}: airtime and data`, description: `Buy airtime and data from ${s.brand}.`, robots: { index: true } } : { title: "Store" };
}

/** A reseller's white-label airtime and data store (no Wealthora branding beyond the small "powered by" line). */
export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await storeBySlug(slug).catch(() => null);
  if (!store) notFound();
  const cat = store.open ? await storeCatalogue(store.markupPct).catch(() => ({ networks: [], data: {} })) : { networks: [], data: {} };
  return (
    <main className="min-h-dvh bg-gray-50 px-4 py-10 text-black">
      <div className="mx-auto flex max-w-md flex-col gap-5">
        <div className="flex flex-col gap-1 text-center">
          <h1 className="m-0 text-3xl font-extrabold">{store.brand}</h1>
          <p className="m-0 text-gray-600">Airtime and data for MTN, Glo, Airtel and 9mobile</p>
        </div>
        {store.open ? (
          <StoreOrderForm slug={store.slug} markupPct={store.markupPct} data={cat.data} bank={{ name: store.bankName, account: store.bankAccount, holder: store.accountName }} whatsapp={store.whatsapp} />
        ) : (
          <p className="m-0 rounded-2xl bg-white p-5 text-center">This store isn&apos;t taking orders right now. Please check back later.</p>
        )}
        <a href={`https://wa.me/${store.whatsapp}`} target="_blank" rel="noopener noreferrer" className="text-center text-sm font-semibold text-green-700">
          Questions? Chat on WhatsApp
        </a>
        <p className="m-0 text-center text-xs text-gray-400">Powered by Wealthora</p>
      </div>
    </main>
  );
}
