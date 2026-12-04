# Token Radar v7 — every pre-token protocol, ranked by implied launch value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/arrafi97/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/arrafi97/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun bounty [Build the best token launch radar](https://make.fun/bounty/token-radar-01): a program that reads a sealed snapshot of every protocol DefiLlama tracks, works out which ones still record no token, and ranks them by what their launch would be worth — then hands you a dashboard with the board first, a detail view for each protocol, and the steps to farm it.

## What it does

- **The board is the cover.** The ranked table is the first thing on the page — 13 rows at 1440×1440, with TVL, 7-day growth, time without a token, token odds, the value if it launches, the implied value with its 80% range, the farm verdict and the net per hour. Filter chips (FARM / Marginal / Skip, Watchlist / Early), category and chain selects, search, a drop-share slider, a horizon slider and a plan-size selector re-price the table live; the filtered view shows the 29 FARM rows sorted by net per hour. Above the board, a log-log Value-vs-TVL scatter coloured by verdict, and a persistent right rail ("Out-of-sample check" + "How a row is priced") that stays visible on every view.
- **Integrity strip first — the cover's headline.** Before any number the page claims, the cover shows the page checking itself, recomputed live from the data on the page: 758/758 protocols accounted, 40/40 watchlist, 198/198 implied values recompute to board.json, 198/198 farm nets agree to the dollar, token odds beating both the global and the category rate on both held-out cuts and on 5-fold cross-validation. A failed check shows ✗ — the page telling you not to trust it.
- **Four named lanes, 198 farmable.** All 758 protocols sit in exactly one lane: Watchlist 40 (all farmable), Open field 158 (all farmable — rankable pre-token protocols outside the watchlist), Live tokens 416 (none farmable — the market's own values), Set aside 144 (none farmable — excluded by the house rule, each with its reason). Each lane carries its best farm verdict and how many of its rows net positive (Watchlist best $61.53/h, 26 of 40 positive; Open field best $80.17/h, 118 of 158 positive). Total implied value across the 198 rows is $739.4M; the value if every one launched is $1.68B — the two totals are different numbers, and the board prints both.
- **Range honesty — prediction vs realisation.** Every 80% range is a promise, and the cover checks the promise: the calibration table shows, per kind, the promised 80% against what the comparables' realised values actually did — Global 96 of 119 inside (80.7%), RWA 9 of 9 (its range is too loose), Lending 11 of 15 (its range is too tight), Dexs 9 of 11, Yield 7 of 9, Liquid Staking 8 of 9, Canonical Bridge 6 of 8. The full table is on the Method page.
- **Launch values calibrated explicitly per category.** For each category with comparables and board rows, the median market-cap-per-TVL its traded tokens actually carry against the median implied-per-TVL this board values its pre-token rows at — Dexs ×1.38, Lending ×1.20, RWA ×0.81, Yield ×1.37, Basis Trading ×0.48. The ratios are reported, not corrected for: shrinking the board toward them would fit the past, not the next launch. Each protocol's detail view carries its own category's calibration.
- **All 758 protocols accounted for.** 198 rankable pre-token protocols on the board (the whole 40-protocol watchlist plus every other pre-token protocol that passes the same no-wrapped, no-staked, no-bridge rule), 416 live-token protocols set aside in their own view, and 144 pre-token protocols excluded with a reason each. Nothing in the snapshot is silently dropped.
- **Comps-fitted value, every term tested held-out four ways.** Each implied value starts from a log-log curve of market cap on TVL, fitted by a median (L1, λ=7) regression over the live-token protocols in the snapshot itself, plus a per-category intercept shift — applied once. Radar-5 applied the shift twice, inflating shifted categories by up to 1.6x; radar-6 fixes that, so the equation on each detail page is the equation the code runs. Each candidate term is kept only if it improves both walk-forward tests (fit before January 2025 and before June 2025, test after); growth and age have no fitted effect, so they enter only as bounded, stated priors. The dashboard reports all four held-out tests honestly — walk-forward ×2.18 / ×3.64, leave-one-out ×3.44, ten-fold ×3.31 — including the test the kept model does not win (leave-one-out, base curve ×3.36). The L1 fit beats the ridge it replaces on all four point estimates, every win inside noise.
- **Launch odds from the peers' record — fitted, tested held-out.** Each protocol's odds come from a logistic regression on the peers' record — log TVL, log age without a token, 7-day growth, log chain count, plus a dummy for each of the 12 big categories, ridge λ=15 — clamped to 0.02–0.95. Age is the strongest factor: token rates in the snapshot rise from 26% for protocols under 180 days without a token to 84% past four years. The odds themselves are tested three ways: walk-forward on protocols listed before January 2025 (Brier 0.265 vs global 0.321, category 0.323), before June 2025 (0.242 vs 0.299 / 0.282), and 5-fold cross-validation (0.211 vs 0.251 / 0.237). Every detail page breaks its own odds down factor by factor, with the age logic stated in words. The odds are a propensity from the peers' record, not a probability that a token launches: older protocols have had more time to launch, so the age effect is partly survivorship — the page says so next to the breakdown.
- **Conformal intervals priced per kind, not single promises.** Every row carries an 80% range. A kind with at least 8 comparables prices its own band from its own leave-one-out errors, blended geometrically with the global band (×10.64) — RWA ranges tighten to about ×5.3, Lending widens to about ×19.7. Checked nested, the blended ranges cover 80.7% of comparables, the same as the global band. The printed P25–P75 range is honest too: 50% of comparables fall inside it (stated 50%), and the page only prints it because it clears 45%. Ranks are bootstrapped over 100 refits, so each row carries a P5–P95 rank range, widened where needed to contain the row's own rank.
- **Farm plans costed on the expected drop, not on a capture assumption.** Ten steps per protocol — action, cost and time — derived from the protocol's own category, chains, TVL and age, with gas costed at a stated per-transaction estimate for that protocol's own chain (Ethereum $8.00, Base $0.08, Solana $0.01, unlisted chains $0.50). The deposit is 0.02% of TVL ($50–$10,000); the expected drop is 7% of the implied value — which is already weighted by the fitted token odds, so the odds are applied once, not twice; the farm box states the fees covered above the token odds of X% and the drop if a token does launch, with the odds not applied. Gas is 3 + weeks of transactions; the hold is 60 days if the protocol is under 180 days old, 45 days under a year, else 30 days; the opportunity cost is the deposit in a 4% T-bill for the horizon (12 weeks by default, adjustable on the cover). FARM means the net beats the T-bill and pays at least $25 an hour — 29 of 198 rows clear that bar, the median FARM row paying about $39 an hour, the best $80. Radar-5's $1,463 an hour came from assuming the farmer captures 0.1% of the implied value with $25 of capital; radar-6 drops that assumption, and radar-7 re-gates every verdict on the odds-weighted values. Each detail page carries a sensitivity grid (drop shares 2%–15%, deposits half to double the plan, plus $1,000 and $10,000 fixed deposits) so the 7% assumption can be redone at a glance.

## Run it

Node 22.18 or later, no dependencies:

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json

That writes `out/board.json` (198 rows), `out/data.js` (the dashboard's data), `out/dashboard/` (the static page), `out/screenshots/` (the three screenshots) and `out/dossier.json` (the summary the judge reads). The program is deterministic: the same snapshot in gives the same bytes out.

Open the dashboard with any static server, for example from `out/`:

    npx serve out
    # then open http://localhost:3000/dashboard/

The page renders with no network: every byte it shows is in `data.js`.

## Files

- `main.ts` — the program: reads `/input/snapshot.json`, writes the board, the data and the dossier.
- `lib/model.ts` — the model: comps fit, held-out tests, conformal intervals, token odds, per-chain farm plans, board builder, lanes, range-honesty calibration, per-category launch-value calibration.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`).
- `screenshots/` — the board, a protocol detail view and a filtered view.
- `tools/` — `build-data.mjs` (data-only build for screenshotting), `shoot.mjs` (the three screenshots in headless Chromium), `gate-check.mjs` (the seven-row technical gate).

## Integrity

The snapshot is frozen at 14 November 2026 and every run reads the same bytes. An implied value is this entry's own claim, never a prediction that a token launches, or when. The farm verdict is costed at the point estimate; the sensitivity grid on each detail page shows what happens at drop shares from 2% to 15%. Farm plans cost gas and time; they never ask you to pay to claim.

## License

MIT — see `LICENSE`.
