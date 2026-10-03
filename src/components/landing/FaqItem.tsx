import { FaChevronDown } from "react-icons/fa6";

/** Royalman FAQItem pattern, built on native <details> so it's accessible without JS. */
export function FaqItem({ question, answer }: { question: string; answer: string }) {
  return (
    <details className="group rounded-lg border border-line bg-card shadow-card">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold [&::-webkit-details-marker]:hidden">
        {question}
        <FaChevronDown className="flex-none text-orange transition-transform duration-300 group-open:rotate-180" aria-hidden />
      </summary>
      <p className="m-0 px-5 pb-5 leading-relaxed text-body">{answer}</p>
    </details>
  );
}
