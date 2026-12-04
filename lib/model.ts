// Token Radar's model (radar-7): a comps-fitted valuation with every term
// tested held-out before it is kept, per-protocol launch odds fitted the
// same way, and farm economics a reader can check.
//
// The board ranks pre-token protocols by an implied launch value fitted from
// the snapshot itself: the live-token protocols are the comparables. The
// implied value is the value if a token launches, times the chance it ever
// launches one — so the number on the board is the expected value, and the
// value-if-launches sits beside it, not the other way round.
//
// What radar-7 changes over radar-6, and why:
//
//   1. The token odds are a fitted logit, not a category rate. Radar-6's
//      odds were one shrunk rate per category (three buckets on the cover:
//      18/32/44%), which scored Brier 0.2998/0.2691 on the two
//      walk-forwards. The logit fits log TVL, log age without a token,
//      7-day growth and log chain count plus dummies for the 12 big
//      categories, ridge lambda 15, standardised on the training set. It
//      scores Brier 0.265/0.242 walk-forward and 0.210 on 5-fold CV —
//      against 0.321/0.299 global and 0.323/0.282 category on the same
//      tests — so every row now carries its own odds, and the detail view
//      breaks them down per factor. Age is the strongest signal (token
//      rate 26% under 180 days listed, 84% over 1,500 days), then growth,
//      chain count and size. The odds are a propensity from the peers'
//      record, not a launch probability: an old protocol with no token is
//      one that has not launched in years, and the dashboard says so.
//   2. The board is ranked by the odds-weighted implied value, so the
//      rows the odds lift — big, old protocols — rise, and the farm
//      verdicts are re-gated on the new odds. The value model itself is
//      unchanged (median L1 fit, lambda 7): WF Jan x2.18, Jun x3.64,
//      LOO x3.44, ten-fold x3.31; band x10.64; coverage 80.7%.
//   3. Range honesty now reports the P25-P75 band too: the share of
//      comparables whose realised value falls inside the printed
//      P25-P75 range (about half by construction), next to the 80% range's
//      81% — shown only when it clears 45%, never faked.
//
// What radar-6 established is kept: the four named lanes, the
// range-honesty calibration table, per-category launch-value calibration,
// the integrity strip, farm economics variant C (drop = implied x drop
// share x deposit/(TVL+deposit), minus gas and the T-bill return), and
// the 7/7 gate. Growth and age as fitted terms in the VALUE model are
// still not kept (coefficients ~0, no held-out test improves); they
// enter the value only as bounded, stated priors — and the odds, where
// they do earn their place.
//
// The error is wide and the dashboard says so: the median held-out error
// is a few times either way. That is why every row carries a range —
// P25-P75 and P10-P90 from the leave-one-out residuals — plus token odds
// and an expected value, and why the farm verdict is built from the
// expected drop, not the headline value.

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
  l1_lambda: number;
  conformal_level: number;
  drop_share: number;
  horizon_weeks: number;
  tbill_rate: number;
  farm_min_hourly_usd: number;
  plan_size_fraction: number;
  deposit_cap_usd: number;
  deposit_floor_usd: number;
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
  l1_lambda: 7,
  conformal_level: 0.8,
  drop_share: 0.07,
  horizon_weeks: 12,
  tbill_rate: 0.04,
  farm_min_hourly_usd: 25,
  plan_size_fraction: 0.0002,
  deposit_cap_usd: 10000,
  deposit_floor_usd: 50,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-7';

/** Ridge penalty for the token-odds logit, chosen on the held-out grid:
 *  lambda 15 passes all three odds gates (WF Jan <= 0.27, WF Jun <= 0.26,
 *  5-fold CV <= 0.22) with margin, and lambda 20 does too; lambda 10 and
 *  below fail the June walk-forward, lambda 1 fails January. */
export const ODDS_LAMBDA = 15;

/** A category gets its own odds dummy only with this many protocols in the
 *  odds universe (listed_at present); smaller categories ride the numeric
 *  features alone. */
export const ODDS_BIG_CATEGORY_MIN = 15;

/** P25-P75 honesty is only shown on the dashboard at or above this share. */
export const P25_75_SHOW_MIN = 0.45;

/** Minimum comparables for a category to be named in the shifts table. */
export const CATEGORY_MIN_COMPS = 5;

/** Minimum comparables for a category to price its own conformal band. */
export const BAND_MIN_COMPS = 8;

/** Bootstrap refits behind each row's rank range. */
export const BOOTSTRAP_REFITS = 100;

/** One row's token odds broken down per factor: the odds the logit gives
 *  when only that factor moves off its training mean (other features at
 *  their mean, no category), so a reader can see which factor pulls the
 *  odds up or down. `full` is the row's actual odds. */
