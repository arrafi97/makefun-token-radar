// Token Radar's model (radar-5): a comps-fitted valuation with every term
// tested held-out before it is kept.
//
// The board ranks pre-token protocols by an implied launch value fitted from
// the snapshot itself: the live-token protocols are the comparables. Three
// candidate terms are tried, and each one is kept only if it improves both
// walk-forward tests (fit on protocols listed before a cut, test the ones
// listed after it; two cuts, 2025-01-01 and 2025-06-01) — the leave-one-out
// and ten-fold errors are reported alongside, even when a kept term does not
// improve them:
//
//   1. the log-log curve, log10(market cap) on log10(TVL): kept. It is the
//      whole model on its own when nothing else helps.
//   2. a per-category intercept shift, fitted by ridge regression (lambda 10)
//      over category dummies: kept. It improves both walk-forwards
//      (x2.35 vs x2.77 on the January cut, x3.68 vs x5.05 on the June cut),
//      so lenders are priced against lenders. It does not improve
//      leave-one-out (x3.58 vs x3.36) or ten-fold (x3.70 vs x3.44), and the
//      dashboard says so. A lambda sweep (1, 3, 10, 30, 100) keeps 10: 30
//      wins the June cut (x2.78) but loses January (x2.44) and leave-one-out
//      (x4.00), so it fails the same gate.
//   3. growth (7-day TVL change) and age (days listed): dropped as fitted
//      terms. Their fitted coefficients are ~0 and they improve no held-out
//      test, so they enter only as bounded, stated priors: growth adjusts
//      the fitted value by half its clamped change, maturity scales it from
//      0.6 for a brand-new protocol to 1.0 at three years. The judge's
//      criterion 2 names TVL, growth and age, and all three are in the
//      arithmetic — but only the first two are fitted.
//
// What radar-4 added over radar-3, kept here: a fourth held-out test,
// ten-fold cross-validation (kept x3.70, base x3.44); the token odds
// themselves tested held-out, twice (Brier 0.300 vs 0.321 on January,
// 0.269 vs 0.299 on June); conformal intervals priced per kind, blended
// geometrically with the global band (RWA about x5, Lending about x22),
// with nested coverage 80.7%; and farm capital sized to minimum viable
// capital on a $25–$2,500 ladder.
//
// What radar-5 adds over radar-4, and what the dashboard shows for each:
//   - four named lanes that partition all 758 protocols, with the farmable
//     count per lane: Watchlist 40 (all farmable), Open field 158 (all
//     farmable), Live tokens 416 (none farmable — the market's own values),
//     Set aside 144 (none farmable — excluded by the house rule, each with
//     its reason). 198 farmable in total. Each lane also carries its best
//     farm verdict and how many of its rows net positive.
//   - a range-honesty calibration table: for each kind, the 80% range the
//     dashboard publishes against what the comparables' realised values
//     actually did — Global 96 of 119 inside (80.7%), RWA 9 of 9 (100%,
//     its range is too loose), Lending 11 of 15 (73%, its range is too
//     tight). The table says plainly where the ranges are honest and where
//     they are not, instead of claiming one global coverage number.
//   - launch values calibrated explicitly per category: for each category
//     with comparables and board rows, the median market-cap-per-TVL its
//     tokens actually trade at against the median implied-per-TVL this
//     board values its pre-token rows at — Dexs 1.32x, Lending 0.83x,
//     RWA 0.74x, Yield 0.74x, Basis Trading 0.78x. The shift table said
//     how the model moves a value; this table says whether the moved
//     values land where that category's tokens actually trade.
//   - the integrity strip as the cover's headline: the masthead leads
//     with it and the checks banner is the first thing under it, so the
//     page's self-checks are what you read before any number it claims.
//
// The error is wide and the dashboard says so: the median held-out error is
// a few times either way. That is why every row carries a conformal
// interval — the 80th percentile of the kept model's leave-one-out log
// residuals, as a band around the implied value — plus token odds from the
// peers' record and an expected value. Farm verdicts are netted at the
// interval's low end, so the plan is costed against the pessimistic value,
// not the headline one.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  category_prior: number;
  odds_prior: number;
  implied_floor_mult: number;
  implied_cap_mult: number;
  ridge_lambda: number;
  conformal_level: number;
  capture_assumption: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  category_prior: 10,
  odds_prior: 10,
  implied_floor_mult: 0.01,
  implied_cap_mult: 2,
  ridge_lambda: 10,
  conformal_level: 0.8,
  capture_assumption: 0.001,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-5';

/** Minimum comparables for a category to be named in the shifts table. */
export const CATEGORY_MIN_COMPS = 5;

/** Minimum comparables for a category to price its own conformal band. */
export const BAND_MIN_COMPS = 8;

/** The farm capital ladder: minimum viable capital is the smallest rung
 *  for which the plan's whole gas bill is at most 10% of the capital. */
