import { ButtonLink } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-black px-5 text-center text-white">
      <div className="flex max-w-md flex-col items-center gap-5">
        <Logo />
        <span className="text-[13px] font-semibold tracking-[.2em] text-orange">404</span>
        <h1 className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold">Page not found</h1>
        <p className="m-0 leading-relaxed text-gray-300">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
        <ButtonLink href="/" size="lg">
          Back to home
        </ButtonLink>
      </div>
    </main>
  );
}