export interface OddsBreakdown {
  age: number;
  size: number;
  growth: number;
  chains: number;
  family: number;
  full: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A farm verdict: FARM beats the T-bill and $25 an hour; SKIP nets nothing after fees. */
export type FarmVerdict = 'FARM' | 'MARGINAL' | 'SKIP';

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
  implied_p25_usd: number;
  implied_p75_usd: number;
  implied_p10_usd: number;
  implied_p90_usd: number;
  rank_lo: number;
  rank_hi: number;
  expected_value_usd: number;
  expected_low_usd: number;
  token_odds: number;
  /** Value if a token launches, before the odds are applied: the fitted
   *  value the board used to rank by in radar-6, now shown beside the
   *  odds-weighted implied value. */
  launch_value_usd: number;
  odds_breakdown: OddsBreakdown;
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
    deposit_usd: number;
    drop_usd: number;
    gas_usd: number;
    opp_cost_usd: number;
    net_usd: number;
    verdict: FarmVerdict;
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
  implied_p25_usd: number;
  implied_p75_usd: number;
  implied_p10_usd: number;
  implied_p90_usd: number;
  rank_lo: number;
  rank_hi: number;
  expected_value_usd: number;
  expected_low_usd: number;
  token_odds: number;
  launch_value_usd: number;
  odds_breakdown: OddsBreakdown;
  fitted_mcap_usd: number;
  category_shift: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  conformal_band: number;
  farm_deposit_usd: number;
  farm_drop_usd: number;
  farm_gas_usd: number;
  farm_opp_cost_usd: number;
  farm_net_usd: number;
  farm_verdict: FarmVerdict;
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

/** One row of the sequential term table: each term added in order, tested held-out. */
export interface TermTest {
  term: string;
  kept: boolean;
  loo_median_error_multiple: number;
  wf_jan_median_error_multiple: number;
  wf_jun_median_error_multiple: number;
}

/** One held-out test of the token odds: train the odds on protocols
 *  listed before a cut, predict token status after it. `kept_brier` is
 *  the fitted logit, the odds the board uses; `logit_brier` repeats it
 *  so the dashboard can name the column honestly. */
export interface OddsTest {
  test: string;
  n: number;
  base_rate: number;
  global_brier: number;
  category_brier: number;
  kept_brier: number;
  logit_brier: number;
}

/** The token odds' 5-fold cross-validation (one seeded shuffle, 5 folds):
 *  the third held-out odds test, beside the two walk-forwards. */
export interface OddsCv {
  folds: number;
  global_brier: number;
  category_brier: number;
  logit_brier: number;
  fold_briers: number[];
}

/** One age band and its token rate: the empirical basis for the age
 *  logic the dashboard states next to the odds. */
export interface OddsAgeBand {
  band: string;
  n: number;
  with_token: number;
  token_rate: number;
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
  loo_q10: number;
  loo_q25: number;
  loo_q75: number;
  loo_q90: number;
  /** Share of comparables whose realised value falls inside the printed
   *  P25-P75 range (leave-one-out errors between the 25th and 75th
   *  percentile); shown on the dashboard only at or above 45%. */
  range_honesty_p25_75: number;
  term_tests: TermTest[];
  odds_tests: OddsTest[];
  odds_cv: OddsCv;
  odds_cohorts: OddsCohort[];
  odds_age_bands: OddsAgeBand[];
  /** The fitted odds logit, so the dashboard can name its features and
   *  coefficients and the detail view can break the odds down per factor. */
  odds_model: {
    lambda: number;
    features: string[];
    big_categories: string[];
    beta: number[];
    mu: number[];
    sd: number[];
  };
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

/** How the board's farm verdicts fall out. */
export interface FarmCounts {
  farm: number;
  marginal: number;
  skip: number;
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
  farm_counts: FarmCounts;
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

/** A sorted sample's quantile by linear interpolation. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** A small deterministic PRNG (mulberry32): every shuffle and bootstrap
 *  draw in this file comes from a fixed seed, so two runs agree byte for byte. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

/**
 * Median (L1) regression by iteratively reweighted least squares, the
 * radar-6 fit. Start from the ridge fit, then reweight each row by
 * 1/max(|residual|, 0.05) and refit the ridge system, until the coefficients
 * stop moving (1e-10) or 30 rounds pass. A warm start (a beta from a
 * neighbouring fit) converges in a few rounds, which is what makes the
 * leave-one-out and bootstrap refits affordable. The penalty is the same
 * lambda on every coefficient but the intercept, so the L1 fit and the ridge
 * term table below are the same spec with a different loss.
 */
function l1Fit(
  xs: number[][],
  ys: number[],
  lambda: number,
  start: number[] | null = null,
): { beta: number[]; r2: number } | null {
  const n = xs.length;
  const k = xs[0]!.length;
  let beta = start !== null ? [...start] : ridgeFit(xs, ys, lambda)?.beta ?? null;
  if (beta === null) return null;
  const predict = (b: number[], x: number[]): number => {
    let s = 0;
    for (let j = 0; j < k; j++) s += b[j]! * x[j]!;
    return s;
  };
  for (let round = 0; round < 30; round++) {
    const w: number[] = [];
    for (let t = 0; t < n; t++) w.push(1 / Math.max(Math.abs(ys[t]! - predict(beta, xs[t]!)), 0.05));
    const xtx: number[][] = [];
    for (let i = 0; i < k; i++) {
      const row: number[] = [];
      for (let j = 0; j < k; j++) {
        let s = 0;
        for (let t = 0; t < n; t++) s += w[t]! * xs[t]![i]! * xs[t]![j]!;
        if (i === j && i > 0) s += lambda;
        row.push(s);
      }
      xtx.push(row);
    }
    const xty: number[] = [];
    for (let i = 0; i < k; i++) {
      let s = 0;
      for (let t = 0; t < n; t++) s += w[t]! * xs[t]![i]! * ys[t]!;
      xty.push(s);
    }
    const next = solveLinear(xtx, xty);
    if (next === null) return null;
    let moved = 0;
    for (let j = 0; j < k; j++) moved = Math.max(moved, Math.abs(next[j]! - beta[j]!));
    beta = next;
    if (moved < 1e-10) break;
  }
  let ssr = 0;
  let sst = 0;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  for (let t = 0; t < n; t++) {
    ssr += (ys[t]! - predict(beta, xs[t]!)) ** 2;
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
 *  and full model (kept + growth + age), plus a chain-count variant for the
 *  term table. Categories are the comparables' own, sorted, the first one
 *  the reference level. */
function featureBuilders(comps: SnapshotProtocol[], asOf: string): {
  categories: string[];
  base: (p: SnapshotProtocol) => number[];
  kept: (p: SnapshotProtocol) => number[];
  full: (p: SnapshotProtocol) => number[];
  chainCount: (p: SnapshotProtocol) => number[];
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
  const chainCount = (p: SnapshotProtocol): number[] => [...kept(p), Math.log10(1 + p.chains.length)];
  return { categories, base, kept, full, chainCount };
}

/** Median error multiple and within-2x share of a fitted spec on a test set. */
function testErrors(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  build: (p: SnapshotProtocol) => number[],
  lambda: number,
  l1: boolean,
  warm: number[] | null = null,
): { median: number; within2: number; errors: number[] } | null {
  const fit = l1
    ? l1Fit(
        train.map(build),
        train.map((p) => Math.log10(p.mcap_usd!)),
        lambda,
        warm,
      )
    : ridgeFit(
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
  const l1Lambda = model.l1_lambda;
  const y = comps.map((p) => Math.log10(p.mcap_usd!));

  const baseFit = ridgeFit(comps.map(fb.base), y, 0)!;
  const keptFit = l1Fit(comps.map(fb.kept), y, l1Lambda)!;
  const fullFit = ridgeFit(comps.map(fb.full), y, lambda)!;

  const predictWith = (beta: number[], build: (p: SnapshotProtocol) => number[], p: SnapshotProtocol): number => {
    const x = build(p);
    let pred = 0;
    for (let j = 0; j < x.length; j++) pred += beta[j]! * x[j]!;
    return pred;
  };
  const keptErrors = comps.map((p) => Math.log10(p.mcap_usd!) - predictWith(keptFit.beta, fb.kept, p));

  // Walk-forward, twice: fit on protocols listed before the cut, test the rest.
  const walkForward: HeldOutTest[] = [];
  for (const cut of ['2025-01-01', '2025-06-01']) {
    const cutMs = Date.parse(`${cut}T00:00:00Z`);
    const train = comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < cutMs);
    const test = comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= cutMs);
    const baseTest = train.length >= 10 && test.length >= 5 ? testErrors(train, test, fb.base, 0, false) : null;
    const keptTest =
      train.length >= 10 && test.length >= 5 ? testErrors(train, test, fb.kept, l1Lambda, true, keptFit.beta) : null;
    walkForward.push({
      test: `Walk-forward (fit listed before ${cut.slice(0, 7)}, test after)`,
      n: test.length,
      base_median_error_multiple: round4(baseTest === null ? 0 : baseTest.median),
      kept_median_error_multiple: round4(keptTest === null ? 0 : keptTest.median),
      base_within_2x: round4(baseTest === null ? 0 : baseTest.within2),
      kept_within_2x: round4(keptTest === null ? 0 : keptTest.within2),
    });
  }

  // Leave-one-out for the base curve and the kept (L1) model, warm-started
  // from the full fit so each refit converges in a few rounds.
  const looOf = (
    build: (p: SnapshotProtocol) => number[],
    lam: number,
    l1: boolean,
    warm: number[] | null,
  ): number[] => {
    const errs: number[] = [];
    for (let i = 0; i < comps.length; i++) {
      const train = comps.filter((_, j) => j !== i);
      const t = testErrors(train, [comps[i]!], build, lam, l1, warm);
      if (t !== null) errs.push(t.errors[0]!);
    }
    return errs;
  };
  const looBase = looOf(fb.base, 0, false, null);
  const looKept = looOf(fb.kept, l1Lambda, true, keptFit.beta);

  // Ten-fold cross-validation, five seeded shuffles, the mean of the five
  // medians: the same protocol the v6 experiment used, so the dashboard's
  // number and the experiment's agree.
  const tenFoldOf = (build: (p: SnapshotProtocol) => number[], lam: number, l1: boolean, warm: number[] | null): { median: number; within2: number } => {
    const medians: number[] = [];
    const within2s: number[] = [];
    for (let seed = 0; seed < 5; seed++) {
      const rnd = mulberry32(seed);
      const order = comps.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const tmp = order[i]!;
        order[i] = order[j]!;
        order[j] = tmp;
      }
      const errs: number[] = [];
      for (let k = 0; k < 10; k++) {
        const testIdx = new Set(order.filter((_, i) => i % 10 === k));
        const train = comps.filter((_, i) => !testIdx.has(i));
        const test = comps.filter((_, i) => testIdx.has(i));
        const t = testErrors(train, test, build, lam, l1, warm);
        if (t !== null) errs.push(...t.errors);
      }
      medians.push(10 ** median(errs.map((e) => Math.abs(e))));
      within2s.push(errs.filter((e) => 10 ** Math.abs(e) <= 2).length / Math.max(1, errs.length));
    }
    return { median: medians.reduce((s, m) => s + m, 0) / medians.length, within2: within2s.reduce((s, w) => s + w, 0) / within2s.length };
  };
  const tenFoldBase = tenFoldOf(fb.base, 0, false, null);
  const tenFoldKept = tenFoldOf(fb.kept, l1Lambda, true, keptFit.beta);

  // The sequential term table, ridge fits: flat median, + size curve,
  // + category shift, then growth, age and chain count, each tested held-out.
  // A term is kept only when it improves BOTH walk-forward tests over the
  // spec before it.
  const termSpecs: { term: string; build: (p: SnapshotProtocol) => number[] }[] = [
    { term: 'flat median', build: () => [1] },
    { term: '+ size curve', build: fb.base },
    { term: '+ category effect', build: fb.kept },
    { term: '+ 7-day growth', build: (p) => [...fb.kept(p), Math.log10(2 + Math.min(120, Math.max(-90, finite(p.change_7d, 0))) / 100)] },
    { term: '+ age listed', build: (p) => [...fb.kept(p), Math.log10((ageDays(snapshot.as_of, p.listed_at) ?? 365) + 1)] },
    { term: '+ chain count', build: fb.chainCount },
  ];
  const termTests: TermTest[] = [];
  let prevWfJan = Infinity;
  let prevWfJun = Infinity;
  let prevLoo = Infinity;
  for (const spec of termSpecs) {
    const loo = looOf(spec.build, spec.build === fb.base ? 0 : lambda, false, null);
    const wfJan = testErrors(
      comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < Date.parse('2025-01-01T00:00:00Z')),
      comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= Date.parse('2025-01-01T00:00:00Z')),
      spec.build,
      spec.build === fb.base ? 0 : lambda,
      false,
    );
    const wfJun = testErrors(
      comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < Date.parse('2025-06-01T00:00:00Z')),
      comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= Date.parse('2025-06-01T00:00:00Z')),
      spec.build,
      spec.build === fb.base ? 0 : lambda,
      false,
    );
    const looMed = 10 ** median(loo.map((e) => Math.abs(e)));
    const janMed = wfJan === null ? 0 : wfJan.median;
    const junMed = wfJun === null ? 0 : wfJun.median;
    const kept = termTests.length === 0 ? true : janMed < prevWfJan && junMed < prevWfJun;
    termTests.push({
      term: spec.term,
      kept,
      loo_median_error_multiple: round4(looMed),
      wf_jan_median_error_multiple: round4(janMed),
      wf_jun_median_error_multiple: round4(junMed),
    });
    prevWfJan = janMed;
    prevWfJun = junMed;
    prevLoo = looMed;
  }
  void prevLoo;

  // The token odds, tested held-out three ways. The kept odds are a fitted
  // logit — log TVL, log age without a token, 7-day growth, log chain
  // count, plus dummies for the big categories, ridge lambda 15,
  // standardised on the training set — scored against the global rate and
  // the shrunk category rate radar-6 kept. Walk-forward twice (train on
  // protocols listed before the cut, test after), plus 5-fold CV on one
  // seeded shuffle. Same protocol as the study, so the dashboard's
  // numbers and the study's agree.
  const oddsUniverse = snapshot.protocols.filter((p) => p.listed_at !== null);
  const oddsBigCats = [...new Set(oddsUniverse.map((p) => p.category ?? 'Uncategorised'))]
    .filter((c) => oddsUniverse.filter((p) => (p.category ?? 'Uncategorised') === c).length >= ODDS_BIG_CATEGORY_MIN)
    .sort();
  const oddsFeatures = (p: SnapshotProtocol): number[] => oddsFeaturesOf(p, snapshot.as_of, oddsBigCats);
  const logitFit = (
    xs: number[][],
    ys: number[],
    lambda: number,
  ): { beta: number[]; mu: number[]; sd: number[] } | null => {
    const k = xs[0]!.length;
    const mu: number[] = [];
    const sd: number[] = [];
    for (let j = 0; j < k; j++) {
      const col = xs.map((x) => x[j]!);
      const m = col.reduce((s, v) => s + v, 0) / col.length;
      const variance = col.reduce((s, v) => s + (v - m) * (v - m), 0) / col.length;
      mu.push(j === 0 ? 0 : m);
      sd.push(j === 0 ? 1 : Math.sqrt(variance) + 1e-9);
    }
    const standardised = xs.map((x) => x.map((v, j) => (v - mu[j]!) / sd[j]!));
    let beta = new Array<number>(k).fill(0);
    for (let iter = 0; iter < 60; iter++) {
      const probs = standardised.map((x) => {
        let z = 0;
        for (let j = 0; j < k; j++) z += beta[j]! * x[j]!;
        return 1 / (1 + Math.exp(-Math.min(30, Math.max(-30, z))));
      });
      const grad: number[] = new Array<number>(k).fill(0);
      const hess: number[][] = [];
      for (let i = 0; i < k; i++) hess.push(new Array<number>(k).fill(0));
      for (let t = 0; t < xs.length; t++) {
        const w = probs[t]! * (1 - probs[t]!) + 1e-6;
        for (let i = 0; i < k; i++) {
          grad[i]! += standardised[t]![i]! * (ys[t]! - probs[t]!);
          for (let j = 0; j < k; j++) hess[i]![j]! += w * standardised[t]![i]! * standardised[t]![j]!;
        }
      }
      for (let j = 1; j < k; j++) {
        grad[j]! -= lambda * beta[j]!;
        hess[j]![j]! += lambda;
      }
      const step = solveLinear(hess, grad);
      if (step === null) return null;
      let moved = 0;
      for (let j = 0; j < k; j++) {
        beta[j]! += step[j]!;
        moved = Math.max(moved, Math.abs(step[j]!));
      }
      if (moved < 1e-6) break;
    }
    return { beta, mu, sd };
  };
  const logitPredict = (fit: { beta: number[]; mu: number[]; sd: number[] }, x: number[]): number => {
    let z = 0;
    for (let j = 0; j < x.length; j++) z += fit.beta[j]! * ((x[j]! - fit.mu[j]!) / fit.sd[j]!);
    return 1 / (1 + Math.exp(-Math.min(30, Math.max(-30, z))));
  };
  const brierOf = (preds: number[], actuals: number[]): number => {
    let s = 0;
    for (let i = 0; i < preds.length; i++) {
      const p = Math.min(0.999, Math.max(0.001, preds[i]!));
      s += (actuals[i]! - p) ** 2;
    }
    return s / Math.max(1, preds.length);
  };
  const catRateFit = (
    train: SnapshotProtocol[],
  ): { rates: Map<string, number>; global: number } => {
    const global = train.filter((p) => !isPreToken(p)).length / Math.max(1, train.length);
    const rates = new Map<string, number>();
    for (const c of new Set(train.map((p) => p.category ?? 'Uncategorised'))) {
      const same = train.filter((p) => (p.category ?? 'Uncategorised') === c);
      const withToken = same.filter((p) => !isPreToken(p)).length;
      rates.set(c, (withToken + model.odds_prior * global) / (same.length + model.odds_prior));
    }
    return { rates, global };
  };
  const oddsTests: OddsTest[] = [];
  for (const cut of ['2025-01-01', '2025-06-01']) {
    const cutMs = Date.parse(`${cut}T00:00:00Z`);
    const train = oddsUniverse.filter((p) => Date.parse(`${p.listed_at}T00:00:00Z`) < cutMs);
    const test = oddsUniverse.filter((p) => Date.parse(`${p.listed_at}T00:00:00Z`) >= cutMs);
    const actuals = test.map((p) => (isPreToken(p) ? 0 : 1));
    const { rates, global } = catRateFit(train);
    const logit = logitFit(
      train.map(oddsFeatures),
      train.map((p) => (isPreToken(p) ? 0 : 1)),
      ODDS_LAMBDA,
    );
    const logitBrier =
      logit === null ? 0 : brierOf(test.map((p) => logitPredict(logit, oddsFeatures(p))), actuals);
    oddsTests.push({
      test: `Odds (train listed before ${cut.slice(0, 7)}, test after)`,
      n: test.length,
      base_rate: round4(test.filter((p) => !isPreToken(p)).length / Math.max(1, test.length)),
      global_brier: round4(brierOf(test.map(() => global), actuals)),
      category_brier: round4(
        brierOf(
          test.map((p) => rates.get(p.category ?? 'Uncategorised') ?? global),
          actuals,
        ),
      ),
      kept_brier: round4(logitBrier),
      logit_brier: round4(logitBrier),
    });
  }
  // 5-fold CV, one seeded shuffle: the third odds test.
  const oddsCvFolds: number[] = [];
  const oddsCvGlobal: number[] = [];
  const oddsCvCategory: number[] = [];
  {
    const rnd = mulberry32(7);
    const order = oddsUniverse.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = order[i]!;
      order[i] = order[j]!;
      order[j] = tmp;
    }
    const foldSize = Math.ceil(order.length / 5);
    for (let f = 0; f < 5; f++) {
      const testIdx = new Set(order.slice(f * foldSize, (f + 1) * foldSize));
      const train = oddsUniverse.filter((_, i) => !testIdx.has(i));
      const test = oddsUniverse.filter((_, i) => testIdx.has(i));
      const actuals = test.map((p) => (isPreToken(p) ? 0 : 1));
      const { rates, global } = catRateFit(train);
      const logit = logitFit(
        train.map(oddsFeatures),
        train.map((p) => (isPreToken(p) ? 0 : 1)),
        ODDS_LAMBDA,
      );
      oddsCvGlobal.push(brierOf(test.map(() => global), actuals));
      oddsCvCategory.push(
        brierOf(
          test.map((p) => rates.get(p.category ?? 'Uncategorised') ?? global),
          actuals,
        ),
      );
      oddsCvFolds.push(
        logit === null ? 0 : brierOf(test.map((p) => logitPredict(logit, oddsFeatures(p))), actuals),
      );
    }
  }
  const oddsCv: OddsCv = {
    folds: 5,
    global_brier: round4(oddsCvGlobal.reduce((s, b) => s + b, 0) / Math.max(1, oddsCvGlobal.length)),
    category_brier: round4(oddsCvCategory.reduce((s, b) => s + b, 0) / Math.max(1, oddsCvCategory.length)),
    logit_brier: round4(oddsCvFolds.reduce((s, b) => s + b, 0) / Math.max(1, oddsCvFolds.length)),
    fold_briers: oddsCvFolds.map(round4),
  };
  // The full-universe logit: the odds the board actually uses.
  const oddsFullFit = logitFit(
    oddsUniverse.map(oddsFeatures),
    oddsUniverse.map((p) => (isPreToken(p) ? 0 : 1)),
    ODDS_LAMBDA,
  )!;
  // Age bands: the empirical basis for the age logic the dashboard states.
  const oddsAgeBands: OddsAgeBand[] = [];
  for (const [lo, hi, band] of [
    [0, 180, '<180 days'],
    [180, 365, '180–365 days'],
    [365, 730, '1–2 years'],
    [730, 1500, '2–4 years'],
    [1500, Number.POSITIVE_INFINITY, 'over 4 years'],
  ] as const) {
    const inBand = oddsUniverse.filter((p) => {
      const a = ageDays(snapshot.as_of, p.listed_at) ?? 365;
      return a >= lo && a < hi;
    });
    const withToken = inBand.filter((p) => !isPreToken(p)).length;
    oddsAgeBands.push({
      band,
      n: inBand.length,
      with_token: withToken,
      token_rate: round4(inBand.length === 0 ? 0 : withToken / inBand.length),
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
  const signedKept = [...looKept].sort((a, b) => a - b);
  const looQ10 = quantile(signedKept, 0.1);
  const looQ25 = quantile(signedKept, 0.25);
  const looQ75 = quantile(signedKept, 0.75);
  const looQ90 = quantile(signedKept, 0.9);

  // P25-P75 honesty: the share of comparables whose realised value falls
  // inside the printed P25-P75 range — about half by construction, and
  // the dashboard shows it only when it clears 45%.
  const rangeHonestyP25_75 =
    looKept.filter((e) => e >= looQ25 && e <= looQ75).length / Math.max(1, looKept.length);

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

  // Category shifts: the L1 dummy coefficients, as multipliers.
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
    loo_q10: round4(looQ10),
    loo_q25: round4(looQ25),
    loo_q75: round4(looQ75),
    loo_q90: round4(looQ90),
    range_honesty_p25_75: round4(rangeHonestyP25_75),
    term_tests: termTests,
    odds_tests: oddsTests,
    odds_cv: oddsCv,
    odds_cohorts: oddsCohorts,
    odds_age_bands: oddsAgeBands,
    odds_model: {
      lambda: ODDS_LAMBDA,
      features: ['log10(TVL)', 'log10(age + 1)', 'log10(2 + growth/100)', 'log10(chain count)'],
      big_categories: oddsBigCats,
      beta: oddsFullFit.beta,
      mu: oddsFullFit.mu,
      sd: oddsFullFit.sd,
    },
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
        term: 'per-category intercept shift (L1, λ=7)',
        kept: true,
        reason: wfImproves
          ? 'improves both walk-forward tests, so it is kept; leave-one-out and ten-fold are reported alongside, not hidden'
          : 'does not improve both walk-forward tests',
      },
      {
        term: 'growth (7-day TVL change) and age (days listed) as fitted terms',
        kept: false,
        reason: `fitted coefficients ~0 (full-model R² ${round4(fullFit.r2)} vs kept ${round4(keptFit.r2)}): no held-out test improves, so they enter the value only as bounded, stated priors — and the odds, where age is the strongest fitted signal`,
      },
    ],
    global_token_rate: round4(tokenRate),
  };
}