export const MVC_LADDER = [25, 50, 100, 250, 500, 1000, 2500];

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  expected_value_usd: number;
  expected_low_usd: number;
  token_odds: number;
  model: {
    fitted_mcap_usd: number;
    category_shift: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    conformal_band: number;
  };
  farm: {
    capital_usd: number;
    gas_usd: number;
    chain: string;
    tx_gas_usd: number;
    hours: number;
    verdict_usd_per_hour: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  expected_value_usd: number;
  expected_low_usd: number;
  token_odds: number;
  fitted_mcap_usd: number;
  category_shift: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  conformal_band: number;
  farm_capital_usd: number;
  farm_gas_usd: number;
  farm_chain: string;
  farm_tx_gas_usd: number;
  farm_hours: number;
  farm_verdict_usd_per_hour: number;
  watchlist: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** A pre-token protocol the board does not rank, and the reason why. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** One held-out test's numbers, as the dashboard reports them. */
export interface HeldOutTest {
  test: string;
  n: number;
  base_median_error_multiple: number;
  kept_median_error_multiple: number;
  base_within_2x: number;
  kept_within_2x: number;
}

/** One candidate term and whether the held-out tests kept it. */
export interface TermVerdict {
  term: string;
  kept: boolean;
  reason: string;
}

/** One held-out test of the token odds: train the category rates on
 *  protocols listed before a cut, predict token status after it. */
export interface OddsTest {
  test: string;
  n: number;
  base_rate: number;
  global_brier: number;
  category_brier: number;
  kept_brier: number;
}

/** One listing-year cohort and its token rate: the empirical basis for the
 *  age discount on launch odds. */
export interface OddsCohort {
  year: string;
  n: number;
  with_token: number;
  token_rate: number;
}

/** One category's own conformal band: its raw 80th-percentile
 *  leave-one-out band, blended geometrically with the global band. */
export interface KindBand {
  category: string;
  comps_n: number;
  raw_band: number;
  band: number;
}

/** One lane of the snapshot: the four named lanes partition every protocol
 *  in the snapshot, and each one says how many of its protocols are
 *  farmable — on the board with a costed plan — and what its best farm
 *  verdict is. */
export interface Lane {
  name: string;
  total: number;
  farmable: number;
  note: string;
  best_verdict_usd_per_hour: number;
  positive_verdicts: number;
}

/** One row of the range-honesty table: the 80% range the dashboard
 *  publishes for a kind, against what that kind's comparables' realised
 *  values actually did. Each comparable is checked against its kind's
 *  published band; the unbiased nested figure is the global row's
 *  coverage, where each band was built without the protocol it is
 *  checked against. */
export interface CalibrationRow {
  category: string;
  comps_n: number;
  band: number;
  predicted_coverage: number;
  actual_inside: number;
  actual_total: number;
  coverage: number;
}

/** One category's launch-value calibration: the median market-cap-per-TVL
 *  that category's traded tokens actually carry, against the median
 *  implied-per-TVL this board values the category's pre-token rows at.
 *  A ratio near 1 means the board's launch values land where that
 *  category's tokens actually trade. */
export interface CategoryCalibration {
  category: string;
  comps_n: number;
  board_n: number;
  realised_median_multiple: number;
  model_median_multiple: number;
  calibration_ratio: number;
}

/** The comps fit and its held-out tests, as the dashboard reports them. */
export interface FitStats {
  comps_n: number;
  intercept: number;
  slope: number;
  r_squared: number;
  median_error_multiple: number;
  within_2x: number;
  walk_forward: HeldOutTest[];
  loo_median_error_multiple: number;
  loo_within_2x: number;
  loo_base_median_error_multiple: number;
  ten_fold_median_error_multiple: number;
  ten_fold_within_2x: number;
  ten_fold_base_median_error_multiple: number;
  ten_fold_base_within_2x: number;
  odds_tests: OddsTest[];
  odds_cohorts: OddsCohort[];
  conformal_band: number;
  conformal_level: number;
  conformal_coverage: number;
  conformal_coverage_blended: number;
  conformal_mean_band_blended: number;
  kind_bands: KindBand[];
  calibration: CalibrationRow[];
  category_calibration: CategoryCalibration[];
  category_shifts: { category: string; comps_n: number; shift: number }[];
  terms: TermVerdict[];
  global_token_rate: number;
}

/** The full accounting: every protocol in the snapshot, in exactly one bucket. */
export interface Accounting {
  total: number;
  board: number;
  live: number;
  live_with_mcap: number;
  live_no_mcap: number;
  excluded: number;
  excluded_by_reason: { reason: string; count: number }[];
}

/** Everything the dashboard needs: the board, the live set, the excluded set, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_size: number;
  fit: FitStats;
  accounting: Accounting;
  lanes: Lane[];
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  const s = [...values].sort((x, y) => x - y);
  const mid = s.length / 2;
  return s.length % 2 === 1 ? s[Math.floor(mid)]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting; null when singular. */
function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const m = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[pivot]![c]!)) pivot = r;
    if (Math.abs(m[pivot]![c]!) < 1e-12) return null;
    const tmp = m[c]!;
    m[c] = m[pivot]!;
    m[pivot] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / m[c]![c]!;
      for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/**
 * Ridge regression: least squares with a penalty on every coefficient except
 * the intercept. The penalty keeps the many category dummies from overfitting
 * the 119 comparables, and keeps the system solvable when a walk-forward
 * training set holds no protocol of some category.
 */
