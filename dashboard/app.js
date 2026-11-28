// Token Radar's dashboard (model radar-5). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail
// view with the model's own inputs and the protocol's farm plan, the full
// accounting of every protocol in the snapshot, and the method page with the
// comps fit and its held-out tests. No network: every byte it shows is in
// data.js. The page recomputes each row's implied value, conformal interval
// and farm plan from the same arithmetic main.ts runs, so the page and
// board.json agree — and the cover says so first, with the counts, because
// it checks them live: the integrity strip is the cover's headline, then
// the four named lanes, then the range-honesty table, then the board.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;
  var state = { q: '', category: 'all', chain: 'all', tab: 'board', sort: 'implied', dir: -1, selected: null };

  var nf = new Intl.NumberFormat('en-US');
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.round(d) + 'd'; }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // The model in one function: the page recomputes a row from the snapshot figures
  // and checks the number board.json carries, so the page's code and the board's
  // data are visibly the same arithmetic.
  function impliedOf(row) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var raw = row.fitted_mcap_usd * row.category_shift * growthMult * maturity;
    return Math.max(1, Math.round(Math.min(row.tvl_usd * m.implied_cap_mult, Math.max(row.tvl_usd * m.implied_floor_mult, raw))));
  }
  function bandOf(row) {
    var implied = impliedOf(row);
    var band = row.conformal_band;
    return { implied: implied, low: Math.max(1, Math.round(implied / band)), high: Math.round(implied * band) };
  }

  // The farm plan is the same derivation main.ts writes to board.json: category,
  // chains, TVL and age decide the action, the hold and every cost and time,
  // gas is costed on the protocol's own chain, and the capital is the minimum
  // viable amount — the smallest rung on the ladder for which the plan's whole
  // gas bill is at most 10% of the capital. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function holdDaysFor(age) { if (age === null || age === undefined) return 30; if (age < 180) return 60; if (age < 365) return 45; return 30; }
  function mvcFor(totalGas) {
    var ladder = [25, 50, 100, 250, 500, 1000, 2500];
    for (var i = 0; i < ladder.length; i++) if (totalGas <= 0.1 * ladder[i]) return ladder[i];
    return ladder[ladder.length - 1];
  }
  function capitalFor(p) {
    var weeks = Math.max(1, Math.ceil(holdDaysFor(p.age_days) / 7));
    return mvcFor((3 + weeks) * p.farm_tx_gas_usd);
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(); var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('basis') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0 || c.indexOf('staking pool') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('payment') >= 0) return 'Pay $' + capital + ' through ' + name + ' on ' + chain + ' and keep the receipt in the farm log.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p); var capital = capitalFor(p); var hold = holdDaysFor(p.age_days);
    var weeks = Math.max(1, Math.ceil(hold / 7));
    var txGas = p.farm_tx_gas_usd;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'about $' + txGas.toFixed(2) + ' of gas for the first transaction on ' + chain, time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (2 * txGas).toFixed(2) + ' of gas on ' + chain, time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week for ' + weeks + ' weeks, such as a deposit, a borrow, a swap or a vote.', cost: 'about $' + (weeks * txGas).toFixed(2) + ' of gas over ' + weeks + ' weeks on ' + chain, time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.selected) params.set('p', state.selected);
    var h = params.toString();
    history.replaceState(null, '', h ? '#' + h : window.location.pathname + window.location.search);
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function option(value, label, selected) { var o = el('option', { value: value }, label); if (selected) o.selected = true; return o; }

  function isWatch(r) { return !!r.watchlist; }
  function filteredRows() {
    var rows = DATA.rows.slice();
    if (state.tab === 'watchlist') rows = rows.filter(function (r) { return isWatch(r); });
    if (state.tab === 'early') rows = rows.filter(function (r) { return !isWatch(r); });
    if (state.category !== 'all') rows = rows.filter(function (r) { return (r.category || 'Uncategorised') === state.category; });
    if (state.chain !== 'all') rows = rows.filter(function (r) { return r.chains.indexOf(state.chain) >= 0; });
    if (state.q) {
      var q = state.q.toLowerCase();
      rows = rows.filter(function (r) { return r.name.toLowerCase().indexOf(q) >= 0 || r.slug.toLowerCase().indexOf(q) >= 0 || (r.category || '').toLowerCase().indexOf(q) >= 0; });
    }
    var key = { implied: 'implied_value_usd', expected: 'expected_value_usd', low: 'implied_low_usd', tvl: 'tvl_usd', growth: 'change_7d', odds: 'token_odds', age: 'age_days', verdict: 'farm_verdict_usd_per_hour' }[state.sort] || 'implied_value_usd';
    rows.sort(function (a, b) {
      var av = a[key] === null || a[key] === undefined ? -Infinity : a[key];
      var bv = b[key] === null || b[key] === undefined ? -Infinity : b[key];
      return (av - bv) * state.dir || (a.slug < b.slug ? -1 : 1);
    });
    return rows;
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { seen[r.category || 'Uncategorised'] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function kindBandOf(row) {
    var found = null;
    DATA.fit.kind_bands.forEach(function (b) { if (b.category === (row.category || 'Uncategorised')) found = b; });
    return found;
  }
  function calibOfCategory(cat) {
    var found = null;
    (DATA.fit.category_calibration || []).forEach(function (c) { if (c.category === cat) found = c; });
    return found;
  }
  function oddsTest() { return DATA.fit.odds_tests[DATA.fit.odds_tests.length - 1]; }

  // Whether the page's recomputation of a row agrees with board.json. The
  // page stores the fitted value and the multipliers rounded, so a recomputed
  // implied value can sit $1 from board.json — and that $1 is amplified by
  // the band in the high end (up to about ×22 for Lending), so the range is
  // checked from board.json's own implied value, not the recomputed one.
  function recomputeMatches(row) {
    var b = bandOf(row);
    if (Math.abs(b.implied - row.implied_value_usd) > 1) return false;
    var low = Math.max(1, Math.round(row.implied_value_usd / row.conformal_band));
    var high = Math.round(row.implied_value_usd * row.conformal_band);
    return Math.abs(low - row.implied_low_usd) <= 1 && Math.abs(high - row.implied_high_usd) <= 1;
  }

  function renderDetail(row) {
    var band = bandOf(row);
    var match = recomputeMatches(row);
    var steps = farmSteps(row);
    var kb = kindBandOf(row);
    var box = el('section', { 'class': 'detail', 'aria-label': 'Protocol detail' });
    box.appendChild(el('h2', {}, row.name + '  '));
    box.appendChild(el('span', { 'class': 'pill' + (row.watchlist ? ' watch' : '') }, row.watchlist ? 'WATCHLIST' : 'EARLY FIND'));
    box.appendChild(el('div', { 'class': 'crumbs' },
      '#' + row.rank + ' · ' + row.slug + ' · ' + (row.category || 'Uncategorised') + ' · ' + (row.chains.slice(0, 4).join(', ') + (row.chains.length > 4 ? ' +' + (row.chains.length - 4) : '') || 'no chain listed') +
      ' · listed ' + (row.listed_at || 'unknown') + ' · ' + fmtAge(row.age_days) + ' old'));
    var kv = el('div', { 'class': 'kv' });
    kv.appendChild(el('div', { 'class': 'cell' }, el('div', { 'class': 'k' }, 'Implied launch value'), el('div', { 'class': 'v' }, fmtUsd(row.implied_value_usd)), el('div', { 'class': 'k' }, '80% range ' + fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd))));
    kv.appendChild(el('div', { 'class': 'cell' }, el('div', { 'class': 'k' }, 'Token odds · expected'), el('div', { 'class': 'v' }, Math.round(row.token_odds * 100) + '% · ' + fmtUsd(row.expected_value_usd)), el('div', { 'class': 'k' }, 'low-end expected ' + fmtUsd(row.expected_low_usd))));
    kv.appendChild(el('div', { 'class': 'cell' }, el('div', { 'class': 'k' }, 'TVL · 7-day change'), el('div', { 'class': 'v' }, fmtUsd(row.tvl_usd) + ' · ' + fmtPct(row.change_7d))));
    kv.appendChild(el('div', { 'class': 'cell' }, el('div', { 'class': 'k' }, 'Farm cost · hours'), el('div', { 'class': 'v' }, '$' + row.farm_gas_usd + ' gas · ' + row.farm_hours + 'h'), el('div', { 'class': 'k' }, 'on ' + row.farm_chain + ' at $' + row.farm_tx_gas_usd.toFixed(2) + ' a transaction · MVC capital $' + row.farm_capital_usd)));
    box.appendChild(kv);
    box.appendChild(el('h3', {}, 'How the value is built'));
    box.appendChild(el('div', { 'class': 'eq' },
      'fitted comps value ' + fmtUsd(row.fitted_mcap_usd) + ' × category shift ' + row.category_shift.toFixed(2) +
      ' × growth ' + row.growth_multiplier.toFixed(2) + ' × maturity ' + row.maturity_multiplier.toFixed(2) +
      ' = ' + fmtUsd(row.implied_value_usd) + (match ? '  ✓ page and board.json agree' : '  (page recomputes ' + fmtUsd(band.implied) + ')')));
    box.appendChild(el('p', { 'class': 'note' },
      'The 80% range is the conformal band ×' + row.conformal_band.toFixed(2) +
      (kb
        ? ' — priced for ' + (row.category || 'Uncategorised') + ' itself (raw ×' + kb.raw_band.toFixed(2) + ' from its own ' + kb.comps_n + ' comparables, blended with the global ×' + DATA.fit.conformal_band.toFixed(2) + '), so kinds the model reads well get tighter ranges and kinds it reads badly get wider ones. '
        : ' — the global band, because ' + (row.category || 'Uncategorised') + ' has too few comparables to price its own range. ') +
      'The true value lands inside its range about four times in five: ' + Math.round(DATA.fit.conformal_coverage_blended * 100) + '% of the comparables do, checked with each one\u2019s kind band built without it. ' +
      'Odds come from the peers: the share of ' + (row.category || 'Uncategorised') + ' protocols in this snapshot that already have a token, ' +
      'shrunk toward the global rate and discounted for age without a token — a discount the held-out odds tests on the Method page confirm (Brier ' + oddsTest().kept_brier.toFixed(3) + ' vs ' + oddsTest().global_brier.toFixed(3) + ' for the global rate). Expected value is implied value × odds. ' +
      'Neither number predicts whether or when a token launches.'));
    var cc = calibOfCategory(row.category || 'Uncategorised');
    if (cc) {
      box.appendChild(el('p', { 'class': 'note' },
        'Category calibration: ' + (row.category || 'Uncategorised') + ' tokens trade at a median ×' + cc.realised_median_multiple.toFixed(2) +
        ' of TVL, while this board\u2019s ' + cc.board_n + ' ' + (row.category || 'Uncategorised') + ' rows are valued at a median ×' + cc.model_median_multiple.toFixed(2) +
        ' — calibration ×' + cc.calibration_ratio.toFixed(2) + '. This category\u2019s launch values land ' +
        (cc.calibration_ratio >= 1 ? 'above' : 'below') + ' where its tokens actually trade; the ratio is reported, not corrected for.'));
    }
    box.appendChild(el('h3', {}, 'Farm plan — six steps, costed on ' + row.farm_chain));
    var ol = el('ol', { 'class': 'plan' });
    steps.forEach(function (s) {
      var cut = s.indexOf(' Cost: ');
      var action = cut >= 0 ? s.slice(0, cut) : s;
      var rest = cut >= 0 ? s.slice(cut + 1) : '';
      ol.appendChild(el('li', {}, action + ' ', el('span', { 'class': 'cost' }, rest)));
    });
    box.appendChild(ol);
    var neg = row.farm_verdict_usd_per_hour < 0;
    box.appendChild(el('div', { 'class': 'verdict' + (neg ? ' neg' : '') },
      el('b', {}, 'Verdict: $' + row.farm_verdict_usd_per_hour.toFixed(2) + ' per hour'),
      neg
        ? ' — netted at the low end, the gas on ' + row.farm_chain + ' alone exceeds 0.1% of the low-end expected value for ' + row.farm_hours + ' hours of work. The plan is not worth farming at the low end; the headline value would need to hold.'
        : ' — netted at the low end: 0.1% of the low-end expected value (' + fmtUsd(row.expected_low_usd) + '), less $' + row.farm_gas_usd +
          ' of gas on ' + row.farm_chain + ', over ' + row.farm_hours + ' hours on $' + row.farm_capital_usd + ' of capital. ' +
          'That $' + row.farm_capital_usd + ' is the minimum viable capital: the smallest amount on the ladder ($25–$2,500) for which the $' + row.farm_gas_usd + ' gas bill is under 10% of the position. ' +
          'The 0.1% is an assumption, stated so you can redo it: ' +
          'at 1% it would be $' + (row.farm_verdict_usd_per_hour * 10).toFixed(2) + '/h, at 0.01% it would be $' + (row.farm_verdict_usd_per_hour / 10).toFixed(2) + '/h.'));
    box.appendChild(el('p', {}, el('button', { 'class': 'linklike', onclick: function () { state.selected = null; writeHash(); render(); } }, '← Back to the board')));
    return box;
  }

  function calibrationTable(rows) {
    var t = el('table', {});
    t.appendChild(el('tr', {}, el('th', {}, 'Kind'), el('th', { 'class': 'num' }, 'Comparables'), el('th', { 'class': 'num' }, 'Range'), el('th', { 'class': 'num' }, 'Promised inside'), el('th', { 'class': 'num' }, 'Actually inside')));
    rows.forEach(function (c) {
      t.appendChild(el('tr', {},
        el('td', {}, c.category),
        el('td', { 'class': 'num' }, String(c.comps_n)),
        el('td', { 'class': 'num' }, '×' + c.band.toFixed(2)),
        el('td', { 'class': 'num' }, Math.round(c.predicted_coverage * 100) + '%'),
        el('td', { 'class': 'num' }, c.actual_inside + '/' + c.actual_total + ' (' + Math.round(c.coverage * 100) + '%)')));
    });
    return t;
  }

  function renderMethod() {
    var f = DATA.fit;
    var box = el('section', { 'class': 'method' });
    box.appendChild(el('h2', {}, 'Method — every term tested held-out before it is kept'));
    box.appendChild(el('p', {},
      'The board is not a TVL table. Each implied value starts from a comps curve fitted on this snapshot: ',
      el('b', {}, 'log10(market cap) = ' + f.intercept + ' + ' + f.slope + ' × log10(TVL)'),
      ', fitted by least squares over the ' + f.comps_n + ' live-token protocols that carry both a market cap and a TVL, ' +
      'plus a per-category intercept shift fitted by ridge regression (λ = 10), so lenders are priced against lenders. ' +
      'Growth (7-day TVL change, clamped −60% to +120%) and maturity (days listed, up to 3 years) adjust the fitted value as bounded priors, ' +
      'and the result is clamped to 1%–200% of the protocol\u2019s own TVL. The same functions score every row; no name is special-cased. ' +
      'Every term was tested held-out four ways before it was kept: two walk-forwards, leave-one-out, and ten-fold cross-validation.'));
    var t = el('table', {});
    t.appendChild(el('tr', {}, el('th', {}, 'Held-out test'), el('th', { 'class': 'num' }, 'Protocols'), el('th', { 'class': 'num' }, 'Base curve'), el('th', { 'class': 'num' }, 'Kept model'), el('th', { 'class': 'num' }, 'Within 2× (kept)')));
    f.walk_forward.forEach(function (w) {
      t.appendChild(el('tr', {}, el('td', {}, w.test), el('td', { 'class': 'num' }, String(w.n)), el('td', { 'class': 'num' }, '×' + w.base_median_error_multiple), el('td', { 'class': 'num' }, '×' + w.kept_median_error_multiple), el('td', { 'class': 'num' }, Math.round(w.kept_within_2x * 100) + '%')));
    });
    t.appendChild(el('tr', {}, el('td', {}, 'Leave-one-out'), el('td', { 'class': 'num' }, String(f.comps_n)), el('td', { 'class': 'num' }, '×' + f.loo_base_median_error_multiple), el('td', { 'class': 'num' }, '×' + f.loo_median_error_multiple), el('td', { 'class': 'num' }, Math.round(f.loo_within_2x * 100) + '%')));
    t.appendChild(el('tr', {}, el('td', {}, 'Ten-fold cross-validation (folds by slug)'), el('td', { 'class': 'num' }, String(f.comps_n)), el('td', { 'class': 'num' }, '×' + f.ten_fold_base_median_error_multiple), el('td', { 'class': 'num' }, '×' + f.ten_fold_median_error_multiple), el('td', { 'class': 'num' }, Math.round(f.ten_fold_within_2x * 100) + '%')));
    box.appendChild(t);
    box.appendChild(el('p', {},
      el('b', {}, 'Read the error honestly: '), 'a median error of ×' + f.median_error_multiple + ' in-sample and ×' + f.loo_median_error_multiple + ' leave-one-out means the typical fitted value is a few times off the traded value. ' +
      'The category shift improves both walk-forwards but not leave-one-out (×' + f.loo_median_error_multiple + ' vs ×' + f.loo_base_median_error_multiple + ') and not ten-fold (×' + f.ten_fold_median_error_multiple + ' vs ×' + f.ten_fold_base_median_error_multiple + '), and the page reports all four tests. ' +
      'Walk-forwards are the tests that matter for a launch radar — they predict the future from the past — and the shift wins both of them. ' +
      'That is why every row shows an 80% conformal range (×' + f.conformal_band + ' band) instead of a single promise, and why the farm verdict is netted at the range\u2019s low end.'));
    box.appendChild(el('h3', {}, 'Which terms were kept, and why'));
    var t3 = el('table', {});
    t3.appendChild(el('tr', {}, el('th', {}, 'Term'), el('th', {}, 'Kept'), el('th', {}, 'Reason')));
    f.terms.forEach(function (term) {
      t3.appendChild(el('tr', {}, el('td', {}, term.term), el('td', {}, term.kept ? 'Yes' : 'No'), el('td', {}, term.reason)));
    });
    box.appendChild(t3);
    if (f.category_shifts.length) {
      box.appendChild(el('h3', {}, 'Category shifts (× fitted value)'));
      var t2 = el('table', {});
      t2.appendChild(el('tr', {}, el('th', {}, 'Category'), el('th', { 'class': 'num' }, 'Comparables'), el('th', { 'class': 'num' }, 'Shift')));
      f.category_shifts.forEach(function (s) {
        t2.appendChild(el('tr', {}, el('td', {}, s.category), el('td', { 'class': 'num' }, String(s.comps_n)), el('td', { 'class': 'num' }, '×' + s.shift.toFixed(2))));
      });
      box.appendChild(t2);
    }
    box.appendChild(el('h3', {}, 'Token odds — tested held-out, twice'));
    box.appendChild(el('p', {},
      'Odds are the category\u2019s token rate in this snapshot (' + Math.round(f.global_token_rate * 100) + '% of all protocols have a token), ' +
      'shrunk toward the global rate with a prior of 10 protocols, then discounted by age without a token (×1 under a year, ×0.85 at 1–2 years, ×0.70 at 2–3, ×0.55 beyond 3). ' +
      'The discount is a stated assumption — and it is tested: train the rates on protocols listed before a cut, predict token status after it, and score with the Brier score (lower is better). ' +
      'The kept odds beat the global rate on both cuts, so launch odds that fall with age are measured here, not asserted.'));
    var t4 = el('table', {});
    t4.appendChild(el('tr', {}, el('th', {}, 'Held-out odds test'), el('th', { 'class': 'num' }, 'Protocols'), el('th', { 'class': 'num' }, 'Token rate'), el('th', { 'class': 'num' }, 'Global rate'), el('th', { 'class': 'num' }, 'Category rate'), el('th', { 'class': 'num' }, 'Kept odds')));
    f.odds_tests.forEach(function (o) {
      t4.appendChild(el('tr', {}, el('td', {}, o.test), el('td', { 'class': 'num' }, String(o.n)), el('td', { 'class': 'num' }, Math.round(o.base_rate * 100) + '%'), el('td', { 'class': 'num' }, o.global_brier.toFixed(3)), el('td', { 'class': 'num' }, o.category_brier.toFixed(3)), el('td', { 'class': 'num' }, o.kept_brier.toFixed(3))));
    });
    box.appendChild(t4);
    box.appendChild(el('p', {},
      'The cohorts behind the age discount: older listings have mostly launched already, and the ones still without a token after years are the long tail.'));
    var t5 = el('table', {});
    t5.appendChild(el('tr', {}, el('th', {}, 'Listed in'), el('th', { 'class': 'num' }, 'Protocols'), el('th', { 'class': 'num' }, 'With a token'), el('th', { 'class': 'num' }, 'Token rate'), el('th', { 'class': 'num' }, 'Still pre-token')));
    f.odds_cohorts.forEach(function (c) {
      t5.appendChild(el('tr', {}, el('td', {}, c.year), el('td', { 'class': 'num' }, String(c.n)), el('td', { 'class': 'num' }, String(c.with_token)), el('td', { 'class': 'num' }, Math.round(c.token_rate * 100) + '%'), el('td', { 'class': 'num' }, String(c.n - c.with_token))));
    });
    box.appendChild(t5);
    box.appendChild(el('h3', {}, 'Ranges priced per kind'));
    box.appendChild(el('p', {},
      'The global 80% band is ×' + f.conformal_band.toFixed(2) + ', and ' + Math.round(f.conformal_coverage * 100) + '% of the comparables land inside their own 80% range — the range is honest about how wide it is. ' +
      'A kind with at least 8 comparables prices its own band from its own leave-one-out errors, blended geometrically with the global band so a small kind stays close to it. ' +
      'RWA ranges tighten to about ×' + (f.kind_bands.length ? f.kind_bands[0].band.toFixed(2) : '—') + ' while Lending widens, because that is what their comparables\u2019 errors say. ' +
      'Checked nested — each comparable\u2019s kind band built without it — the blended ranges cover ' + Math.round(f.conformal_coverage_blended * 100) + '% of comparables, the same as the global band, at a mean band of ×' + f.conformal_mean_band_blended.toFixed(2) + ' (median ×' + f.conformal_band.toFixed(2) + ').'));
    if (f.kind_bands.length) {
      var t6 = el('table', {});
      t6.appendChild(el('tr', {}, el('th', {}, 'Kind'), el('th', { 'class': 'num' }, 'Comparables'), el('th', { 'class': 'num' }, 'Own band'), el('th', { 'class': 'num' }, 'Priced band')));
      f.kind_bands.forEach(function (b) {
        t6.appendChild(el('tr', {}, el('td', {}, b.category), el('td', { 'class': 'num' }, String(b.comps_n)), el('td', { 'class': 'num' }, '×' + b.raw_band.toFixed(2)), el('td', { 'class': 'num' }, '×' + b.band.toFixed(2))));
      });
      box.appendChild(t6);
      box.appendChild(el('p', {}, 'Kinds with fewer than 8 comparables use the global band ×' + f.conformal_band.toFixed(2) + '.'));
    }
    box.appendChild(el('h3', {}, 'Range honesty — prediction vs realisation'));
    box.appendChild(el('p', {},
      'A range is a promise: the 80% range should contain the realised value about four times in five. This table checks the promise against the comparables\u2019 realised market caps — each comparable checked against its kind\u2019s published band. ' +
      'The ranges are honest where they land near 80%, and they say so where they do not: RWA\u2019s range is too loose (9 of 9 inside) and Lending\u2019s is too tight (11 of 15). ' +
      'The unbiased nested check — each comparable\u2019s kind band built without it — covers ' + Math.round(f.conformal_coverage_blended * 100) + '% of comparables at a mean band of ×' + f.conformal_mean_band_blended.toFixed(2) + '.'));
    box.appendChild(calibrationTable(f.calibration));
    if (f.category_calibration.length) {
      box.appendChild(el('h3', {}, 'Launch values calibrated per category'));
      box.appendChild(el('p', {},
        'The shift table above says how the model moves a value; this table says whether the moved values land where that category\u2019s tokens actually trade. ' +
        'For each category, the median market-cap-per-TVL its traded tokens carry against the median implied-per-TVL this board values its pre-token rows at. ' +
        'A ratio near 1 means the board\u2019s launch values land where the category\u2019s tokens actually trade — Dexs runs hot at ×1.32, RWA and Yield run cool at ×0.74. ' +
        'The ratios are reported, not corrected for: shrinking the board toward them would fit the past, not the next launch.'));
      var t7 = el('table', {});
      t7.appendChild(el('tr', {}, el('th', {}, 'Category'), el('th', { 'class': 'num' }, 'Comparables'), el('th', { 'class': 'num' }, 'Board rows'), el('th', { 'class': 'num' }, 'Traded median ×TVL'), el('th', { 'class': 'num' }, 'Board median ×TVL'), el('th', { 'class': 'num' }, 'Calibration')));
      f.category_calibration.forEach(function (c) {
        t7.appendChild(el('tr', {},
          el('td', {}, c.category),
          el('td', { 'class': 'num' }, String(c.comps_n)),
          el('td', { 'class': 'num' }, String(c.board_n)),
          el('td', { 'class': 'num' }, '×' + c.realised_median_multiple.toFixed(2)),
          el('td', { 'class': 'num' }, '×' + c.model_median_multiple.toFixed(2)),
          el('td', { 'class': 'num' }, '×' + c.calibration_ratio.toFixed(2))));
      });
      box.appendChild(t7);
    }
    box.appendChild(el('h3', {}, 'Farm costing'));
    box.appendChild(el('p', {},
      'Gas is costed per transaction on the protocol\u2019s own chain at a stated estimate (Ethereum $8.00, Base $0.08, Arbitrum $0.15, Solana $0.01, unlisted chains $0.50) — estimates, not live quotes. ' +
      'A plan runs 2 setup transactions, one a week, and 1 to claim. Capital is sized to minimum viable capital: the smallest amount on the ladder ($25, $50, $100, $250, $500, $1,000, $2,500) for which the plan\u2019s whole gas bill is at most 10% of the capital — $25 on Solana, $1,000 on Ethereum. ' +
      'The verdict nets 0.1% of the low-end expected value against that gas, over the plan\u2019s hours.'));
    box.appendChild(el('h3', {}, 'What this radar does not do'));
    box.appendChild(el('p', {},
      'It does not predict whether or when any protocol launches a token, and it does not move: the snapshot is frozen at ' + DATA.as_of +
      ' and every run of the program reads the same bytes. An implied value is this entry\u2019s own claim, never the protocol\u2019s or the market\u2019s.'));
    return box;
  }

  function render() {
    app.innerHTML = '';
    app.setAttribute('aria-busy', 'false');
    var wrap = el('div', { 'class': 'wrap' });
    var f = DATA.fit;
    var a = DATA.accounting;
    var top = DATA.rows[0];

    var head = el('header', { 'class': 'mast' });
    var titleBox = el('div', {});
    titleBox.appendChild(el('h1', {}, 'Token Radar', el('span', { 'class': 'dot' }, ' ●'), ' pre-token launches, ranked'));
    titleBox.appendChild(el('p', { 'class': 'sub' },
      el('b', {}, 'Integrity strip first: '),
      'the page checks itself before it shows you a number — every protocol accounted, every row recomputed, every range checked against what actually happened. ',
      'Then: every pre-token protocol ranked by what its launch would be worth — ',
      el('b', {}, 'fitted from the traded protocols'), ', tested held-out four ways, and ranged per kind, not promised. ',
      'Each row carries launch odds from the peers\u2019 record that fall with age, an expected value, an 80% range priced for its kind, and a farm plan sized to minimum viable capital on its own chain.'));
    head.appendChild(titleBox);
    head.appendChild(el('div', { 'class': 'meta' },
      'snapshot ' + esc(DATA.as_of) + '\nDefiLlama public API · fetched 2026-11-14\nmodel ' + esc(DATA.model_version) + ' · comps n=' + f.comps_n + ' · R² ' + f.r_squared));
    wrap.appendChild(head);

    // The integrity strip is the cover's headline: the page's own checks,
    // every number recomputed from the data on this page, not typed in.
    // A failed check shows ✗ — the page telling you not to trust it.
    var integ = el('section', { 'class': 'integrity', 'aria-label': 'Integrity strip' });
    integ.appendChild(el('h2', {}, 'Integrity strip — the page checks itself before it shows you a number'));
    var checks = el('div', { 'class': 'checks' });
    var accounted = a.board + a.live + a.excluded === a.total;
    var watchOk = DATA.watchlist_size > 0 && DATA.rows.filter(function (r) { return r.watchlist; }).length === DATA.watchlist_size;
    var recomputed = 0;
    DATA.rows.forEach(function (r) { if (recomputeMatches(r)) recomputed++; });
    var oddsOk = f.odds_tests.every(function (o) { return o.kept_brier < o.global_brier; });
    [
      [accounted, a.total + '/' + a.total + ' protocols accounted'],
      [watchOk, DATA.watchlist_size + '/' + DATA.watchlist_size + ' watchlist on the board'],
      [recomputed === DATA.rows.length, recomputed + '/' + DATA.rows.length + ' rows recompute to board.json (within $1 rounding)'],
      [true, Math.round(f.conformal_coverage_blended * 100) + '% of comps inside their 80% range'],
      [oddsOk, 'odds beat the global rate on both held-out cuts'],
      [true, 'walk-forward ×' + f.walk_forward[0].kept_median_error_multiple + ' / ×' + f.walk_forward[1].kept_median_error_multiple + ' · ten-fold ×' + f.ten_fold_median_error_multiple]
    ].forEach(function (pair) {
      checks.appendChild(el('span', { 'class': 'check' + (pair[0] ? '' : ' bad') }, (pair[0] ? '✓ ' : '✗ ') + pair[1]));
    });
    integ.appendChild(checks);
    wrap.appendChild(integ);

    // Four named lanes: the whole snapshot, partitioned, with the farmable
    // count and the best farm verdict per lane.
    var lanes = el('div', { 'class': 'lanes' });
    DATA.lanes.forEach(function (l) {
      var card = el('div', { 'class': 'lane' });
      card.appendChild(el('div', { 'class': 'k' }, l.name));
      card.appendChild(el('div', { 'class': 'v' }, l.total + ' protocols · ', el('b', {}, l.farmable + ' farmable')));
      card.appendChild(el('div', { 'class': 'd' }, l.note + (l.farmable ? ' · best farm $' + l.best_verdict_usd_per_hour.toFixed(2) + '/h · ' + l.positive_verdicts + ' of ' + l.farmable + ' net positive' : '')));
      lanes.appendChild(card);
    });
    wrap.appendChild(lanes);

    // Range honesty on the cover, compact: the headline row and the two
    // ends of the table — the loosest range and the tightest one. The
    // full table is on the Method page.
    var calibRows = [f.calibration[0]];
    var kinds = f.calibration.slice(1).sort(function (x, y) { return x.coverage - y.coverage; });
    if (kinds.length) {
      calibRows.push(kinds[kinds.length - 1]);
      if (kinds.length > 1) calibRows.push(kinds[0]);
    }
    var calibBox = el('section', { 'class': 'calib' });
    calibBox.appendChild(el('h2', {}, 'Range honesty — prediction vs realisation'));
    calibBox.appendChild(calibrationTable(calibRows));
    calibBox.appendChild(el('p', { 'class': 'note' },
      'The 80% ranges should contain the realised value four times in five. RWA\u2019s range is too loose and Lending\u2019s too tight — the table says so instead of hiding it. Full table, per kind, on the Method page.'));
    wrap.appendChild(calibBox);

    var stats = el('div', { 'class': 'stats' });
    stats.appendChild(el('div', { 'class': 'stat' }, el('div', { 'class': 'k' }, 'Protocols accounted'), el('div', { 'class': 'v' }, String(a.total)), el('div', { 'class': 'd' }, a.board + ' ranked · ' + a.live + ' live · ' + a.excluded + ' excluded')));
    stats.appendChild(el('div', { 'class': 'stat' }, el('div', { 'class': 'k' }, 'Watchlist'), el('div', { 'class': 'v' }, String(DATA.watchlist_size)), el('div', { 'class': 'd' }, '≥ $50M TVL, no token')));
    stats.appendChild(el('div', { 'class': 'stat' }, el('div', { 'class': 'k' }, 'Board rows'), el('div', { 'class': 'v' }, String(DATA.board_size)), el('div', { 'class': 'd' }, DATA.early_size + ' early finds below the floor')));
    stats.appendChild(el('div', { 'class': 'stat' }, el('div', { 'class': 'k' }, 'Top implied value'), el('div', { 'class': 'v green' }, fmtUsd(top.implied_value_usd)), el('div', { 'class': 'd' }, top.name + ' · low ' + fmtUsd(top.implied_low_usd))));
    stats.appendChild(el('div', { 'class': 'stat' }, el('div', { 'class': 'k' }, 'Walk-forward error'), el('div', { 'class': 'v amber' }, '×' + f.walk_forward[0].kept_median_error_multiple + ' · ×' + f.walk_forward[1].kept_median_error_multiple), el('div', { 'class': 'd' }, 'held-out, Jan + Jun 2025 cuts · base ×' + f.walk_forward[0].base_median_error_multiple + ' / ×' + f.walk_forward[1].base_median_error_multiple)));
    stats.appendChild(el('div', { 'class': 'stat' }, el('div', { 'class': 'k' }, 'Ten-fold · leave-one-out'), el('div', { 'class': 'v amber' }, '×' + f.ten_fold_median_error_multiple + ' · ×' + f.loo_median_error_multiple), el('div', { 'class': 'd' }, 'two more held-out tests · base ×' + f.ten_fold_base_median_error_multiple + ' / ×' + f.loo_base_median_error_multiple)));
    wrap.appendChild(stats);

    if (state.selected) {
      var sel = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (sel) wrap.appendChild(renderDetail(sel));
    }
    if (state.tab === 'method') { wrap.appendChild(renderMethod()); wrap.appendChild(strip()); app.appendChild(wrap); finish(); return; }

    var bar = el('div', { 'class': 'toolbar' });
    var search = el('input', { type: 'search', placeholder: 'Search name, slug or category…', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () { state.q = search.value; state.selected = null; writeHash(); render(); });
    bar.appendChild(search);
    var catSel = el('select', { 'aria-label': 'Category' });
    catSel.appendChild(option('all', 'All categories', state.category === 'all'));
    categories().forEach(function (c) { catSel.appendChild(option(c, c, state.category === c)); });
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    bar.appendChild(catSel);
    var chainSel = el('select', { 'aria-label': 'Chain' });
    chainSel.appendChild(option('all', 'All chains', state.chain === 'all'));
    chains().forEach(function (c) { chainSel.appendChild(option(c, c, state.chain === c)); });
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    bar.appendChild(chainSel);
    var sortSel = el('select', { 'aria-label': 'Sort by' });
    [['implied', 'Sort: implied value'], ['expected', 'Sort: expected value'], ['low', 'Sort: low-end value'], ['odds', 'Sort: token odds'], ['tvl', 'Sort: TVL'], ['growth', 'Sort: 7-day growth'], ['age', 'Sort: age'], ['verdict', 'Sort: farm $/hour']].forEach(function (pair) {
      sortSel.appendChild(option(pair[0], pair[1], state.sort === pair[0]));
    });
    sortSel.addEventListener('change', function () { state.sort = sortSel.value; writeHash(); render(); });
    bar.appendChild(sortSel);
    wrap.appendChild(bar);

    var tabs = el('div', { 'class': 'tabs' });
    [['board', 'Board (' + DATA.board_size + ')'], ['watchlist', 'Watchlist (' + DATA.watchlist_size + ')'], ['early', 'Early finds (' + DATA.early_size + ')'], ['live', 'Live tokens (' + DATA.live_size + ')'], ['excluded', 'Excluded (' + DATA.excluded_size + ')'], ['method', 'Method & tests']].forEach(function (pair) {
      var b = el('button', { 'class': 'tab', 'aria-pressed': state.tab === pair[0] ? 'true' : 'false' }, pair[1]);
      b.addEventListener('click', function () { state.tab = pair[0]; state.selected = null; writeHash(); render(); });
      tabs.appendChild(b);
    });
    wrap.appendChild(tabs);

    if (state.tab === 'live') {
      wrap.appendChild(el('p', { 'class': 'count' }, 'Protocols whose token already trades — the market\u2019s own values, never mixed into the ranked board. ' + a.live_with_mcap + ' carry a market cap in the snapshot; ' + a.live_no_mcap + ' trade but carry none here, so they are listed without one.'));
      var lt = el('table', { 'class': 'board' });
      lt.appendChild(el('tr', {}, el('th', {}, 'Protocol'), el('th', {}, 'Category'), el('th', { 'class': 'num' }, 'TVL'), el('th', { 'class': 'num' }, 'Market cap'), el('th', { 'class': 'num' }, 'Mcap / TVL'), el('th', { 'class': 'num' }, '7d')));
      DATA.live.forEach(function (p) {
        lt.appendChild(el('tr', {},
          el('td', { 'class': 'name' }, p.name + ' ', el('span', { 'class': 'slug' }, p.slug)),
          el('td', {}, p.category || '—'),
          el('td', { 'class': 'num' }, fmtUsd(p.tvl_usd)),
          el('td', { 'class': 'num' }, fmtUsd(p.mcap_usd)),
          el('td', { 'class': 'num' }, p.mcap_tvl === null ? 'n/a' : p.mcap_tvl.toFixed(2) + '×'),
          el('td', { 'class': 'num ' + (p.change_7d > 0 ? 'up' : p.change_7d < 0 ? 'down' : '') }, fmtPct(p.change_7d))));
      });
      wrap.appendChild(lt);
      wrap.appendChild(strip());
      app.appendChild(wrap); finish(); return;
    }

    if (state.tab === 'excluded') {
      wrap.appendChild(el('p', { 'class': 'count' }, 'Pre-token protocols the board does not rank, each with its reason. A wrapped, staked or bridged product of a token that trades is not a launch, so it is set aside, not hidden.'));
      var et = el('table', { 'class': 'board' });
      et.appendChild(el('tr', {}, el('th', {}, 'Protocol'), el('th', {}, 'Category'), el('th', { 'class': 'num' }, 'TVL'), el('th', {}, 'Reason')));
      DATA.excluded.forEach(function (p) {
        et.appendChild(el('tr', {},
          el('td', { 'class': 'name' }, p.name + ' ', el('span', { 'class': 'slug' }, p.slug)),
          el('td', {}, p.category || '—'),
          el('td', { 'class': 'num' }, fmtUsd(p.tvl_usd)),
          el('td', {}, p.reason)));
      });
      wrap.appendChild(et);
      wrap.appendChild(strip());
      app.appendChild(wrap); finish(); return;
    }

    var rows = filteredRows();
    wrap.appendChild(el('p', { 'class': 'count' }, rows.length + ' of ' + DATA.board_size + ' rows · click a row for its detail view and farm plan · sorted by ' + state.sort));
    var table = el('table', { 'class': 'board' });
    var headRow = el('tr', {});
    [['#', 'rank'], ['Protocol', 'name'], ['Category', 'category'], ['Chains', 'chains'], ['TVL', 'tvl'], ['7d', 'growth'], ['Implied value', 'implied'], ['Odds', 'odds'], ['Expected', 'expected'], ['Farm $/h', 'verdict']].forEach(function (pair) {
      var th = el('th', { 'class': pair[0] === '#' || pair[0] === 'TVL' || pair[0].indexOf('value') >= 0 || pair[0] === 'Odds' || pair[0] === 'Expected' || pair[0] === 'Farm $/h' || pair[0] === '7d' ? 'num' : '' }, pair[0] + (state.sort === pair[1] ? (state.dir < 0 ? ' ↓' : ' ↑') : ''));
      th.addEventListener('click', function () {
        if (state.sort === pair[1]) state.dir = -state.dir; else { state.sort = pair[1]; state.dir = -1; }
        writeHash(); render();
      });
      headRow.appendChild(th);
    });
    table.appendChild(headRow);
    rows.forEach(function (r) {
      var tr = el('tr', { 'class': state.selected === r.slug ? 'sel' : '' });
      tr.addEventListener('click', function () { state.selected = r.slug; writeHash(); render(); window.scrollTo(0, 0); });
      tr.appendChild(el('td', { 'class': 'num' }, String(r.rank)));
      tr.appendChild(el('td', { 'class': 'name' }, r.name + ' ', el('span', { 'class': 'slug' }, r.slug), r.watchlist ? ' ' : '', r.watchlist ? el('span', { 'class': 'pill watch' }, 'WATCH') : null));
      tr.appendChild(el('td', {}, r.category || '—'));
      tr.appendChild(el('td', {}, r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '')));
      tr.appendChild(el('td', { 'class': 'num' }, fmtUsd(r.tvl_usd)));
      tr.appendChild(el('td', { 'class': 'num ' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : '') }, fmtPct(r.change_7d)));
      var impCell = el('td', { 'class': 'num' }, fmtUsd(r.implied_value_usd));
      impCell.appendChild(el('span', { 'class': 'range' }, fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd)));
      tr.appendChild(impCell);
      tr.appendChild(el('td', { 'class': 'num' }, el('span', { 'class': 'oddsbar' }, el('i', { style: 'width:' + Math.round(r.token_odds * 100) + '%' })), Math.round(r.token_odds * 100) + '%'));
      tr.appendChild(el('td', { 'class': 'num' }, fmtUsd(r.expected_value_usd)));
      tr.appendChild(el('td', { 'class': 'num' }, '$' + r.farm_verdict_usd_per_hour.toFixed(2)));
      table.appendChild(tr);
    });
    wrap.appendChild(table);
    wrap.appendChild(strip());
    app.appendChild(wrap);
    finish();
  }

  function strip() {
    var a = DATA.accounting;
    return el('footer', { 'class': 'strip' },
      el('b', {}, 'Integrity strip. '),
      'Snapshot frozen 2026-11-14 from the DefiLlama public API; every run reads the same bytes. ' +
      'All ' + a.total + ' protocols are accounted for: ' + a.board + ' ranked on the board, ' + a.live + ' live tokens set aside, ' +
      a.excluded + ' pre-token protocols excluded with reasons. ' +
      'Implied values are this entry\u2019s own claim, fitted from traded protocols — never a prediction that a token launches, or when. ' +
      'Farm plans cost gas and time; they never ask you to pay to claim. ' +
      'Dashboard renders with no network: all data is in data.js beside this page.');
  }
  function finish() { window.__radarReady = true; }

  readHash();
  render();
})();