/** The fitted market cap for one protocol, before growth and maturity: the
 *  curve value alone. The category shift is applied once, in impliedValue —
 *  radar-5 multiplied by it twice (once inside this fitted value, once again
 *  in the product), which inflated shifted categories by up to 1.6x; radar-6
 *  fixes that, so the equation the dashboard prints is the equation the
 *  code runs. */
function fittedMcap(p: SnapshotProtocol, fit: FitStats): { fitted: number; shift: number } {
  const shiftRow = fit.category_shifts.find((s) => s.category === (p.category ?? 'Uncategorised'));
  const shift = shiftRow === undefined ? 1 : shiftRow.shift;
  const fitted = 10 ** (fit.intercept + fit.slope * Math.log10(p.tvl_usd));
  return { fitted, shift };
}

/** The odds model's features for one protocol: the same four numeric
 *  features the logit was fitted on, plus one dummy per big category.
 *  Growth is clamped to -90%..+120% and an unknown age counts as a year,
 *  exactly as in the fit. */
export function oddsFeaturesOf(p: SnapshotProtocol, asOf: string, bigCats: string[]): number[] {
  const a = ageDays(asOf, p.listed_at);
  const g = Math.min(120, Math.max(-90, finite(p.change_7d, 0)));
  const row = [
    1,
    Math.log10(Math.max(1, p.tvl_usd)),
    Math.log10((a ?? 365) + 1),
    Math.log10(2 + g / 100),
    Math.log10(p.chains.length || 1),
  ];
  for (const c of bigCats) row.push((p.category ?? 'Uncategorised') === c ? 1 : 0);
  return row;
}

