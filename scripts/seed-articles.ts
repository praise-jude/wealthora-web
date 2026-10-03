/**
 * Load the starter Read & Earn articles (skips any whose title already exists). Safe to re-run.
 *   npm run db:seed-articles
 */
import "./load-env.ts";
import { create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";
import { minSecondsFor, wordCount } from "../src/lib/rewards.ts";
import { DEMO_ARTICLES } from "./demo-articles.ts";

const today = new Date().toLocaleDateString("en-CA", { timeZone: process.env.NEXT_PUBLIC_APP_TIMEZONE ?? "Africa/Lagos" });
for (const a of DEMO_ARTICLES) {
  if (await first("articles", [Q.equal("title", a.title)])) {
    console.log("already present:", a.title);
    continue;
  }
  const words = wordCount(a.body);
  const now = nowIso();
  await create("articles", newId(), {
    title: a.title, summary: a.summary, body: a.body, points: Number(process.env.READ_DEFAULT_POINTS ?? 8), min_seconds: minSecondsFor(words), words,
    status: "published", publish_on: today, created_by: null, created_at: now, published_at: now,
  });
  console.log(`added (${words} words, ${minSecondsFor(words)}s minimum): ${a.title}`);
}
