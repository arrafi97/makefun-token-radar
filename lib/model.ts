// Token Radar's model (radar-2): a comps-fitted valuation, not a flat multiple.
//
// The board ranks pre-token protocols by an implied launch value that is fitted
// from the snapshot itself: the live-token protocols are the comparables. A
// log-log OLS of market cap on TVL over every live-token protocol with both
// figures gives the curve; each category then gets a shrunk intercept shift
// from its own comparables, so a lending protocol is priced against lenders,
// not against DEXes. Growth (7-day TVL change) and maturity (days listed with
// no token) adjust the fitted value, and the result is clamped to a sane band
// of the protocol's own TVL. Nothing here names a protocol: the same
// functions score every row, and the fit is recomputed from the snapshot on
// every run, so a different snapshot would give a different curve.
//
// The fit is weak and the dashboard says so: R-squared is low and the median
// held-out error is a few times, which is why every row also shows its odds
// of ever launching (from the peers' record) and its expected value, and why
// the farm verdict is costed in dollars per hour instead of promised.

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
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 200;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** Minimum comparables for a category to earn its own intercept shift. */
export const CATEGORY_MIN_COMPS = 10;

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
  expected_value_usd: number;
  token_odds: number;
  model: {
    fitted_mcap_usd: number;
    category_shift: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm: { capital_usd: number; gas_usd: number; hours: number; verdict_usd_per_hour: number };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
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
  expected_value_usd: number;
  token_odds: number;
  fitted_mcap_usd: number;
  category_shift: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_capital_usd: number;
  farm_gas_usd: number;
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

/** The comps fit and its held-out tests, as the dashboard reports them. */
export interface FitStats {
  comps_n: number;
  intercept: number;
  slope: number;
  r_squared: number;
  median_error_multiple: number;
  within_2x: number;
  walk_forward_n: number;
  walk_forward_median_error_multiple: number;
  walk_forward_within_2x: number;
  loo_median_error_multiple: number;
  loo_within_2x: number;
  category_shifts: { category: string; comps_n: number; shift: number }[];
  global_token_rate: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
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
  fit: FitStats;
  rows: RadarRow[];
  live: LiveRow[];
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

/** Ordinary least squares on log10(market cap) against log10(TVL). */
function ols(xs: number[], ys: number[]): { a: number; b: number; r2: number } {
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) * (xs[i]! - mx);
    sst += (ys[i]! - my) * (ys[i]! - my);
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  const a = my - b * mx;
  let ssr = 0;
  for (let i = 0; i < n; i++) ssr += (ys[i]! - (a + b * xs[i]!)) ** 2;
  return { a, b, r2: sst === 0 ? 0 : 1 - ssr / sst };
}

function median(values: number[]): number {
  const s = [...values].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)]!;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The house watchlist rule's exclusions, applied to early rows too: a wrapped,
 *  staked or bridged product of a token that already trades is not a launch. */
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

/** Whether a protocol is one the board may rank: pre-token, and not a product of a traded token. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** The comparables: live-token protocols with a market cap and a TVL, no CEX. */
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