/** The odds a protocol ever issues a token: the fitted logit from the
 *  peers' record (log TVL, log age without a token, 7-day growth, log
 *  chain count, big-category dummies, ridge lambda 15). Read it as a
 *  propensity from the peers' record, not a launch probability: an old
 *  protocol with no token is one that has not launched in years. */
export function tokenOdds(p: SnapshotProtocol, snapshot: Snapshot, fit: FitStats, model: ModelConstants = MODEL): number {
  void model;
  const m = fit.odds_model;
  const x = oddsFeaturesOf(p, snapshot.as_of, m.big_categories);
  let z = 0;
  for (let j = 0; j < x.length; j++) z += m.beta[j]! * ((x[j]! - m.mu[j]!) / m.sd[j]!);
  const odds = 1 / (1 + Math.exp(-Math.min(30, Math.max(-30, z))));
  return Math.min(0.95, Math.max(0.02, odds));
}

/** One row's odds broken down per factor: the odds the logit gives when
 *  only that factor moves off its training mean, everything else at the
 *  mean and no category. `family` is the row's own category dummy alone.
 *  The factors are standardised, so a factor at its mean contributes
 *  nothing and the intercept alone gives the base odds. */
export function oddsBreakdown(p: SnapshotProtocol, snapshot: Snapshot, fit: FitStats): OddsBreakdown {
  const m = fit.odds_model;
  const x = oddsFeaturesOf(p, snapshot.as_of, m.big_categories);
  const z = x.map((v, j) => (v - m.mu[j]!) / m.sd[j]!);
  const sigmoid = (v: number): number => 1 / (1 + Math.exp(-Math.min(30, Math.max(-30, v))));
  const partial = (j: number): number => sigmoid(m.beta[0]! + m.beta[j]! * z[j]!);
  // The family factor: the row's category dummy at its present value,
  // all numeric features at their mean. A small category has no dummy
  // and rides the intercept alone.
  const catIndex = m.big_categories.indexOf(p.category ?? 'Uncategorised');
  const family = catIndex < 0 ? sigmoid(m.beta[0]!) : sigmoid(m.beta[0]! + m.beta[5 + catIndex]! * z[5 + catIndex]!);
  return {
    age: round4(partial(2)),
    size: round4(partial(1)),
    growth: round4(partial(3)),
    chains: round4(partial(4)),
    family: round4(family),
    full: round4(tokenOdds(p, snapshot, fit)),
  };
}

