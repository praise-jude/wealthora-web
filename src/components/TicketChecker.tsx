"use client";

import { useEffect, useRef, useState } from "react";
import { FaCamera, FaMagnifyingGlass } from "react-icons/fa6";
import { checkCodeAction } from "@/app/actions/check";
import { formatOdds } from "@/lib/betting";
import type { CheckResult } from "@/server/ticketcheck";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<string, [string, string]> = {
  open: ["Open · still running", "bg-blue/15 text-blue"],
  won: ["WON", "bg-success-tint text-success"],
  lost: ["Lost", "bg-danger-tint text-danger"],
  void: ["Cancelled · stake returned", "bg-field text-muted"],
  cashed: ["Cashed out", "bg-success-tint text-success"],
  edited: ["Replaced by an edited bet", "bg-field text-muted"],
};
const LEG: Record<string, string> = { won: "✓", lost: "✗", void: "–", open: "•" };

/** Pull a bet or booking code out of whatever was scanned (a checker link, or the bare code). */
function codeFrom(text: string): string {
  const m = /code=([A-Za-z0-9-]+)/.exec(text) ?? /(BET-[A-Fa-f0-9]{8})/.exec(text);
  return (m ? m[1]! : text).trim().toUpperCase();
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
/** The browser's built-in QR reader, if it has one. */
const scannerCtor = () => (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;

export function TicketChecker({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [res, setRes] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const started = useRef(false);

  async function check(c = code) {
    const v = codeFrom(c);
    if (!v) return;
    setBusy(true);
    setRes(await checkCodeAction(v));
    setBusy(false);
  }
  // A checker link (from a receipt's QR code) checks straight away.
  useEffect(() => {
    if (initialCode && !started.current) {
      started.current = true;
      void (async () => {
        setBusy(true);
        setRes(await checkCodeAction(codeFrom(initialCode)));
        setBusy(false);
      })();
    }
  }, [initialCode]);

  // Camera scanning with the browser's built-in QR reader (Chrome on Android and others). Otherwise, type the code.
  useEffect(() => {
    if (!scanning) return;
    const Ctor = scannerCtor();
    if (!Ctor) return;
    const detector = new Ctor({ formats: ["qr_code"] });
    let stream: MediaStream | null = null;
    let stop = false;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const found = await detector.detect(video.current).catch(() => []);
          if (found[0]?.rawValue) {
            const c = codeFrom(found[0].rawValue);
            setCode(c);
            setScanning(false);
            void check(c);
            break;
          }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch {
        setScanError("The camera couldn't be opened. Allow camera access, or type the code.");
        setScanning(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="BET-575A830A or K7M2QX"
          autoCapitalize="characters"
          autoComplete="off"
          className="h-12 w-full rounded-lg border border-line bg-field px-4 font-mono sm:flex-1 text-base tracking-wider text-ink placeholder:text-muted focus:border-orange focus:outline-none"
          aria-label="Ticket or booking code"
        />
        <div className="flex gap-2">
          <button type="submit" disabled={busy || !code.trim()} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-orange px-6 font-bold text-white hover:bg-blue disabled:opacity-60 sm:flex-none">
            <FaMagnifyingGlass aria-hidden /> {busy ? "Checking…" : "Check"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!scanning && !scannerCtor()) {
                setScanError("This browser can't scan here. Use your phone's camera app on the QR code (it opens this page), or type the code.");
                return;
              }
              setScanError(null);
              setScanning((s) => !s);
            }}
            className="flex h-12 items-center justify-center gap-2 rounded-lg border border-line px-4 font-bold text-ink hover:border-orange"
          >
            <FaCamera aria-hidden /> {scanning ? "Stop" : "Scan QR"}
          </button>
        </div>
      </form>
      {scanning && <video ref={video} playsInline muted className="mx-auto w-full max-w-sm rounded-xl border border-line" />}
      {scanError && <p className="m-0 text-sm text-danger">{scanError}</p>}

      {res?.kind === "error" && <p className="m-0 rounded-md bg-danger-tint px-4 py-3 text-sm text-danger">{res.error}</p>}

      {res?.kind === "ticket" && (
        <article className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-col">
              <span className="font-mono text-lg font-extrabold">{res.ref}</span>
              <span className="text-xs text-muted">
                Placed {when(res.placedAt)} · {res.builder ? "Bet Builder" : res.legs.length > 1 ? `Accumulator · ${res.legs.length} picks` : "Single"}
                {res.freeBet ? " · free bet" : ""}
              </span>
            </span>
            <span className={`rounded-full px-3 py-1 text-sm font-extrabold ${(STATUS[res.status] ?? ["", "bg-field"])[1]}`}>{(STATUS[res.status] ?? [res.status])[0]}</span>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {res.legs.map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-md bg-field px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className={l.status === "won" ? "text-success" : l.status === "lost" ? "text-danger" : "text-muted"}>{LEG[l.status] ?? "•"}</span> {l.label}
                  <span className="block text-xs text-muted">
                    {l.score ? `Score ${l.score}` : l.kickoff ? `Kick-off ${when(l.kickoff)}` : ""}
                    {l.status === "void" ? " · cancelled" : ""}
                  </span>
                </span>
                <strong className="tabular-nums">{formatOdds(l.odds)}</strong>
              </li>
            ))}
          </ul>
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Total odds</dt>
              <dd className="m-0 font-bold">{formatOdds(res.odds)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Stake</dt>
              <dd className="m-0 font-bold">{naira(res.stake)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{res.status === "open" ? "Pays if it wins" : "Paid"}</dt>
              <dd className="m-0 font-bold">{naira(res.status === "open" ? res.potential : (res.payout ?? 0))}</dd>
            </div>
            {res.cashTicket && (
              <div>
                <dt className="text-xs text-muted">Cash ticket</dt>
                <dd className="m-0 font-bold">{res.cashTicket.paidOut ? `Paid out ${when(res.cashTicket.paidOut)}` : res.status === "won" ? "Not paid out yet" : "-"}</dd>
              </div>
            )}
          </dl>
          {res.cashTicket && res.status === "won" && !res.cashTicket.paidOut && (
            <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">This cash ticket won. Take it to the agent who printed it to collect your money.</p>
          )}
        </article>
      )}

      {res?.kind === "booking" && (
        <article className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <span className="flex flex-col">
            <span className="font-mono text-lg font-extrabold">Booking code {res.code}</span>
            <span className="text-xs text-muted">The picks in this code. Load it into your bet slip to bet on the ones still open.</span>
          </span>
          {res.picks.length === 0 ? (
            <p className="m-0 text-sm text-muted">None of these picks can be found any more.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {res.picks.map((p, i) => (
                <li key={i} className="flex items-start justify-between gap-3 rounded-md bg-field px-3 py-2 text-sm">
                  <span className="min-w-0">
                    {p.label}
                    <span className="block text-xs text-muted">{p.open ? `Open · kick-off ${when(p.kickoff)}` : "Closed"}</span>
                  </span>
                  <strong className="tabular-nums">{formatOdds(p.odds)}</strong>
                </li>
              ))}
            </ul>
          )}
          <a href={`/dashboard/sports?code=${res.code}`} className="inline-flex h-11 w-fit items-center rounded-full bg-orange px-6 text-sm font-bold text-white no-underline hover:bg-blue">
            Load into my bet slip
          </a>
        </article>
      )}
    </div>
  );
}