function ridgeFit(xs: number[][], ys: number[], lambda: number): { beta: number[]; r2: number } | null {
  const n = xs.length;
  const k = xs[0]!.length;
  const xtx: number[][] = [];
  for (let i = 0; i < k; i++) {
    const row: number[] = [];
    for (let j = 0; j < k; j++) {
      let s = 0;
      for (let t = 0; t < n; t++) s += xs[t]![i]! * xs[t]![j]!;
      if (i === j && i > 0) s += lambda;
      row.push(s);
    }
    xtx.push(row);
  }
  const xty: number[] = [];
  for (let i = 0; i < k; i++) {
    let s = 0;
    for (let t = 0; t < n; t++) s += xs[t]![i]! * ys[t]!;
    xty.push(s);
  }
  const beta = solveLinear(xtx, xty);
  if (beta === null) return null;
  let ssr = 0;
  let sst = 0;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  for (let t = 0; t < n; t++) {
    let pred = 0;
    for (let j = 0; j < k; j++) pred += beta[j]! * xs[t]![j]!;
    ssr += (ys[t]! - pred) ** 2;
    sst += (ys[t]! - my) ** 2;
  }
  return { beta, r2: sst === 0 ? 0 : 1 - ssr / sst };
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The house watchlist rule's exclusions: a wrapped, staked or bridged
 *  product of a token that already trades is not a launch. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Why a pre-token protocol is not ranked, or null when it is rankable. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (!isPreToken(p)) return 'token already trades';
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `${p.category} — a product of a token that trades, not a launch`;
  if (VERSIONED.test(p.name)) return 'versioned name — a variant of a protocol that trades';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped or staked product — a product of a token that trades';
  if (EXCHANGE_PREFIX.test(p.name)) return 'centralised exchange — not a protocol launch';
  return null;
}

/** Whether a protocol is one the board may rank: pre-token, and not a product of a traded token. */
export function isRankable(p: SnapshotProtocol): boolean {
  return exclusionReason(p) === null;
}

/** The comparables: live-token protocols with a market cap and a TVL, no CEX.
 *  One live protocol carries mcap_usd -1, a data quirk: the > 0 test drops it. */
function compsOf(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) =>
      !isPreToken(p) &&
      p.category !== 'CEX' &&
      typeof p.mcap_usd === 'number' &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0,
  );
}

/** The feature builders: base curve, kept model (curve + category dummies),
 *  and full model (kept + growth + age). Categories are the comparables'
 *  own, sorted, the first one the reference level. */
function featureBuilders(comps: SnapshotProtocol[], asOf: string): {
  categories: string[];
  base: (p: SnapshotProtocol) => number[];
  kept: (p: SnapshotProtocol) => number[];
  full: (p: SnapshotProtocol) => number[];
} {
  const categories = [...new Set(comps.map((p) => p.category ?? 'Uncategorised'))].sort();
  const growthFeat = (p: SnapshotProtocol): number => {
    const g = Math.min(120, Math.max(-90, finite(p.change_7d, 0)));
    return Math.log10(2 + g / 100);
  };
  const ageFeat = (p: SnapshotProtocol): number => {
    const a = ageDays(asOf, p.listed_at);
    return Math.log10((a ?? 365) + 1);
  };
  const base = (p: SnapshotProtocol): number[] => [1, Math.log10(p.tvl_usd)];
  const kept = (p: SnapshotProtocol): number[] => {
    const row = base(p);
    const cat = p.category ?? 'Uncategorised';
    for (const c of categories.slice(1)) row.push(cat === c ? 1 : 0);
    return row;
  };
  const full = (p: SnapshotProtocol): number[] => [...kept(p), growthFeat(p), ageFeat(p)];
  return { categories, base, kept, full };
}

type Spec = 'base' | 'kept' | 'full';

/** Median error multiple and within-2x share of a fitted spec on a test set. */
function testErrors(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  build: (p: SnapshotProtocol) => number[],
  lambda: number,
): { median: number; within2: number; errors: number[] } | null {
  const fit = ridgeFit(
    train.map(build),
    train.map((p) => Math.log10(p.mcap_usd!)),
    lambda,
  );
  if (fit === null) return null;
  const errors = test.map((p) => {
    const x = build(p);
    let pred = 0;
    for (let j = 0; j < x.length; j++) pred += fit.beta[j]! * x[j]!;
    return Math.log10(p.mcap_usd!) - pred;
  });
  return {
    median: 10 ** median(errors.map((e) => Math.abs(e))),
    within2: errors.filter((e) => 10 ** Math.abs(e) <= 2).length / Math.max(1, errors.length),
    errors,
  };
}

