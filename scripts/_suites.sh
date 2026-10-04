#!/bin/bash
# usage: _suites.sh "base+crypto:two" "rest:kyc" ...
# Each spec is a chain of suites (joined with +) run on ONE freshly reset test database, after optional prep steps (kyc, two).
cd /c/Users/user/Desktop/wealthora/web
export DATABASE_URL=postgres://postgres:postgres@localhost:5433/wealthora APPWRITE_TABLE_PREFIX=t_
SP="C:/Users/user/AppData/Local/Temp/claude/c--Users-user-Desktop-wealthora/5fc55e2d-2e16-4706-847a-d050f326abdc/scratchpad"
for spec in "$@"; do
  chain="${spec%%:*}"; preps="${spec#*:}"; [ "$preps" = "$spec" ] && preps=""
  npm run db:reset --silent -- --yes > /dev/null 2>&1
  [ -n "$preps" ] && node scripts/_prep.ts ${preps//,/ } > /dev/null 2>&1
  for name in ${chain//+/ }; do
    file="e2e-$name.mjs"; [ "$name" = "base" ] && file="e2e.mjs"
    out="$SP/suite-$name.out"
    ( cd "$SP" && node "$file" > "$out" 2>&1 )
    echo "== $name: $(grep -a 'passed,' "$out" | tail -1) | $(grep -ac '^FAIL' "$out") FAIL lines"
    grep -a '^FAIL' "$out" | head -5
  done
done
echo ALL-DONE
