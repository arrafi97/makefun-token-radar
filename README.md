# Token Radar — pre-token protocols ranked by implied launch value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/arrafi97/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/arrafi97/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for the make.fun bounty [Build the best token launch radar](https://make.fun/bounty/token-radar-01): a program that reads a sealed snapshot of every protocol DefiLlama tracks, works out which ones still record no token, and ranks them by what their launch would be worth — then hands you a dashboard with the board, a detail view for each protocol, and the steps to farm it.

## What it does

- **Comps-fitted value, not a flat multiple.** Each implied value starts from a log-log curve of market cap on TVL, fitted by least squares over the live-token protocols in the snapshot itself, with a shrunk intercept shift per category (lenders priced against lenders, not against DEXes). Growth (7-day TVL change) and maturity (days listed with no token) adjust the fitted value; the result is clamped to 1%–200% of the protocol's own TVL.
- **Tested held-out, and honest about the error.** The dashboard reports the fit's R², the median error multiple in-sample, walk-forward (fit before June 2025, test after) and leave-one-out. A median error of a few times is stated on the page, not hidden — that is why every row also shows token odds and expected value.
- **Token odds from the peers' record.** Each protocol's odds are its category's token rate in the snapshot, shrunk toward the global rate and discounted by age without a token (a stated assumption, labelled on the page).
- **Costed farm plans.** Six steps per protocol — action, capital, gas and time — derived from the protocol's own category, chains, TVL and age. The verdict is dollars per hour if a farmer captured 0.1% of the implied value, with the 0.1% labelled as an assumption you can redo.
- **The whole watchlist, plus early finds.** 40 watchlist protocols (≥ $50M TVL, no token) plus the 138 largest pre-token protocols below the floor that pass the same no-wrapped, no-staked, no-bridge rule as the watchlist — 178 rows. Live-token protocols are kept apart in their own view as the market's own values, never mixed into the ranked board.

## Run it

Node 22.18 or later, no dependencies:

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json

That writes `out/board.json` (178 rows), `out/data.js` (the dashboard's data), `out/dashboard/` (the static page), `out/screenshots/` (the three screenshots) and `out/dossier.json` (the summary the judge reads).

Open the dashboard with any static server, for example from `out/`:

    npx serve out
    # then open http://localhost:3000/dashboard/

The page renders with no network: every byte it shows is in `data.js`.

## Files

- `main.ts` — the program: reads `/input/snapshot.json`, writes the board, the data and the dossier.
- `lib/model.ts` — the model: comps fit, held-out tests, token odds, farm plans, board builder.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`).
- `screenshots/` — the board, a protocol detail view and a filtered view.
- `input/snapshot.json` — the sealed snapshot the kit ships (758 protocols, 14 Nov 2026).

## Integrity

The snapshot is frozen at 14 November 2026 and every run reads the same bytes. An implied value is this entry's own claim, never a prediction that a token launches, or when. Farm plans cost gas and time; they never ask you to pay to claim.

## License

MIT — see `LICENSE`.