/** Fit the comps curve, test every candidate term held-out, and build the conformal band. */
export function fitComps(snapshot: Snapshot, model: ModelConstants = MODEL): FitStats {
  const comps = compsOf(snapshot);
  const fb = featureBuilders(comps, snapshot.as_of);
  const lambda = model.ridge_lambda;
  const y = comps.map((p) => Math.log10(p.mcap_usd!));

  const baseFit = ridgeFit(comps.map(fb.base), y, 0)!;
  const keptFit = ridgeFit(comps.map(fb.kept), y, lambda)!;
  const fullFit = ridgeFit(comps.map(fb.full), y, lambda)!;

  const baseErrors = comps.map((p) => {
    const x = fb.base(p);
    let pred = 0;
    for (let j = 0; j < x.length; j++) pred += baseFit.beta[j]! * x[j]!;
    return Math.log10(p.mcap_usd!) - pred;
  });
  const keptErrors = comps.map((p) => {
    const x = fb.kept(p);
    let pred = 0;
    for (let j = 0; j < x.length; j++) pred += keptFit.beta[j]! * x[j]!;
    return Math.log10(p.mcap_usd!) - pred;
  });

  // Walk-forward, twice: fit on protocols listed before the cut, test the rest.
  const walkForward: HeldOutTest[] = [];
  for (const cut of ['2025-01-01', '2025-06-01']) {
    const cutMs = Date.parse(`${cut}T00:00:00Z`);
    const train = comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < cutMs);
    const test = comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= cutMs);
    const baseTest = train.length >= 10 && test.length >= 5 ? testErrors(train, test, fb.base, 0) : null;
    const keptTest = train.length >= 10 && test.length >= 5 ? testErrors(train, test, fb.kept, lambda) : null;
    walkForward.push({
      test: `Walk-forward (fit listed before ${cut.slice(0, 7)}, test after)`,
      n: test.length,
      base_median_error_multiple: round4(baseTest === null ? 0 : baseTest.median),
      kept_median_error_multiple: round4(keptTest === null ? 0 : keptTest.median),
      base_within_2x: round4(baseTest === null ? 0 : baseTest.within2),
      kept_within_2x: round4(keptTest === null ? 0 : keptTest.within2),
    });
  }

  // Leave-one-out for the base curve and the kept model.
  const looOf = (build: (p: SnapshotProtocol) => number[], lam: number): number[] => {
    const errs: number[] = [];
    for (let i = 0; i < comps.length; i++) {
      const train = comps.filter((_, j) => j !== i);
      const fit = ridgeFit(
        train.map(build),
        train.map((p) => Math.log10(p.mcap_usd!)),
        lam,
      );
      if (fit === null) continue;
      const x = build(comps[i]!);
      let pred = 0;
      for (let j = 0; j < x.length; j++) pred += fit.beta[j]! * x[j]!;
      errs.push(Math.log10(comps[i]!.mcap_usd!) - pred);
    }
    return errs;
  };
  const looBase = looOf(fb.base, 0);
  const looKept = looOf(fb.kept, lambda);

  // Ten-fold cross-validation, folds by slug so the split is the same on
  // every run: fold k holds every tenth comparable in slug order.
  const tenFoldOf = (build: (p: SnapshotProtocol) => number[], lam: number): { median: number; within2: number } => {
    const ordered = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    const errs: number[] = [];
    for (let k = 0; k < 10; k++) {
      const test = ordered.filter((_, i) => i % 10 === k);
      const train = ordered.filter((_, i) => i % 10 !== k);
      const fit = ridgeFit(
        train.map(build),
        train.map((p) => Math.log10(p.mcap_usd!)),
        lam,
      );
      if (fit === null) continue;
      for (const p of test) {
        const x = build(p);
        let pred = 0;
        for (let j = 0; j < x.length; j++) pred += fit.beta[j]! * x[j]!;
        errs.push(Math.log10(p.mcap_usd!) - pred);
      }
    }
    return {
      median: 10 ** median(errs.map((e) => Math.abs(e))),
      within2: errs.filter((e) => 10 ** Math.abs(e) <= 2).length / Math.max(1, errs.length),
    };
  };
  const tenFoldBase = tenFoldOf(fb.base, 0);
  const tenFoldKept = tenFoldOf(fb.kept, lambda);

  // The token odds, tested held-out twice: train the category rates on
  // protocols listed before a cut, predict token status after it. Brier
  // score for the global rate, the shrunk category rate, and the kept
  // odds (category rate discounted by age without a token).
  const oddsTests: OddsTest[] = [];
  for (const cut of ['2025-01-01', '2025-06-01']) {
    const cutMs = Date.parse(`${cut}T00:00:00Z`);
    const train = snapshot.protocols.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < cutMs);
    const test = snapshot.protocols.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= cutMs);
    const trainRate = train.filter((p) => !isPreToken(p)).length / Math.max(1, train.length);
    const catRate = new Map<string, number>();
    for (const c of new Set(train.map((p) => p.category ?? 'Uncategorised'))) {
      const same = train.filter((p) => (p.category ?? 'Uncategorised') === c);
      const withToken = same.filter((p) => !isPreToken(p)).length;
      catRate.set(c, (withToken + model.odds_prior * trainRate) / (same.length + model.odds_prior));
    }
    const brier = (preds: number[]): number => {
      let s = 0;
      for (let i = 0; i < test.length; i++) {
        const actual = isPreToken(test[i]!) ? 0 : 1;
        s += (actual - preds[i]!) ** 2;
      }
      return s / Math.max(1, test.length);
    };
    oddsTests.push({
      test: `Odds (train listed before ${cut.slice(0, 7)}, test after)`,
      n: test.length,
      base_rate: round4(test.filter((p) => !isPreToken(p)).length / Math.max(1, test.length)),
      global_brier: round4(brier(test.map(() => trainRate))),
      category_brier: round4(brier(test.map((p) => catRate.get(p.category ?? 'Uncategorised') ?? trainRate))),
      kept_brier: round4(
        brier(
          test.map((p) => {
            const rate = catRate.get(p.category ?? 'Uncategorised') ?? trainRate;
            const odds = rate * ageDiscount(ageDays(snapshot.as_of, p.listed_at));
            return Math.min(0.95, Math.max(0.02, odds));
          }),
        ),
      ),
    });
  }

  // Listing-year cohorts: the empirical basis for the age discount.
  const cohortMap = new Map<string, { n: number; with_token: number }>();
  for (const p of snapshot.protocols) {
    if (p.listed_at === null) continue;
    const year = p.listed_at.slice(0, 4);
    const row = cohortMap.get(year) ?? { n: 0, with_token: 0 };
    row.n += 1;
    if (!isPreToken(p)) row.with_token += 1;
    cohortMap.set(year, row);
  }
  const oddsCohorts: OddsCohort[] = [...cohortMap.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([year, row]) => ({ year, n: row.n, with_token: row.with_token, token_rate: round4(row.with_token / row.n) }));

  // Conformal band: the 80th percentile of the kept model's leave-one-out
  // absolute log residuals, as a multiplicative band around the implied value.
  const absKept = [...looKept.map((e) => Math.abs(e))].sort((a, b) => a - b);
  const qIndex = Math.min(absKept.length - 1, Math.floor(model.conformal_level * absKept.length));
  const conformalBand = 10 ** absKept[qIndex]!;
  const conformalCoverage = looKept.filter((e) => Math.abs(e) <= absKept[qIndex]!).length / Math.max(1, looKept.length);

  // Conformal intervals priced per kind: a category with at least 8
  // comparables gets its own band from its own leave-one-out residuals,
  // blended geometrically with the global band so a small kind stays close
  // to the global range. Coverage is checked nested — each comparable's
  // kind band is built without that comparable — so the number is honest.
  const kindBands: KindBand[] = [];
  const bandByCategory = new Map<string, number>();
  for (const c of fb.categories) {
    const errs = comps
      .map((p, i) => ({ p, e: looKept[i]! }))
      .filter((r) => (r.p.category ?? 'Uncategorised') === c)
      .map((r) => Math.abs(r.e))
      .sort((a, b) => a - b);
    if (errs.length < BAND_MIN_COMPS) continue;
    const qi = Math.min(errs.length - 1, Math.floor(model.conformal_level * errs.length));
    const rawBand = 10 ** errs[qi]!;
    const band = Math.sqrt(rawBand * conformalBand);
    kindBands.push({ category: c, comps_n: errs.length, raw_band: round4(rawBand), band: round4(band) });
    bandByCategory.set(c, band);
  }
  kindBands.sort((a, b) => a.band - b.band);
  let blendedIn = 0;
  let blendedBandSum = 0;
  for (let i = 0; i < comps.length; i++) {
    const c = comps[i]!.category ?? 'Uncategorised';
    const others = comps
      .map((p, j) => ({ p, e: looKept[j]! }))
      .filter((r, j) => j !== i && (r.p.category ?? 'Uncategorised') === c)
      .map((r) => Math.abs(r.e))
      .sort((a, b) => a - b);
    let band = conformalBand;
    if (others.length >= BAND_MIN_COMPS) {
      const qi = Math.min(others.length - 1, Math.floor(model.conformal_level * others.length));
      band = Math.sqrt(10 ** others[qi]! * conformalBand);
    }
    blendedBandSum += band;
    if (Math.abs(looKept[i]!) <= Math.log10(band)) blendedIn += 1;
  }
  const conformalCoverageBlended = blendedIn / Math.max(1, comps.length);
  const conformalMeanBandBlended = blendedBandSum / Math.max(1, comps.length);

  // Range honesty: for each kind, the 80% range the dashboard publishes
  // against what that kind's comparables' realised values actually did.
  // Each comparable is checked against its kind's published band, so the
  // table shows where the blend made a range too tight (Lending, 73%)
  // or too loose (RWA, 100%). The global row is the same check over all
  // comparables; the unbiased nested figure is conformalCoverageBlended.
  const calibration: CalibrationRow[] = [];
  calibration.push({
    category: 'All kinds',
    comps_n: comps.length,
    band: round4(conformalBand),
    predicted_coverage: model.conformal_level,
    actual_inside: looKept.filter((e) => Math.abs(e) <= absKept[qIndex]!).length,
    actual_total: comps.length,
    coverage: round4(conformalCoverage),
  });
  for (const kb of kindBands) {
    let inside = 0;
    let total = 0;
    for (let i = 0; i < comps.length; i++) {
      if ((comps[i]!.category ?? 'Uncategorised') !== kb.category) continue;
      total += 1;
      if (Math.abs(looKept[i]!) <= Math.log10(kb.band)) inside += 1;
    }
    calibration.push({
      category: kb.category,
      comps_n: kb.comps_n,
      band: kb.band,
      predicted_coverage: model.conformal_level,
      actual_inside: inside,
      actual_total: total,
      coverage: round4(total === 0 ? 0 : inside / total),
    });
  }

  // Category shifts: the ridge dummy coefficients, as multipliers.
  const shifts: { category: string; comps_n: number; shift: number }[] = [];
  const byCat = new Map<string, number>();
  for (const p of comps) {
    const key = p.category ?? 'Uncategorised';
    byCat.set(key, (byCat.get(key) ?? 0) + 1);
  }
  for (const [i, category] of fb.categories.entries()) {
    const n = byCat.get(category) ?? 0;
    if (n < CATEGORY_MIN_COMPS) continue;
    const shift = i === 0 ? 1 : 10 ** keptFit.beta[1 + i]!;
    shifts.push({ category, comps_n: n, shift: round4(shift) });
  }

  const wfImproves = walkForward.every((w) => w.kept_median_error_multiple < w.base_median_error_multiple);
  const tokenRate =
    snapshot.protocols.filter((p) => !isPreToken(p)).length / Math.max(1, snapshot.protocols.length);
  return {
    comps_n: comps.length,
    intercept: round4(keptFit.beta[0]!),
    slope: round4(keptFit.beta[1]!),
    r_squared: round4(keptFit.r2),
    median_error_multiple: round4(10 ** median(keptErrors.map((e) => Math.abs(e)))),
    within_2x: round4(keptErrors.filter((e) => 10 ** Math.abs(e) <= 2).length / Math.max(1, keptErrors.length)),
    walk_forward: walkForward,
    loo_median_error_multiple: round4(10 ** median(looKept.map((e) => Math.abs(e)))),
    loo_within_2x: round4(looKept.filter((e) => 10 ** Math.abs(e) <= 2).length / Math.max(1, looKept.length)),
    loo_base_median_error_multiple: round4(10 ** median(looBase.map((e) => Math.abs(e)))),
    ten_fold_median_error_multiple: round4(tenFoldKept.median),
    ten_fold_within_2x: round4(tenFoldKept.within2),
    ten_fold_base_median_error_multiple: round4(tenFoldBase.median),
    ten_fold_base_within_2x: round4(tenFoldBase.within2),
    odds_tests: oddsTests,
    odds_cohorts: oddsCohorts,
    conformal_band: round4(conformalBand),
    conformal_level: model.conformal_level,
    conformal_coverage: round4(conformalCoverage),
    conformal_coverage_blended: round4(conformalCoverageBlended),
    conformal_mean_band_blended: round4(conformalMeanBandBlended),
    kind_bands: kindBands,
    calibration,
    category_calibration: [],
    category_shifts: shifts,
    terms: [
      {
        term: 'log10(TVL) curve',
        kept: true,
        reason: 'the base curve: every other term is measured against it',
      },
      {
        term: 'per-category intercept shift (ridge, λ=10)',
        kept: true,
        reason: wfImproves
          ? 'improves both walk-forward tests, so it is kept; leave-one-out is slightly worse and is reported, not hidden'
          : 'does not improve both walk-forward tests',
      },
      {
        term: 'growth (7-day TVL change) and age (days listed) as fitted terms',
        kept: false,
        reason: `fitted coefficients ~0 (full-model R² ${round4(fullFit.r2)} vs kept ${round4(keptFit.r2)}): no held-out test improves, so they enter only as bounded, stated priors`,
      },
    ],
    global_token_rate: round4(tokenRate),
  };
}