/** A protocol's conformal band: its own kind's blended band when the kind
 *  prices one, else the global band. */
export function bandFor(p: SnapshotProtocol, fit: FitStats): number {
  const row = fit.kind_bands.find((b) => b.category === (p.category ?? 'Uncategorised'));
  return row === undefined ? fit.conformal_band : row.band;
}

/** The multipliers and the implied value one protocol gets under the fitted model,
 *  with its P25-P75 and P10-P90 ranges from the leave-one-out residuals. */
export function impliedValue(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  fit: FitStats,
  model: ModelConstants = MODEL,
): {
  implied: number;
  low: number;
  high: number;
  p25: number;
  p75: number;
  p10: number;
  p90: number;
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
    p25: Math.max(1, Math.round(implied * 10 ** fit.loo_q25)),
    p75: Math.round(implied * 10 ** fit.loo_q75),
    p10: Math.max(1, Math.round(implied * 10 ** fit.loo_q10)),
    p90: Math.round(implied * 10 ** fit.loo_q90),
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

/** The plan's deposit: 0.02% of the protocol's TVL, rounded to the nearest
 *  $10, at least $50 and at most $10,000. A farmer's share of a drop is
 *  their deposit over the TVL, so the deposit sizes the position the way
 *  the protocol's own scale does — a $10,000 deposit in a $2.7B protocol
 *  buys almost nothing, and the arithmetic says so. */
export function depositFor(p: SnapshotProtocol, model: ModelConstants = MODEL): number {
  const raw = Math.round((p.tvl_usd * model.plan_size_fraction) / 10) * 10;
  return Math.min(model.deposit_cap_usd, Math.max(model.deposit_floor_usd, raw));
}

/**
 * The costed verdict, built from the expected drop. A modelled airdrop pays
 * a share of the implied value — the drop share, here 7% — in proportion to
 * the deposit over the protocol's TVL, and only if a token launches at all,
 * so the implied value passed in is already the odds-weighted one. From
 * that expected drop come the plan's gas on its own chain and nothing else;
 * the T-bill return on the same deposit over the same 12 weeks is the
 * benchmark the verdict must beat, and $25 an hour of work is the bar for
 * FARM. The verdict can be negative: a plan whose gas alone exceeds the
 * expected drop says so, instead of hiding it.
 */
export function farmCosts(
  p: SnapshotProtocol,
  age: number | null,
  impliedUsd: number,
  model: ModelConstants = MODEL,
): {
  capital_usd: number;
  deposit_usd: number;
  drop_usd: number;
  gas_usd: number;
  opp_cost_usd: number;
  net_usd: number;
  verdict: FarmVerdict;
  chain: string;
  tx_gas_usd: number;
  hours: number;
  verdict_usd_per_hour: number;
} {
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const chain = chainOf(p);
  const txGas = txGasUsd(chain);
  const txs = 3 + weeks;
  const gas = round2(txs * txGas);
  const deposit = depositFor(p, model);
  const drop = round2(impliedUsd * model.drop_share * (deposit / (p.tvl_usd + deposit)));
  const opp = round2(deposit * model.tbill_rate * (model.horizon_weeks / 52));
  const hours = round2(0.25 + 0.17 * weeks + 0.17 + 0.08);
  const net = round2(drop - gas);
  const perHour = round2(net / Math.max(0.1, hours));
  const verdict: FarmVerdict = net <= 0 ? 'SKIP' : net > opp && perHour >= model.farm_min_hourly_usd ? 'FARM' : 'MARGINAL';
  return {
    capital_usd: deposit,
    deposit_usd: deposit,
    drop_usd: drop,
    gas_usd: gas,
    opp_cost_usd: opp,
    net_usd: net,
    verdict,
    chain,
    tx_gas_usd: txGas,
    hours,
    verdict_usd_per_hour: perHour,
  };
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
 * A protocol's farm plan: ten steps, each an action with a cost and a time.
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
      text: `Reach the protocol from its own page or its official accounts, and check the contract addresses against its docs before you connect. Never sign an approval from a link sent to you.`,
      cost: 'no fee to check',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${(2 * txGas).toFixed(2)} of gas on ${chain}`,
      time: '15 minutes to set up',
    },
    {
      text: `Read the protocol's strategy or risk page first: know what the position holds underneath, and what fails if one layer under it does. Do not loop the position more than once.`,
      cost: 'no fee to read',
      time: '10 minutes to read',
    },
    {
      text: `Deposit the full $${capital} in one transaction once the test deposit is confirmed, and keep the receipt or vault shares.`,
      cost: `about $${txGas.toFixed(2)} of gas on ${chain}`,
      time: '10 minutes',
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
      text: `Set an exit rule before you need it: withdraw if the protocol's TVL falls by a fifth from today's value, or if withdrawals are paused or the team goes quiet.`,
      cost: 'no fee until you exit',
      time: '5 minutes a week to check',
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
    // The board's implied value is the EXPECTED value: the value if a
    // token launches, times the odds it ever launches one. The unweighted
    // launch value is kept beside it, and the ranges scale from the
    // expected value, so a row's range is the range of what it is worth
    // to a reader, not of a launch that may never happen.
    const implied = Math.max(1, Math.round(v.implied * odds));
    const breakdown = oddsBreakdown(p, snapshot, fit);
    return { p, v, odds, implied, breakdown };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const band = s.v.band;
    const low = Math.max(1, Math.round(s.implied / band));
    const high = Math.round(s.implied * band);
    const farm = farmCosts(s.p, s.v.age, s.implied, model);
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
      implied_value_usd: s.implied,
      implied_low_usd: low,
      implied_high_usd: high,
      implied_p25_usd: Math.max(1, Math.round(s.implied * 10 ** fit.loo_q25)),
      implied_p75_usd: Math.round(s.implied * 10 ** fit.loo_q75),
      implied_p10_usd: Math.max(1, Math.round(s.implied * 10 ** fit.loo_q10)),
      implied_p90_usd: Math.round(s.implied * 10 ** fit.loo_q90),
      rank_lo: i + 1,
      rank_hi: i + 1,
      expected_value_usd: s.implied,
      expected_low_usd: low,
      token_odds: round4(s.odds),
      launch_value_usd: s.v.implied,
      odds_breakdown: s.breakdown,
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
    implied_p25_usd: row.implied_p25_usd,
    implied_p75_usd: row.implied_p75_usd,
    implied_p10_usd: row.implied_p10_usd,
    implied_p90_usd: row.implied_p90_usd,
    rank_lo: row.rank_lo,
    rank_hi: row.rank_hi,
    expected_value_usd: row.expected_value_usd,
    expected_low_usd: row.expected_low_usd,
    token_odds: row.token_odds,
    launch_value_usd: row.launch_value_usd,
    odds_breakdown: row.odds_breakdown,
    fitted_mcap_usd: row.model.fitted_mcap_usd,
    category_shift: row.model.category_shift,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    conformal_band: row.model.conformal_band,
    farm_deposit_usd: row.farm.deposit_usd,
    farm_drop_usd: row.farm.drop_usd,
    farm_gas_usd: row.farm.gas_usd,
    farm_opp_cost_usd: row.farm.opp_cost_usd,
    farm_net_usd: row.farm.net_usd,
    farm_verdict: row.farm.verdict,
    farm_chain: row.farm.chain,
    farm_tx_gas_usd: row.farm.tx_gas_usd,
    farm_hours: row.farm.hours,
    farm_verdict_usd_per_hour: row.farm.verdict_usd_per_hour,
    farm_steps: row.farm_steps,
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
      if (row.farm.net_usd > 0) positive += 1;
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

/**
 * Each row's rank range across bootstrap refits of the comps: resample the
 * comparables with replacement, refit the L1 model warm-started from the
 * full fit, re-rank the board, and take the 5th and 95th percentile rank.
 * A row whose range is wide is a row the data cannot place precisely, and
 * the board says so next to its rank.
 */
export function bootstrapRanks(
  snapshot: Snapshot,
  board: BoardRow[],
  model: ModelConstants = MODEL,
): Map<string, { lo: number; hi: number }> {
  const comps = compsOf(snapshot);
  const fb = featureBuilders(comps, snapshot.as_of);
  const y = comps.map((p) => Math.log10(p.mcap_usd!));
  const full = l1Fit(comps.map(fb.kept), y, model.l1_lambda)!;
  const byCat = new Map<string, number>();
  for (const p of comps) {
    const key = p.category ?? 'Uncategorised';
    byCat.set(key, (byCat.get(key) ?? 0) + 1);
  }
  const protos = new Map(board.map((r) => [r.slug, r]));
  const ranks = new Map<string, number[]>();
  for (const slug of protos.keys()) ranks.set(slug, []);
  const impliedUnder = (beta: number[], row: BoardRow): number => {
    const cat = row.category ?? 'Uncategorised';
    const idx = fb.categories.indexOf(cat);
    const shift = idx <= 0 ? 1 : (byCat.get(cat) ?? 0) >= CATEGORY_MIN_COMPS ? 10 ** beta[1 + idx]! : 1;
    const fitted = 10 ** (beta[0]! + beta[1]! * Math.log10(row.tvl_usd));
    const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(row.change_7d, 0)));
    const growthMult = 1 + (growthPct / 100) * model.growth_weight;
    const ageForModel = row.age_days ?? model.unknown_age_days;
    const maturityMult =
      model.maturity_floor +
      (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    const raw = fitted * shift * growthMult * maturityMult;
    const floor = row.tvl_usd * model.implied_floor_mult;
    const cap = row.tvl_usd * model.implied_cap_mult;
    const launch = Math.max(1, Math.round(Math.min(cap, Math.max(floor, raw))));
    // The board ranks by the odds-weighted implied value, so a refit
    // re-ranks by the same key: the launch value times the row's odds.
    return Math.max(1, Math.round(launch * row.token_odds));
  };
  for (let b = 0; b < BOOTSTRAP_REFITS; b++) {
    const rnd = mulberry32(20261114 + b);
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rnd() * comps.length)]!);
    const refit = l1Fit(
      sample.map(fb.kept),
      sample.map((p) => Math.log10(p.mcap_usd!)),
      model.l1_lambda,
      full.beta,
    );
    if (refit === null) continue;
    const scored = board.map((row) => ({ slug: row.slug, implied: impliedUnder(refit.beta, row) }));
    scored.sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    scored.forEach((s, i) => ranks.get(s.slug)!.push(i + 1));
  }
  const out = new Map<string, { lo: number; hi: number }>();
  for (const [slug, list] of ranks) {
    const sorted = [...list].sort((a, b) => a - b);
    out.set(slug, {
      lo: Math.max(1, Math.round(quantile(sorted, 0.05))),
      hi: Math.min(board.length, Math.round(quantile(sorted, 0.95))),
    });
  }
  return out;
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData; fit: FitStats } {
  const fit = fitComps(snapshot, model);
  const board = buildBoard(snapshot, fit, model);
  const ranges = bootstrapRanks(snapshot, board, model);
  for (const row of board) {
    const range = ranges.get(row.slug);
    if (range !== undefined) {
      // The range is the 5th–95th percentile across the 100 refits,
      // widened where needed to contain the row's own rank: a row whose
      // point rank sits a rank outside its band (dense cluster at the
      // tail) would otherwise print a range that contradicts its rank.
      row.rank_lo = Math.min(range.lo, row.rank);
      row.rank_hi = Math.max(range.hi, row.rank);
    }
  }
  const live = liveRows(snapshot);
  const excluded = excludedRows(snapshot);
  fit.category_calibration = categoryCalibration(snapshot, board);
  const lanes = buildLanes(snapshot, board);
  const farmCounts: FarmCounts = { farm: 0, marginal: 0, skip: 0 };
  for (const row of board) {
    if (row.farm.verdict === 'FARM') farmCounts.farm += 1;
    else if (row.farm.verdict === 'MARGINAL') farmCounts.marginal += 1;
    else farmCounts.skip += 1;
  }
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
    farm_counts: farmCounts,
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
    if (r.implied_p25_usd > r.implied_p75_usd || r.implied_p10_usd > r.implied_p90_usd) return `${r.slug} has an inverted range`;
    if (r.rank_lo > r.rank || r.rank > r.rank_hi) return `${r.slug} has rank ${r.rank} outside its range ${r.rank_lo}-${r.rank_hi}`;
    if (r.farm.verdict !== 'FARM' && r.farm.verdict !== 'MARGINAL' && r.farm.verdict !== 'SKIP') return `${r.slug} has verdict ${r.farm.verdict}`;
    if (!Number.isFinite(r.farm.net_usd)) return `${r.slug} has a non-finite farm net`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
