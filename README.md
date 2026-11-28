# Token Radar v5 — every pre-token protocol, ranked by implied launch value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/arrafi97/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/arrafi97/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun bounty [Build the best token launch radar](https://make.fun/bounty/token-radar-01): a program that reads a sealed snapshot of every protocol DefiLlama tracks, works out which ones still record no token, and ranks them by what their launch would be worth — then hands you a dashboard with the board, a detail view for each protocol, and the steps to farm it.

## What it does

- **Integrity strip first — the cover's headline.** Before any number the page claims, the cover shows the page checking itself, recomputed live from the data on the page: 758/758 protocols accounted, 40/40 watchlist, 198/198 rows recompute to board.json, 81% of comparables inside their 80% range, odds beating the global rate on both held-out cuts. A failed check shows ✗ — the page telling you not to trust it.
- **Four named lanes, 198 farmable.** All 758 protocols sit in exactly one lane: Watchlist 40 (all farmable), Open field 158 (all farmable — rankable pre-token protocols outside the watchlist), Live tokens 416 (none farmable — the market's own values), Set aside 144 (none farmable — excluded by the house rule, each with its reason). Each lane carries its best farm verdict and how many of its rows net positive (Watchlist best $1,462.91/h, 40 of 40 positive; Open field best $1,277.39/h, 151 of 158 positive).
- **Range honesty — prediction vs realisation.** Every 80% range is a promise, and the cover checks the promise: the calibration table shows, per kind, the promised 80% against what the comparables' realised values actually did — Global 96 of 119 inside (80.7%), RWA 9 of 9 (its range is too loose), Lending 11 of 15 (its range is too tight), Dexs 9 of 11, Yield 8 of 9, Liquid Staking 8 of 9, Canonical Bridge 6 of 8. The full table is on the Method page.
- **Launch values calibrated explicitly per category.** For each category with comparables and board rows, the median market-cap-per-TVL its traded tokens actually carry against the median implied-per-TVL this board values its pre-token rows at — Dexs ×1.32, Lending ×0.83, RWA ×0.74, Yield ×0.74, Basis Trading ×0.78. The ratios are reported, not corrected for: shrinking the board toward them would fit the past, not the next launch. Each protocol's detail view carries its own category's calibration.
- **All 758 protocols accounted for.** 198 rankable pre-token protocols on the board (the whole 40-protocol watchlist plus every other pre-token protocol that passes the same no-wrapped, no-staked, no-bridge rule), 416 live-token protocols set aside in their own view, and 144 pre-token protocols excluded with a reason each. Nothing in the snapshot is silently dropped.
- **Comps-fitted value, every term tested held-out four ways.** Each implied value starts from a log-log curve of market cap on TVL, fitted by least squares over the live-token protocols in the snapshot itself, plus a per-category intercept shift fitted by ridge regression. Each candidate term is kept only if it improves both walk-forward tests (fit before January 2025 and before June 2025, test after); growth and age have no fitted effect, so they enter only as bounded, stated priors. The dashboard reports all four held-out tests honestly — walk-forward ×2.35 / ×3.68, leave-one-out ×3.58, ten-fold ×3.70 — including the tests the kept model does not win (base curve: ×3.44 ten-fold, ×3.36 leave-one-out). A lambda sweep (1, 3, 10, 30, 100) keeps λ=10: 30 wins the June cut but loses January and leave-one-out.
- **Launch odds from the peers' record, that fall with age — tested held-out.** Each protocol's odds are its category's token rate in the snapshot, shrunk toward the global rate and discounted by age without a token. The odds themselves are tested: train the rates on protocols listed before a cut, predict token status after it. The kept odds beat the global rate on both cuts (Brier 0.300 vs 0.321 on January, 0.269 vs 0.299 on June). The listing-year cohorts behind the discount are shown: 80% of the 2021 cohort already has a token, 31% of 2026's.
- **Conformal intervals priced per kind, not single promises.** Every row carries an 80% range. A kind with at least 8 comparables prices its own band from its own leave-one-out errors, blended geometrically with the global band (×11.46) — RWA ranges tighten to about ×5, Lending widens to about ×22. Checked nested, the blended ranges cover 80.7% of comparables, the same as the global band. The farm verdict is netted at the range's low end.
- **Farm plans sized to minimum viable capital.** Six steps per protocol — action, capital, gas and time — derived from the protocol's own category, chains, TVL and age, with gas costed at a stated per-transaction estimate for that protocol's own chain (Ethereum $8.00, Base $0.08, Solana $0.01, unlisted chains $0.50). Capital is the smallest amount on the ladder ($25–$2,500) for which the plan's whole gas bill is at most 10% of the capital — $25 on Solana, $1,000 on Ethereum. The verdict is dollars per hour if a farmer captured 0.1% of the low-end expected value, with the 0.1% labelled as an assumption you can redo. A plan whose gas alone exceeds the low-end capture says so.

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

## Integrity

The snapshot is frozen at 14 November 2026 and every run reads the same bytes. An implied value is this entry's own claim, never a prediction that a token launches, or when. Farm plans cost gas and time; they never ask you to pay to claim.

## License

MIT — see `LICENSE`.
