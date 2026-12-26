import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { legalDocs } from "@/lib/data/legal";
import { formatPhone, site, whatsappUrl } from "@/lib/site";
import { EmailLink, EmailText } from "@/components/ui/EmailLink";

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(legalDocs).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const doc = legalDocs[slug];
  return { title: doc?.title, description: doc?.summary };
}

export default async function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  const { slug } = await params;
  const doc = legalDocs[slug];
  if (!doc) notFound();

  return (
    <section className="px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <article className="mx-auto flex max-w-[780px] flex-col gap-5">
        <span className="text-[13px] font-semibold tracking-[.2em] text-orange">LEGAL</span>
        <h1 className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold">{doc.title}</h1>
        <p className="m-0 text-sm text-muted">Last updated {doc.updated}</p>
        <p className="m-0 text-lg leading-relaxed text-body">{doc.summary}</p>
        {doc.sections.map((s) => (
          <section key={s.heading} className="flex flex-col gap-2.5">
            <h2 className="m-0 mt-3 text-xl font-bold">{s.heading}</h2>
            {s.body.map((p, i) => (
              <p key={i} className="m-0 leading-relaxed text-body">
                {p}
              </p>
            ))}
          </section>
        ))}
        <div className="mt-4 rounded-lg border border-line bg-page p-5 text-sm leading-relaxed text-body">
          Questions about this document? Contact{" "}
          <EmailLink email={site.supportEmail} className="font-semibold">
            <EmailText email={site.supportEmail} />
          </EmailLink>
          {" "}or WhatsApp{" "}
          <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="font-semibold">
            {formatPhone(site.supportWhatsapp)}
          </a>
          .
        </div>
      </article>
    </section>
  );
}