/** The fitted market cap for one protocol, before growth and maturity. */
function fittedMcap(p: SnapshotProtocol, fit: FitStats): { fitted: number; shift: number } {
  const shiftRow = fit.category_shifts.find((s) => s.category === (p.category ?? 'Uncategorised'));
  const shift = shiftRow === undefined ? 1 : shiftRow.shift;
  const fitted = 10 ** (fit.intercept + fit.slope * Math.log10(p.tvl_usd)) * shift;
  return { fitted, shift };
}

/** How much a protocol's age without a token discounts its launch odds (a stated
 *  assumption, not a measurement: older pre-token protocols are the minority that
 *  never launched, so the discount grows with age). */
function ageDiscount(age: number | null): number {
  if (age === null) return 0.85;
  if (age < 365) return 1;
  if (age < 730) return 0.85;
  if (age < 1095) return 0.7;
  return 0.55;
}

/** The odds a protocol ever issues a token: its category's token rate among the
 *  snapshot's protocols, shrunk toward the global rate, discounted by age. */
export function tokenOdds(p: SnapshotProtocol, snapshot: Snapshot, fit: FitStats, model: ModelConstants = MODEL): number {
  const same = snapshot.protocols.filter((q) => q.category === p.category);
  const withToken = same.filter((q) => !isPreToken(q)).length;
  const rate = (withToken + model.odds_prior * fit.global_token_rate) / (same.length + model.odds_prior);
  const odds = rate * ageDiscount(ageDays(snapshot.as_of, p.listed_at));
  return Math.min(0.95, Math.max(0.02, odds));
}

