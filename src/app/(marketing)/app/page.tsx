import type { Metadata } from "next";
import { FaAndroid, FaApple, FaShieldHalved } from "react-icons/fa6";
import { ApkDownload } from "@/components/landing/ApkDownload";
import { InstallApp } from "@/components/InstallApp";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Get the Wealthora Bet app",
  description: "Download the Wealthora Bet Android app (APK) for free AI football tips, live scores and predictions, or add it to your iPhone home screen.",
  alternates: { canonical: `${site.url}/app` },
};

const step = "flex gap-3 text-sm leading-relaxed text-body";
const num = "grid size-7 shrink-0 place-items-center rounded-full bg-orange text-xs font-extrabold text-white";

export default function AppPage() {
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[760px] flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Get the Wealthora Bet app</h1>
          <p className="m-0 text-body">Free AI football tips every morning, live scores and a prediction for every match, right on your home screen. Small download (3.4 MB).</p>
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-6">
          <h2 className="m-0 flex items-center gap-2 text-xl font-extrabold">
            <FaAndroid aria-hidden className="text-[#3ddc84]" /> Android phones
          </h2>
          <ApkDownload />
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            <li className={step}>
              <span className={num}>1</span>
              <span>Tap <strong>Download for Android</strong>. When your phone asks, tap <strong>Download</strong> again.</span>
            </li>
            <li className={step}>
              <span className={num}>2</span>
              <span>
                Open the downloaded file (from the notification or your <strong>Downloads</strong> folder). If your phone says installing from this source isn&apos;t allowed, tap{" "}
                <strong>Settings</strong> and switch on <strong>Allow from this source</strong> for your browser, then go back.
              </span>
            </li>
            <li className={step}>
              <span className={num}>3</span>
              <span>
                Tap <strong>Install</strong>. If Google Play Protect warns that the app isn&apos;t from the Play Store yet, tap <strong>More details → Install anyway</strong>.
              </span>
            </li>
            <li className={step}>
              <span className={num}>4</span>
              <span>Open <strong>Wealthora Bet</strong> from your home screen and sign in.</span>
            </li>
          </ol>
          <p className="m-0 flex items-start gap-2 rounded-lg bg-field px-3 py-2 text-xs text-muted">
            <FaShieldHalved aria-hidden className="mt-0.5 shrink-0 text-success" />
            Only download the app from {new URL(site.url).host}. It is the same safe website in an app window: it never asks for your PIN, passwords of other apps or permission to read your messages.
          </p>
          <p className="m-0 text-xs text-muted">Prefer not to download a file? On Chrome you can also tap the menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
          <InstallApp />
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-6">
          <h2 className="m-0 flex items-center gap-2 text-xl font-extrabold">
            <FaApple aria-hidden /> iPhone and iPad
          </h2>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            <li className={step}>
              <span className={num}>1</span>
              <span>Open <strong>{new URL(site.url).host}</strong> in <strong>Safari</strong>.</span>
            </li>
            <li className={step}>
              <span className={num}>2</span>
              <span>Tap the <strong>Share</strong> button (the square with an arrow), then <strong>Add to Home Screen</strong>.</span>
            </li>
            <li className={step}>
              <span className={num}>3</span>
              <span>Tap <strong>Add</strong>. The Wealthora Bet icon appears on your home screen and opens like an app.</span>
            </li>
          </ol>
        </div>
        <p className="m-0 text-xs text-muted">18+ only. Please bet responsibly.</p>
      </div>
    </section>
  );
}
