/**
 * Load a few DEMO fixtures so the sportsbook isn't empty while you test. Team names are made up.
 *   npm run db:seed-fixtures
 * Run `npm run db:setup` first so the betting tables exist. Each run adds another set; add `-- --once` to add them only when there are none.
 */
import "./load-env.ts";
import { count } from "../src/server/appwrite.ts";
import { createFixture } from "../src/server/betting.ts";

// --once: only when the sportsbook is empty (used by the automatic deploy step).
if (process.argv.includes("--once") && (await count("fixtures")) > 0) {
  console.log("Fixtures already exist, nothing added.");
  process.exit(0);
}

const HOUR = 3_600_000;
const demo: [string, string, string, number, number[]][] = [
  // league, home, away, hours from now, [1, X, 2, over, under, btts yes, btts no]
  ["Demo Premier League", "Lagos City", "Abuja United", 6, [185, 340, 420, 190, 190, 175, 200]],
  ["Demo Premier League", "Kano Pillars XI", "Enugu Rangers XI", 26, [240, 310, 290, 205, 175, 180, 195]],
  ["Demo Premier League", "Ibadan Stars", "Port Harcourt FC", 30, [150, 400, 600, 170, 210, 210, 170]],
  ["Demo Champions Cup", "Northern Lions", "Coastal Sharks", 50, [210, 320, 340, 185, 195, 165, 215]],
  ["Demo Champions Cup", "Riverside Athletic", "Highland Rovers", 54, [275, 300, 260, 200, 180, 170, 205]],
  ["Demo Champions Cup", "Capital Wanderers", "Delta Force FC", 74, [165, 370, 520, 180, 200, 190, 185]],
];

for (const [league, home, away, hours, o] of demo) {
  await createFixture({
    sport: "Football", league, home, away, startsAt: new Date(Date.now() + hours * HOUR).toISOString(),
    odds: { "1x2:home": o[0]!, "1x2:draw": o[1]!, "1x2:away": o[2]!, "ou25:over": o[3]!, "ou25:under": o[4]!, "btts:yes": o[5]!, "btts:no": o[6]! },
  });
  console.log(`added: ${home} v ${away}`);
}
console.log("Demo fixtures are ready.");
process.exit(0);