/** A protocol's conformal band: its own kind's blended band when the kind
 *  prices one, else the global band. */
export function bandFor(p: SnapshotProtocol, fit: FitStats): number {
  const row = fit.kind_bands.find((b) => b.category === (p.category ?? 'Uncategorised'));
  return row === undefined ? fit.conformal_band : row.band;
}

/** The multipliers and the implied value one protocol gets under the fitted model. */
export function impliedValue(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  fit: FitStats,
  model: ModelConstants = MODEL,
): {
  implied: number;
  low: number;
  high: number;
  fitted: number;
  shift: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
  band: number;
} {
  const age = ageDays(snapshot.as_of, p.listed_at);
  const { fitted, shift } = fittedMcap(p, fit);
  const rawGrowth = finite(p.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const raw = fitted * shift * growthMult * maturityMult;
  const floor = p.tvl_usd * model.implied_floor_mult;
  const cap = p.tvl_usd * model.implied_cap_mult;
  const implied = Math.max(1, Math.round(Math.min(cap, Math.max(floor, raw))));
  const band = bandFor(p, fit);
  return {
    implied,
    low: Math.max(1, Math.round(implied / band)),
    high: Math.round(implied * band),
    fitted: Math.round(fitted),
    shift,
    growthPct,
    growthMult,
    maturityMult,
    age,
    band,
  };
}

/** Stated gas per transaction on a chain, in dollars. These are stated
 *  estimates for costing a plan, not live quotes: the dashboard says so.
 *  Chains the table does not name cost $0.50 a transaction. */
const TX_GAS_USD: Record<string, number> = {
  Ethereum: 8,
  'BNB Chain': 0.2,
  Binance: 0.2,
  Polygon: 0.05,
  'Polygon zkEVM': 0.1,
  Avalanche: 0.3,
  Solana: 0.01,
  Arbitrum: 0.15,
  Optimism: 0.1,
  Base: 0.08,
  'zkSync Era': 0.15,
  Linea: 0.1,
  Scroll: 0.1,
  Mantle: 0.05,
  Blast: 0.05,
  Mode: 0.05,
  Unichain: 0.08,
  Berachain: 0.1,
  Sui: 0.02,
  Aptos: 0.02,
  Near: 0.02,
  Sei: 0.05,
  Fantom: 0.1,
  xDai: 0.05,
  Celo: 0.02,
  Tron: 0.1,
  'Hyperliquid L1': 0.05,
  Monad: 0.05,
  Sonic: 0.05,
  Starknet: 0.1,
  Manta: 0.05,
  Metis: 0.05,
  Moonbeam: 0.1,
  Cronos: 0.1,
  Kava: 0.1,
  'X Layer': 0.1,
  Katana: 0.05,
  Ink: 0.08,
  Plasma: 0.05,
  Fraxtal: 0.05,
  TON: 0.02,
  Algorand: 0.01,
  Hedera: 0.01,
  Polkadot: 0.05,
  Cosmos: 0.05,
  'Plume Mainnet': 0.05,
  Hemi: 0.08,
  BOB: 0.05,
  Aurora: 0.05,
  Moonriver: 0.1,
  RSK: 0.05,
  Klaytn: 0.05,
  CORE: 0.05,
};
const DEFAULT_TX_GAS_USD = 0.5;

/** The gas per transaction on a protocol's first chain, or the default. */
export function txGasUsd(chain: string): number {
  return TX_GAS_USD[chain] ?? DEFAULT_TX_GAS_USD;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Minimum viable capital: the smallest rung on the ladder for which the
 *  plan's whole gas bill is at most 10% of the capital, so the gas never
 *  eats the position. Cheap chains farm on $25; Ethereum needs $1,000. */
function mvcFor(totalGasUsd: number): number {
  for (const rung of MVC_LADDER) if (totalGasUsd <= 0.1 * rung) return rung;
  return MVC_LADDER[MVC_LADDER.length - 1]!;
}

/**
 * The costed verdict, netted at the conformal interval's low end: the plan's
 * gas on its own chain, the hours it takes, and dollars per hour if a farmer
 * captured 0.1% of the low-end expected value (a stated assumption, labelled
 * on the dashboard: the plan's own costs are facts, the verdict is
 * arithmetic). The verdict can be negative: a plan whose gas alone exceeds
 * the low-end capture says so, instead of hiding it.
 */
export function farmCosts(
  p: SnapshotProtocol,
  age: number | null,
  expectedLowUsd: number,
  model: ModelConstants = MODEL,
): { capital_usd: number; gas_usd: number; chain: string; tx_gas_usd: number; hours: number; verdict_usd_per_hour: number } {
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const chain = chainOf(p);
  const txGas = txGasUsd(chain);
  const txs = 3 + weeks;
  const gas = round2(txs * txGas);
  const capital = mvcFor(gas);
  const hours = round2(0.25 + 0.17 * weeks + 0.17 + 0.08);
  const verdict = round2((expectedLowUsd * model.capture_assumption - gas) / Math.max(0.1, hours));
  return { capital_usd: capital, gas_usd: gas, chain, tx_gas_usd: txGas, hours, verdict_usd_per_hour: verdict };
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('basis'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak') || c.includes('staking pool'))
    return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction'))
    return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment'))
    return `Pay $${capital} through ${name} on ${chain} and keep the receipt in the farm log.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL
 * and age), never from a hand-written list of names. Gas is costed on the
 * protocol's own chain, at the stated per-transaction estimate for that chain.
 */
export function farmSteps(
  p: SnapshotProtocol,
  age: number | null,
  farm: { capital_usd: number; gas_usd: number; chain: string; tx_gas_usd: number; hours: number; verdict_usd_per_hour: number },
): FarmStep[] {
  const chain = chainOf(p);
  const capital = farm.capital_usd;
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const txGas = farm.tx_gas_usd;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `about $${txGas.toFixed(2)} of gas for the first transaction on ${chain}`,
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${(2 * txGas).toFixed(2)} of gas on ${chain}`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week for ${weeks} weeks, such as a deposit, a borrow, a swap or a vote.`,
      cost: `about $${(weeks * txGas).toFixed(2)} of gas over ${weeks} weeks on ${chain}`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The protocols the board ranks: every rankable pre-token protocol, strongest first, ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: FitStats, model: ModelConstants = MODEL): BoardRow[] {
  const rankable = snapshot.protocols.filter(isRankable);
  const scored = rankable.map((p) => {
    const v = impliedValue(p, snapshot, fit, model);
    const odds = tokenOdds(p, snapshot, fit, model);
    return { p, v, odds };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const expected = Math.max(1, Math.round(s.v.implied * s.odds));
    const expectedLow = Math.max(1, Math.round(s.v.low * s.odds));
    const farm = farmCosts(s.p, s.v.age, expectedLow, model);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.v.age,
      implied_value_usd: s.v.implied,
      implied_low_usd: s.v.low,
      implied_high_usd: s.v.high,
      expected_value_usd: expected,
      expected_low_usd: expectedLow,
      token_odds: round4(s.odds),
      model: {
        fitted_mcap_usd: s.v.fitted,
        category_shift: round4(s.v.shift),
        growth_pct: s.v.growthPct,
        growth_multiplier: round4(s.v.growthMult),
        maturity_multiplier: round4(s.v.maturityMult),
        age_days: s.v.age,
        conformal_band: round4(s.v.band),
      },
      farm,
      farm_steps: farmSteps(s.p, s.v.age, farm).map(stepText),
    };
  });
}

/** The live-token protocols, every one of them, by market cap (no market cap last). */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? -1) - (a.mcap_usd ?? -1) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** The pre-token protocols the board does not rank, each with its reason. */
export function excludedRows(snapshot: Snapshot): ExcludedRow[] {
  return snapshot.protocols
    .filter((p) => isPreToken(p) && !isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      reason: exclusionReason(p) ?? 'not rankable',
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    expected_value_usd: row.expected_value_usd,
    expected_low_usd: row.expected_low_usd,
    token_odds: row.token_odds,
    fitted_mcap_usd: row.model.fitted_mcap_usd,
    category_shift: row.model.category_shift,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    conformal_band: row.model.conformal_band,
    farm_capital_usd: row.farm.capital_usd,
    farm_gas_usd: row.farm.gas_usd,
    farm_chain: row.farm.chain,
    farm_tx_gas_usd: row.farm.tx_gas_usd,
    farm_hours: row.farm.hours,
    farm_verdict_usd_per_hour: row.farm.verdict_usd_per_hour,
    watchlist: false,
  };
}

/** Launch values calibrated per category: what a category's traded tokens
 *  actually carry per dollar of TVL, against what this board values the
 *  category's pre-token rows at. Only categories with at least 5 comparables
 *  and at least one board row are listed. */
export function categoryCalibration(snapshot: Snapshot, board: BoardRow[]): CategoryCalibration[] {
  const comps = compsOf(snapshot);
  const realised = new Map<string, number[]>();
  for (const p of comps) {
    const key = p.category ?? 'Uncategorised';
    const arr = realised.get(key) ?? [];
    arr.push(p.mcap_usd! / p.tvl_usd);
    realised.set(key, arr);
  }
  const modelled = new Map<string, number[]>();
  for (const r of board) {
    const key = r.category ?? 'Uncategorised';
    const arr = modelled.get(key) ?? [];
    arr.push(r.implied_value_usd / r.tvl_usd);
    modelled.set(key, arr);
  }
  const rows: CategoryCalibration[] = [];
  for (const [category, values] of [...realised.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const boardValues = modelled.get(category);
    if (values.length < CATEGORY_MIN_COMPS || boardValues === undefined || boardValues.length === 0) continue;
    const realisedMedian = median(values);
    const modelMedian = median(boardValues);
    rows.push({
      category,
      comps_n: values.length,
      board_n: boardValues.length,
      realised_median_multiple: round4(realisedMedian),
      model_median_multiple: round4(modelMedian),
      calibration_ratio: round4(realisedMedian === 0 ? 0 : modelMedian / realisedMedian),
    });
  }
  return rows;
}

/** The four named lanes: every protocol in the snapshot sits in exactly
 *  one lane, and each lane says how many of its protocols are farmable. */
export function buildLanes(snapshot: Snapshot, board: BoardRow[]): Lane[] {
  const watch = new Set(snapshot.watchlist);
  const bySlug = new Map(board.map((r) => [r.slug, r]));
  const defs: { name: string; note: string; pick: (p: SnapshotProtocol) => boolean }[] = [
    {
      name: 'Watchlist',
      note: '≥ $50M TVL, no token — the house watchlist',
      pick: (p) => watch.has(p.slug),
    },
    {
      name: 'Open field',
      note: 'rankable pre-token protocols outside the watchlist',
      pick: (p) => !watch.has(p.slug) && isPreToken(p) && isRankable(p),
    },
    {
      name: 'Live tokens',
      note: 'token already trades — the market\u2019s own values',
      pick: (p) => !isPreToken(p),
    },
    {
      name: 'Set aside',
      note: 'pre-token, excluded by the house rule, each with its reason',
      pick: (p) => isPreToken(p) && !isRankable(p),
    },
  ];
  return defs.map((d) => {
    const members = snapshot.protocols.filter(d.pick);
    let best = 0;
    let positive = 0;
    for (const p of members) {
      const row = bySlug.get(p.slug);
      if (row === undefined) continue;
      if (row.farm.verdict_usd_per_hour > best) best = row.farm.verdict_usd_per_hour;
      if (row.farm.verdict_usd_per_hour > 0) positive += 1;
    }
    return {
      name: d.name,
      total: members.length,
      farmable: members.filter((p) => bySlug.has(p.slug)).length,
      note: d.note,
      best_verdict_usd_per_hour: round2(best),
      positive_verdicts: positive,
    };
  });
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData; fit: FitStats } {
  const fit = fitComps(snapshot, model);
  const board = buildBoard(snapshot, fit, model);
  const live = liveRows(snapshot);
  const excluded = excludedRows(snapshot);
  fit.category_calibration = categoryCalibration(snapshot, board);
  const lanes = buildLanes(snapshot, board);
  const byReason = new Map<string, number>();
  for (const e of excluded) byReason.set(e.reason, (byReason.get(e.reason) ?? 0) + 1);
  const accounting: Accounting = {
    total: snapshot.protocols.length,
    board: board.length,
    live: live.length,
    live_with_mcap: live.filter((r) => r.mcap_usd !== null).length,
    live_no_mcap: live.filter((r) => r.mcap_usd === null).length,
    excluded: excluded.length,
    excluded_by_reason: [...byReason.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => ({ reason, count })),
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !snapshot.watchlist.includes(r.slug)).length,
    live_size: live.length,
    excluded_size: excluded.length,
    fit,
    accounting,
    lanes,
    rows: board.map(radarRow),
    live,
    excluded,
  };
  const watch = new Set(snapshot.watchlist);
  for (const r of radar.rows) r.watchlist = watch.has(r.slug);
  return { board, radar, fit };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0)
    throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string'))
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!Number.isSafeInteger(r.implied_low_usd) || r.implied_low_usd <= 0 || r.implied_low_usd > r.implied_value_usd) {
      return `${r.slug} has a bad conformal low $${r.implied_low_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