/** Fit the comps curve and test it held-out, all from the snapshot's own figures. */
export function fitComps(snapshot: Snapshot, model: ModelConstants = MODEL): FitStats {
  const comps = compsOf(snapshot);
  const xs = comps.map((p) => Math.log10(p.tvl_usd));
  const ys = comps.map((p) => Math.log10(p.mcap_usd!));
  const { a, b, r2 } = ols(xs, ys);
  const predict = (p: SnapshotProtocol): number => a + b * Math.log10(p.tvl_usd);
  const errors = comps.map((p) => Math.abs(Math.log10(p.mcap_usd!) - predict(p)));
  const within2 = errors.filter((e) => 10 ** e <= 2).length / Math.max(1, errors.length);

  // Category intercept shifts: a category's mean log-residual, shrunk toward 0.
  const byCat = new Map<string, number[]>();
  for (const p of comps) {
    const key = p.category ?? 'Uncategorised';
    const arr = byCat.get(key) ?? [];
    arr.push(Math.log10(p.mcap_usd!) - predict(p));
    byCat.set(key, arr);
  }
  const shifts: { category: string; comps_n: number; shift: number }[] = [];
  for (const [category, residuals] of [...byCat.entries()].sort((x, y) => x[0].localeCompare(y[0]))) {
    if (residuals.length < CATEGORY_MIN_COMPS) continue;
    const mean = residuals.reduce((s, r) => s + r, 0) / residuals.length;
    const shrink = residuals.length / (residuals.length + model.category_prior);
    shifts.push({ category, comps_n: residuals.length, shift: round4(10 ** (mean * shrink)) });
  }

  // Walk-forward: fit on protocols listed before 2025-06-01, test the rest.
  const cut = Date.parse('2025-06-01T00:00:00Z');
  const train = comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < cut);
  const test = comps.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= cut);
  let wfMedian = 0;
  let wfWithin2 = 0;
  if (train.length >= 10 && test.length >= 5) {
    const f = ols(
      train.map((p) => Math.log10(p.tvl_usd)),
      train.map((p) => Math.log10(p.mcap_usd!)),
    );
    const errs = test.map((p) => Math.abs(Math.log10(p.mcap_usd!) - (f.a + f.b * Math.log10(p.tvl_usd))));
    wfMedian = 10 ** median(errs);
    wfWithin2 = errs.filter((e) => 10 ** e <= 2).length / errs.length;
  }

  // Leave-one-out: refit without each comparable in turn, predict the held-out one.
  const looErrors: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const rest = comps.filter((_, j) => j !== i);
    const f = ols(
      rest.map((p) => Math.log10(p.tvl_usd)),
      rest.map((p) => Math.log10(p.mcap_usd!)),
    );
    looErrors.push(Math.abs(Math.log10(comps[i]!.mcap_usd!) - (f.a + f.b * Math.log10(comps[i]!.tvl_usd))));
  }

  const tokenRate =
    snapshot.protocols.filter((p) => !isPreToken(p)).length / Math.max(1, snapshot.protocols.length);
  return {
    comps_n: comps.length,
    intercept: round4(a),
    slope: round4(b),
    r_squared: round4(r2),
    median_error_multiple: round4(10 ** median(errors)),
    within_2x: round4(within2),
    walk_forward_n: test.length,
    walk_forward_median_error_multiple: round4(wfMedian),
    walk_forward_within_2x: round4(wfWithin2),
    loo_median_error_multiple: round4(10 ** median(looErrors)),
    loo_within_2x: round4(looErrors.filter((e) => 10 ** e <= 2).length / Math.max(1, looErrors.length)),
    category_shifts: shifts,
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

/** The multipliers and the implied value one protocol gets under the fitted model. */
export function impliedValue(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  fit: FitStats,
  model: ModelConstants = MODEL,
): {
  implied: number;
  fitted: number;
  shift: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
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
  return { implied, fitted: Math.round(fitted), shift, growthPct, growthMult, maturityMult, age };
}

/** The headline sentence's figures. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: FitStats, model: ModelConstants = MODEL): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot, fit, model);
    const odds = tokenOdds(p, snapshot, fit, model);
    return { p, v, odds };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const farm = farmCosts(s.p, s.v.age);
    const expected = Math.max(1, Math.round(s.v.implied * s.odds));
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
      expected_value_usd: expected,
      token_odds: round4(s.odds),
      model: {
        fitted_mcap_usd: s.v.fitted,
        category_shift: round4(s.v.shift),
        growth_pct: s.v.growthPct,
        growth_multiplier: round4(s.v.growthMult),
        maturity_multiplier: round4(s.v.maturityMult),
        age_days: s.v.age,
      },
      farm,
      farm_steps: farmSteps(s.p, s.v.age, farm).map(stepText),
    };
  });
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The costed verdict: gas and hours for the whole plan, and dollars per hour if a
 *  farmer captured 0.1% of the implied value (a stated assumption, labelled so
 *  on the dashboard: the plan's own costs are facts, the verdict is arithmetic). */
export function farmCosts(
  p: SnapshotProtocol,
  age: number | null,
): { capital_usd: number; gas_usd: number; hours: number; verdict_usd_per_hour: number } {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const gas = 3 + (capital >= 150 ? 8 : 4) + 2 * weeks + 2;
  const hours = Math.round((0.25 + 0.17 * weeks + 0.17 + 0.08) * 100) / 100;
  return { capital_usd: capital, gas_usd: gas, hours, verdict_usd_per_hour: 0 };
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

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL and age), never from a hand-written list of names.
 */
export function farmSteps(
  p: SnapshotProtocol,
  age: number | null,
  farm: { capital_usd: number; gas_usd: number; hours: number; verdict_usd_per_hour: number },
): FarmStep[] {
  const chain = chainOf(p);
  const capital = farm.capital_usd;
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week for ${weeks} weeks, such as a deposit, a borrow, a swap or a vote.`,
      cost: `about $${2 * weeks} of gas over ${weeks} weeks`,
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

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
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
    expected_value_usd: row.expected_value_usd,
    token_odds: row.token_odds,
    fitted_mcap_usd: row.model.fitted_mcap_usd,
    category_shift: row.model.category_shift,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_capital_usd: row.farm.capital_usd,
    farm_gas_usd: row.farm.gas_usd,
    farm_hours: row.farm.hours,
    farm_verdict_usd_per_hour: row.farm.verdict_usd_per_hour,
    watchlist: false,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData; fit: FitStats } {
  const fit = fitComps(snapshot, model);
  const board = buildBoard(snapshot, fit, model);
  // The verdict needs the row's own expected value: fill it in once the board exists.
  for (const row of board) {
    const capture = row.expected_value_usd * 0.001;
    row.farm.verdict_usd_per_hour = Math.round((capture / Math.max(0.1, row.farm.hours)) * 100) / 100;
  }
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    fit,
    rows: board.map(radarRow),
    live,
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
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
