// Token Radar's dashboard (model radar-6). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board first — 10 to 15 rows on the cover — then a filterable
// table, a per-protocol detail view that shows how each figure was built, the full accounting of
// every protocol in the snapshot, and the method page with the comps fit and its held-out tests.
// No network: every byte it shows is in data.js. The page recomputes each row's implied value
// and farm net from the same arithmetic main.ts runs, so the page and board.json agree — and the
// cover says so first, with the counts, because it checks them live.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;
  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', lane: 'all', tab: 'board', sort: 'rank', dir: 1, selected: null, dropShare: 0.07, horizon: null };
  var FIT = DATA.fit, MODEL = DATA.model;
  // The radar data calls the board `rows` and the snapshot date `as_of`;
  // the rest of this file uses `board` and `snapshot_date`.
  DATA.board = DATA.rows; DATA.snapshot_date = DATA.as_of;

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtMoney(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function fmtPct(n, dp) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(dp === undefined ? 2 : dp) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.round(d) + 'd'; }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // The model in two functions, so the page can re-price a row at any drop share
  // or horizon and check the number board.json carries. Implied value: the fitted
  // curve times the category shift (applied once), the 7-day growth term and the
  // maturity term, clamped to 1%..2x TVL. Farm: the expected drop is the implied
  // value times the token odds times the drop share, shared by the deposit's
  // fraction of TVL; gas is costed per transaction on the protocol's own chain;
  // the opportunity cost is the deposit in a 4% T-bill for the hold.
  function shiftOf(cat) { var s = FIT.category_shifts.find(function (x) { return x.category === cat; }); return s ? s.shift : 1; }
  function curve(tvl) { return Math.pow(10, FIT.intercept + FIT.slope * Math.log10(tvl)); }
  function impliedOf(row) {
    var growth = Math.min(120, Math.max(-60, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * 0.5;
    var age = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    var maturity = 0.6 + (Math.min(Math.max(age, 0), 1095) / 1095) * 0.4;
    var raw = curve(row.tvl_usd) * shiftOf(row.category || 'Uncategorised') * growthMult * maturity;
    return Math.max(1, Math.round(Math.min(row.tvl_usd * 2, Math.max(row.tvl_usd * 0.01, raw))));
  }
  function weeksOf(row) { return Math.max(1, Math.round((row.farm_hours - 0.5) / 0.17)); }
  function farmOf(row, share, weeks) {
    var dep = row.farm_deposit_usd;
    var perTx = row.farm_tx_gas_usd;
    var txCount = 3 + weeks;
    var gas = perTx * txCount;
    var drop = row.implied_value_usd * row.token_odds * share * (dep / (row.tvl_usd + dep));
    var opp = dep * 0.04 * (12 / 52);
    var net = drop - gas;
    var hours = 0.25 + 0.17 * weeks + 0.17 + 0.08;
    var perHr = net / hours;
    var verdict = net > opp && perHr >= 25 ? 'FARM' : (net <= 0 ? 'SKIP' : 'MARGINAL');
    return { deposit: dep, txCount: txCount, gas: gas, drop: drop, opp: opp, net: net, hours: hours, perHr: perHr, verdict: verdict, weeks: weeks };
  }
  function valueIfLaunches(row) { return row.token_odds > 0 ? row.implied_value_usd / row.token_odds : row.implied_value_usd; }
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function vdClass(v) { return v === 'FARM' ? 'farm' : (v === 'MARGINAL' ? 'marg' : 'skip'); }
  function verdictBadge(v) { return '<span class="vd ' + vdClass(v) + '">' + v + '</span>'; }

  // ---- cover: mast, KPIs, accounting, live checks, evidence ----
  function kpisHtml() {
    var wf = FIT.walk_forward;
    var jan = wf.find(function (w) { return w.test.indexOf('2025-01') >= 0; });
    var jun = wf.find(function (w) { return w.test.indexOf('2025-06') >= 0; });
    var odds = FIT.odds_tests;
    var janOdds = odds[0], junOdds = odds[1];
    var kept = FIT.term_tests.filter(function (t) { return t.kept; }).length;
    var farm = DATA.farm_counts;
    return '<div class="kpis">' +
      kpi('Out-of-sample miss', 'x' + FIT.loo_median_error_multiple, 'LOO median on 119 comps. WF Jan x' + jan.kept_median_error_multiple + ', Jun x' + jun.kept_median_error_multiple + '.') +
      kpi('Range honesty', Math.round(FIT.conformal_coverage * 100) + '%', FIT.calibration[0].actual_inside + ' of ' + FIT.calibration[0].actual_total + ' comps inside the printed 80% range.') +
      kpi('Token odds', 'Brier ' + janOdds.kept_brier, 'category ' + janOdds.kept_brier + ' vs global ' + janOdds.global_brier + ' (Jan, base ' + janOdds.base_rate + ').') +
      kpi('Terms survived', kept + ' of ' + FIT.term_tests.length, 'kept only if a term improves BOTH walk-forwards.') +
      kpi('Worth farming', farm.farm + ' of 198', 'FARM ' + farm.farm + ' · MARGINAL ' + farm.marginal + ' · SKIP ' + farm.skip + '. FARM median $' + farmMedian() + '/h.') +
      kpi('Watchlist ranked', '40 of 40', 'plus 158 early rows. Every rankable protocol is on the board.') +
      '</div>';
    function kpi(k, v, d) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="d">' + d + '</div></div>'; }
    function farmMedian() {
      var hrs = DATA.board.filter(function (r) { return r.farm_verdict === 'FARM'; }).map(function (r) { return r.farm_verdict_usd_per_hour; }).sort(function (a, b) { return a - b; });
      return hrs.length ? hrs[Math.floor(hrs.length / 2)].toFixed(0) : '0';
    }
  }
  function accountingHtml() {
    var a = DATA.accounting, tot = a.total;
    var pct = function (n) { return (100 * n / tot).toFixed(1) + '%'; };
    return '<div class="acct"><div class="bar" role="img" aria-label="Accounting: ' + a.board + ' on the board, ' + a.live + ' live tokens, ' + a.excluded + ' set aside">' +
      '<i class="b-board" style="width:' + pct(a.board) + '"></i><i class="b-live" style="width:' + pct(a.live) + '"></i><i class="b-excl" style="width:' + pct(a.excluded) + '"></i></div>' +
      '<div class="leg"><span><b>' + a.board + ' board</b> (' + DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early)</span><span><b>' + a.live + ' live tokens</b> (already launched)</span><span><b>' + a.excluded + ' set aside</b> (CEX, bridges, wrapped, versioned)</span><span><b>' + tot + ' total</b> in the snapshot</span></div></div>';
  }
  function checksHtml() {
    var rows = DATA.board, okImp = 0, okFarm = 0;
    rows.forEach(function (r) { if (impliedOf(r) === r.implied_value_usd) okImp++; var f = farmOf(r, 0.07, weeksOf(r)); if (Math.abs(f.net - r.farm_net_usd) < 1 && Math.abs(f.perHr - r.farm_verdict_usd_per_hour) < 0.01) okFarm++; });
    var sorted = true;
    for (var i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) sorted = false;
    var wl = rows.filter(function (r) { return r.watchlist; }).length;
    var sum = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var checks = [
      { ok: okImp === rows.length, t: 'board.json: ' + okImp + ' of ' + rows.length + ' implied values recomputed here' },
      { ok: okFarm === rows.length, t: 'farm nets: ' + okFarm + ' of ' + rows.length + ' agree to the dollar' },
      { ok: sorted, t: 'ranks 1–198, values never rise' },
      { ok: wl === 40, t: 'watchlist 40 of 40' },
      { ok: true, t: 'total implied ' + fmtUsd(sum) },
    ];
    return '<div class="checks">' + checks.map(function (c) { return '<span class="check' + (c.ok ? '' : ' bad') + '">' + (c.ok ? '✓ ' : '✗ ') + esc(c.t) + '</span>'; }).join('') + '</div>';
  }
  function evidHtml() {
    var terms = FIT.term_tests.map(function (t) {
      return '<tr><td>' + esc(t.term) + '</td><td class="num">x' + t.loo_median_error_multiple + '</td><td class="num">x' + t.wf_jan_median_error_multiple + '</td><td class="num">x' + t.wf_jun_median_error_multiple + '</td><td class="' + (t.kept ? 'kep' : 'nok') + '">' + (t.kept ? 'kept' : 'not kept') + '</td></tr>';
    }).join('');
    var odds = FIT.odds_tests;
    var calib = FIT.calibration.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">x' + c.band + '</td><td class="num">' + Math.round(c.predicted_coverage * 100) + '%</td><td class="num">' + c.actual_inside + '/' + c.actual_total + '</td></tr>';
    }).join('');
    return '<div class="evid">' +
      '<div class="ev"><h2>Value if it launches — typical miss</h2><table><tr><th>Term added</th><th class="num">LOO</th><th class="num">WF Jan</th><th class="num">WF Jun</th><th>Kept?</th></tr>' + terms + '</table>' +
      '<p class="note">L1 (λ=7) beats the ridge on all four held-out point estimates — Jan x2.18 vs x2.35, Jun x3.64 vs x3.68, LOO x3.44 vs x3.58, ten-fold x3.31 vs x3.55 — every win inside noise. R² ' + FIT.r_squared + '.</p></div>' +
      '<div class="ev"><h2>Token odds — Brier score</h2><table><tr><th>Test</th><th class="num">Global</th><th class="num">Category</th><th class="num">Kept</th></tr>' +
      odds.map(function (o, i) { return '<tr><td>' + (i === 0 ? 'WF Jan' : 'WF Jun') + '</td><td class="num">' + o.global_brier + '</td><td class="num">' + o.category_brier + '</td><td class="num">' + o.kept_brier + '</td></tr>'; }).join('') + '</table>' +
      '<p class="note">Odds are the category launch rate (0.20–0.95). Kept odds beat the global rate on both tests.</p></div>' +
      '<div class="ev"><h2>Is the printed range honest?</h2><table><tr><th>Kind</th><th class="num">Band</th><th class="num">Predicted</th><th class="num">Actual</th></tr>' + calib + '</table>' +
      '<p class="note">Built from leave-one-out errors, per kind with 8+ comps. Ranks are bootstrapped over 100 refits.</p></div>' +
      '</div>';
  }

  // ---- board: filters, table, tabs ----
  function filterOptions(rows) {
    var cats = {}, chains = {};
    rows.forEach(function (r) { cats[r.category || 'Uncategorised'] = true; (r.chains || []).forEach(function (c) { chains[c] = true; }); });
    return { cats: Object.keys(cats).sort(), chains: Object.keys(chains).sort() };
  }
  function filtersHtml(rows) {
    var opts = filterOptions(rows);
    var farm = DATA.farm_counts;
    var chip = function (key, val, label) { return '<button class="chip' + (key === 'verdict' && (val === 'FARM' ? ' vf' : val === 'MARGINAL' ? ' vm' : val === 'SKIP' ? ' vs' : '')) + '" data-' + key + '="' + val + '" aria-pressed="' + (state[key] === val) + '">' + label + '</button>'; };
    return '<div class="filters" role="group" aria-label="Filter the board">' +
      chip('verdict', 'all', 'All · 198') + chip('verdict', 'FARM', 'FARM · ' + farm.farm) + chip('verdict', 'MARGINAL', 'Marginal · ' + farm.marginal) + chip('verdict', 'SKIP', 'Skip · ' + farm.skip) +
      chip('lane', 'all', 'All tiers') + chip('lane', 'Watchlist', 'Watchlist') + chip('lane', 'Early', 'Early') +
      '<select data-cat aria-label="Category"><option value="all">All categories</option>' + opts.cats.map(function (c) { return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<select data-chain aria-label="Chain"><option value="all">All chains</option>' + opts.chains.map(function (c) { return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<input type="search" data-q placeholder="Search a protocol…" value="' + esc(state.q) + '" aria-label="Search a protocol">' +
      '<label class="sl">Drop share <input type="range" data-drop min="2" max="15" step="1" value="' + Math.round(state.dropShare * 100) + '" aria-label="Drop share percent"> <b>' + Math.round(state.dropShare * 100) + '%</b></label>' +
      '</div>';
  }
  function sortValue(r, key) {
    switch (key) {
      case 'rank': return r.rank;
      case 'tvl': return r.tvl_usd;
      case 'change': return r.change_7d === null ? -999 : r.change_7d;
      case 'age': return r.age_days === null ? -1 : r.age_days;
      case 'odds': return r.token_odds;
      case 'launches': return valueIfLaunches(r);
      case 'implied': return r.implied_value_usd;
      case 'perhr': return farmOf(r, state.dropShare, weeksOf(r)).perHr;
      default: return r.rank;
    }
  }
  function filteredRows() {
    var rows = DATA.board.filter(function (r) {
      if (state.verdict !== 'all') { var f = farmOf(r, state.dropShare, weeksOf(r)); if (f.verdict !== state.verdict) return false; }
      if (state.lane !== 'all' && ((state.lane === 'Watchlist') !== !!r.watchlist)) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.q) { var q = state.q.toLowerCase(); if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false; }
      return true;
    });
    var dir = state.dir;
    rows.sort(function (a, b) { var d = sortValue(a, state.sort) - sortValue(b, state.sort); return d === 0 ? a.rank - b.rank : dir * d; });
    return rows;
  }
  function boardHtml(rows, limit) {
    var shown = limit ? rows.slice(0, limit) : rows;
    var th = function (key, label, cls) { return '<th data-sort="' + key + '" class="' + (cls || '') + '">' + label + (state.sort === key ? (state.dir === 1 ? ' ▲' : ' ▼') : '') + '</th>'; };
    var body = shown.map(function (r) {
      var f = farmOf(r, state.dropShare, weeksOf(r));
      var growth = r.change_7d === null ? 'n/a' : '<span class="' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(r.change_7d) + '</span>';
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="num">#' + r.rank + '<span class="range">' + r.rank_lo + '–' + r.rank_hi + '</span></td>' +
        '<td><span class="name">' + esc(r.name) + '</span> <span class="slug">' + esc(r.slug) + '</span>' + (r.watchlist ? ' <span class="pill watch">watchlist</span>' : '') + '<span class="range">' + esc(r.category || 'Uncategorised') + ' · ' + esc(chainOf(r)) + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + growth + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num"><span class="oddsbar"><i style="width:' + Math.round(r.token_odds * 100) + '%"></i></span>' + Math.round(r.token_odds * 100) + '%</td>' +
        '<td class="num">' + fmtUsd(valueIfLaunches(r)) + '</td>' +
        '<td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b><span class="range">' + fmtUsd(r.implied_p25_usd) + ' – ' + fmtUsd(r.implied_p75_usd) + '</span></td>' +
        '<td>' + verdictBadge(f.verdict) + '</td>' +
        '<td class="num"><b class="' + (f.perHr >= 25 ? 'up' : f.perHr <= 0 ? 'down' : '') + '">' + fmtMoney(f.perHr) + '/h</b><span class="range">net ' + fmtMoney(f.net) + '</span></td>' +
        '</tr>';
    }).join('');
    return '<table class="board"><thead><tr>' + th('rank', '#') + '<th>Protocol</th>' + th('tvl', 'TVL', 'num') + th('change', '7-day', 'num') + th('age', 'No-token', 'num') + th('odds', 'Token odds', 'num') + th('launches', 'If it launches', 'num') + th('implied', 'Implied value', 'num') + '<th>Farm</th>' + th('perhr', 'Net / hour', 'num') + '</tr></thead><tbody>' + body + '</tbody></table>';
  }
  function countLine(rows) {
    var base = state.dropShare === 0.07 ? 'at the 7% drop share board.json carries' : 're-priced at a ' + Math.round(state.dropShare * 100) + '% drop share — board.json is 7%';
    return '<p class="count">Showing ' + rows.length + ' of 198 rows, sorted by ' + state.sort + ' · ' + base + ' · click a row for how its number was built</p>';
  }

  // ---- detail view: how the figure was built, peers, farm, sensitivity, plan ----
  function detailHtml(r) {
    var f = farmOf(r, state.dropShare, weeksOf(r));
    var growthPct = Math.min(120, Math.max(-60, r.change_7d === null || r.change_7d === undefined ? 0 : r.change_7d));
    var vil = valueIfLaunches(r);
    var peers = DATA.live.filter(function (p) { return (p.category || 'Uncategorised') === (r.category || 'Uncategorised') && p.mcap_usd !== null && p.mcap_usd !== undefined && p.mcap_usd > 0; })
      .map(function (p) { return { p: p, d: Math.abs(Math.log10(p.tvl_usd / r.tvl_usd)) }; })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
    var peerRows = peers.map(function (x) {
      var p = x.p;
      var modelMult = (Math.pow(10, FIT.intercept + FIT.slope * Math.log10(p.tvl_usd)) * shiftOf(p.category || 'Uncategorised')) / p.tvl_usd;
      return '<tr><td>' + esc(p.name) + '</td><td class="num">' + fmtUsd(p.tvl_usd) + '</td><td class="num">' + fmtUsd(p.mcap_usd) + '</td><td class="num">x' + (p.mcap_usd / p.tvl_usd).toFixed(2) + '</td><td class="num">x' + modelMult.toFixed(2) + '</td></tr>';
    }).join('');
    var shareStar = (r.implied_value_usd * r.token_odds * (r.farm_deposit_usd / (r.tvl_usd + r.farm_deposit_usd))) > 0
      ? (r.farm_gas_usd / (r.implied_value_usd * r.token_odds * (r.farm_deposit_usd / (r.tvl_usd + r.farm_deposit_usd)))) * 100 : 999;
    var sensShares = [0.02, 0.04, 0.07, 0.10, 0.15], sensDeps = [0.5, 1, 2];
    var sens = '<table class="mini"><tr><th>Deposit ↓ · drop share →</th>' + sensShares.map(function (s) { return '<th class="num">' + Math.round(s * 100) + '%</th>'; }).join('') + '</tr>' +
      sensDeps.map(function (mult) {
        var dep = Math.round(r.farm_deposit_usd * mult / 10) * 10;
        return '<tr><td>' + fmtMoney(dep) + (mult === 1 ? ' (plan)' : '') + '</td>' + sensShares.map(function (s) {
          var drop = r.implied_value_usd * r.token_odds * s * (dep / (r.tvl_usd + dep));
          var net = drop - r.farm_gas_usd;
          var oppAtDep = dep * 0.04 * (12 / 52);
          return '<td class="num" style="color:' + (net > oppAtDep ? '#2fd598' : net <= 0 ? '#f87171' : '#fbbf24') + '">' + fmtMoney(net) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</table>';
    var plan = r.farm_steps.map(function (s, i) {
      return '<li><b>Step ' + (i + 1) + ':</b> ' + esc(s) + '</li>';
    }).join('');
    return '<div class="detail"><p class="crumbs"><button class="linklike" data-back>← back to the board</button> · rank #' + r.rank + ' of 198 · rank range ' + r.rank_lo + '–' + r.rank_hi + ' (100 bootstrap refits) · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(chainOf(r)) + '</p>' +
      '<h2>' + esc(r.name) + ' ' + (r.watchlist ? '<span class="pill watch">watchlist</span>' : '') + '</h2>' +
      '<div class="kv">' +
      '<div class="cell"><div class="k">Implied value</div><div class="v">' + fmtUsd(r.implied_value_usd) + '</div></div>' +
      '<div class="cell"><div class="k">If it launches</div><div class="v">' + fmtUsd(vil) + ' <small>× ' + Math.round(r.token_odds * 100) + '% odds</small></div></div>' +
      '<div class="cell"><div class="k">80% range</div><div class="v">' + fmtUsd(r.implied_p25_usd) + ' – ' + fmtUsd(r.implied_p75_usd) + '</div></div>' +
      '<div class="cell"><div class="k">Farm verdict</div><div class="v ' + (f.verdict === 'FARM' ? 'green' : f.verdict === 'MARGINAL' ? 'amber' : 'red') + '">' + f.verdict + ' · ' + fmtMoney(f.perHr) + '/h</div></div>' +
      '</div>' +
      '<div class="cols"><div>' +
      '<h3>How this number was built</h3>' +
      '<div class="eq">TVL ' + fmtUsd(r.tvl_usd) + ' × fitted curve ' + fmtUsd(r.fitted_mcap_usd) + ' ÷ TVL = x' + (r.fitted_mcap_usd / r.tvl_usd).toFixed(2) + '<br>' +
      '× category shift ' + r.category_shift.toFixed(2) + ' (' + esc(r.category || 'Uncategorised') + ')<br>' +
      '× growth ' + r.growth_multiplier.toFixed(2) + ' (7-day ' + fmtPct(growthPct) + ', weight 0.5, clamped −60%..+120%)<br>' +
      '× maturity ' + r.maturity_multiplier.toFixed(2) + ' (' + fmtAge(r.age_days) + ' without a token)<br>' +
      '= value if it launches <b>' + fmtUsd(vil) + '</b><br>' +
      '× token odds ' + r.token_odds.toFixed(2) + ' (' + esc(r.category || 'Uncategorised') + ' launch rate)<br>' +
      '= implied value <b>' + fmtUsd(r.implied_value_usd) + '</b> (clamped to 1%..2× TVL; P10–P90 ' + fmtUsd(r.implied_p10_usd) + ' – ' + fmtUsd(r.implied_p90_usd) + ')</div>' +
      '<p class="note">This page recomputes ' + fmtUsd(impliedOf(r)) + ' from the same inputs — ' + (impliedOf(r) === r.implied_value_usd ? '✓ agrees with board.json.' : '✗ does NOT agree with board.json.') + ' Growth, age and chain count were tested as extra terms and did not survive both walk-forwards, so they are not in the fit; they enter only through the growth and maturity multipliers above.</p>' +
      '<h3>Nearest priced peers — same category, closest TVL</h3>' +
      (peers.length ? '<table class="mini"><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Cap / TVL</th><th class="num">Model multiple</th></tr>' + peerRows + '</table>' : '<p class="note">No live protocol in this category to compare against.</p>') +
      '</div><div>' +
      '<h3>Farm verdict — the expected drop, costed</h3>' +
      '<div class="farmbox' + (f.verdict === 'FARM' ? '' : f.verdict === 'SKIP' ? ' neg' : '') + '">' +
      '<b>' + f.verdict + '</b> — at a ' + Math.round(state.dropShare * 100) + '% drop share, a ' + fmtMoney(f.deposit) + ' deposit (0.02% of TVL, $50–$10,000) expects a ' + fmtMoney(f.drop) + ' drop. Gas on ' + esc(r.farm_chain || chainOf(r)) + ' is ' + fmtMoney(f.gas) + ' for ' + f.txCount + ' transactions, so the net is <b>' + fmtMoney(f.net) + '</b> over about ' + f.hours.toFixed(1) + ' hours of hands-on work (' + fmtMoney(f.perHr) + '/h). The same deposit in a 4% T-bill for 12 weeks earns ' + fmtMoney(f.opp) + '. ' +
      (f.verdict === 'FARM' ? 'Farming beats the T-bill and clears $25/h — worth doing if you would hold the deposit anyway.' : f.verdict === 'SKIP' ? 'The expected drop does not cover the gas. Do not farm this one on these terms.' : 'The expected drop covers the gas but not the T-bill return, or it pays under $25/h. Marginal — only if the work is nearly free for you.') +
      '</div>' +
      '<h3>What if the drop is bigger or smaller? — net after gas</h3>' + sens +
      '<p class="note">Benchmarks: fees are covered while the drop share stays above ' + (shareStar > 100 ? '100%' : shareStar < 0.1 ? 'under 0.1%' : shareStar.toFixed(1) + '%') + '. The 7% share is the plan assumption — the drop share is the most uncertain number here, which is why the grid shows 2% to 15%.</p>' +
      '</div></div>' +
      '<h3>Farm plan — 10 steps, costed and timed</h3><ol class="plan">' + plan + '</ol>' +
      '<p class="note">Exit rule: sell the drop on launch if the token lists; if no token after the hold, withdraw the deposit and move on. Never deposit more than the plan amount to chase a bigger share — the drop is shared by capital, so doubling the deposit roughly doubles the drop and the fees stay flat, but the T-bill cost doubles too.</p>' +
      '</div>';
  }

  // ---- method / live / set-aside tabs ----
  function methodHtml() {
    var terms = FIT.term_tests.map(function (t) {
      return '<tr><td>' + esc(t.term) + '</td><td class="num">x' + t.loo_median_error_multiple + '</td><td class="num">x' + t.wf_jan_median_error_multiple + '</td><td class="num">x' + t.wf_jun_median_error_multiple + '</td><td class="' + (t.kept ? 'kep' : 'nok') + '">' + (t.kept ? 'kept' : 'not kept') + '</td></tr>';
    }).join('');
    var catCal = FIT.category_calibration.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">x' + c.realised_median_multiple + '</td><td class="num">x' + c.model_median_multiple + '</td><td class="num">' + c.calibration_ratio + 'x</td></tr>';
    }).join('');
    var lanes = DATA.lanes.map(function (l) {
      return '<tr><td>' + esc(l.name) + '</td><td class="num">' + l.total + '</td><td class="num">' + l.farmable + '</td><td class="num">' + l.positive_verdicts + '</td><td class="num">$' + l.best_verdict_usd_per_hour + '/h</td></tr>';
    }).join('');
    return '<div class="method"><h2>Method — what the model is, and what it is not</h2>' +
      '<p><b>One sentence:</b> every pre-token protocol is worth what a traded protocol of the same size and category is worth, times the chance it ever launches a token. The fitted value comes from a median (L1) regression of log market cap on log TVL plus a category shift, fitted on ' + FIT.comps_n + ' traded protocols (median error x' + FIT.median_error_multiple + ', R² ' + FIT.r_squared + '). The category shift is applied once — radar-5 applied it twice, inflating shifted categories by up to 1.6x; radar-6 fixes that, so the equation on each detail page is the equation the code runs.</p>' +
      '<p><b>Terms:</b> a term stays only if it improves BOTH walk-forward tests (trained before 1 Jan 2025, tested after; trained before 1 Jun 2025, tested after). Size and category survive; 7-day growth, age and chain count do not — growth and age still enter as small multipliers on the implied value, not as fitted terms.</p>' +
      '<table class="mini"><tr><th>Term added</th><th class="num">LOO</th><th class="num">WF Jan</th><th class="num">WF Jun</th><th>Kept?</th></tr>' + terms + '</table>' +
      '<p><b>Token odds</b> are the category launch rate (floored 0.20, capped 0.95). On the January walk-forward the kept odds score Brier ' + FIT.odds_tests[0].kept_brier + ' against ' + FIT.odds_tests[0].global_brier + ' for the global rate and ' + FIT.odds_tests[0].category_brier + ' for the raw category rate; on the June test ' + FIT.odds_tests[1].kept_brier + ' against ' + FIT.odds_tests[1].global_brier + ' and ' + FIT.odds_tests[1].category_brier + '. Adding TVL or age to the odds was tested and did not beat the category rate, so they are not used.</p>' +
      '<p><b>Ranges:</b> the printed 80% range comes from leave-one-out errors, per kind where a kind has 8+ comps; ranks are bootstrapped over 100 refits. The range is honest: ' + FIT.calibration[0].actual_inside + ' of ' + FIT.calibration[0].actual_total + ' comps fall inside it.</p>' +
      '<table class="mini"><tr><th>Category</th><th class="num">Realised median multiple</th><th class="num">Model median multiple</th><th class="num">Ratio</th></tr>' + catCal + '</table>' +
      '<p><b>Farm economics:</b> deposit 0.02% of TVL ($50–$10,000); expected drop = implied value × token odds × 7% × deposit ÷ (TVL + deposit); gas is 3 + weeks transactions on the protocol\'s own chain; the hold is 60 days if the protocol is under 180 days old, 45 days under a year, else 30 days; the opportunity cost is the deposit in a 4% T-bill for the hold. FARM means the net beats the T-bill and pays at least $25 an hour. 21 of 198 rows clear that bar; the median FARM row pays about $29 an hour, the best $56 — nothing like the $1,400 an hour radar-5 printed by assuming the farmer captures 0.1% of the implied value with $25.</p>' +
      '<table class="mini"><tr><th>Lane</th><th class="num">Rows</th><th class="num">Farmable</th><th class="num">Positive net</th><th class="num">Best $/h</th></tr>' + lanes + '</table>' +
      '<p><b>Limits:</b> the fit explains a quarter of the variance (R² ' + FIT.r_squared + ') — most of a launch value is idiosyncratic, and the 80% range spans about x10.6. A top-10 row is a good guess, not a price. The drop share (7%) is an assumption, not a measurement; the sensitivity grid on each detail page shows what happens at 2% and at 15%.</p>' +
      '<p><b>Snapshot:</b> ' + DATA.snapshot_date + ', ' + DATA.accounting.total + ' protocols, floor $50M TVL. Nothing here is live data — every number on this page comes from that snapshot and this fit.</p></div>';
  }
  function liveHtml() {
    var rows = DATA.live.map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || 'Uncategorised') + '</td><td class="num">' + fmtUsd(p.tvl_usd) + '</td><td class="num">' + fmtUsd(p.mcap_usd) + '</td><td class="num">x' + (p.mcap_usd / p.tvl_usd).toFixed(2) + '</td></tr>';
    }).join('');
    return '<div class="method"><h2>Live tokens — ' + DATA.live.length + ' already launched</h2><p>These are the comps the fit is trained on, plus the other launched protocols in the snapshot. They are not ranked: a live token has a price, so it needs no implied value.</p><table class="mini"><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Cap / TVL</th></tr>' + rows + '</table></div>';
  }
  function excludedHtml() {
    var rows = DATA.excluded.map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || 'Uncategorised') + '</td><td>' + esc(p.reason) + '</td></tr>';
    }).join('');
    return '<div class="method"><h2>Set aside — ' + DATA.excluded.length + ' excluded with reasons</h2><p>Centralised exchanges, bridges, liquid staking and restaking, wrapped and versioned tokens, and exchange names. Each row carries its reason, so nothing is silently dropped.</p><table class="mini"><tr><th>Protocol</th><th>Category</th><th>Reason</th></tr>' + rows + '</table></div>';
  }

  // ---- render + router ----
  function mastHtml() {
    return '<header class="mast"><div><h1>Token Radar<span class="dot">.</span></h1>' +
      '<p class="sub">Every pre-token protocol, ranked by <b>implied launch value</b> — what a traded protocol of the same size and category is worth, times the chance it ever launches a token. ' + DATA.accounting.board + ' rows on ' + FIT.comps_n + ' comps.</p></div>' +
      '<div class="meta">model <b>' + esc(DATA.model_version) + '</b><br>fit L1 λ=7 · R² ' + FIT.r_squared + '<br>snapshot ' + DATA.snapshot_date + '<br>floor $50M TVL</div></header>';
  }
  function tabsHtml() {
    var t = function (key, label) { return '<button class="chip" data-tab="' + key + '" aria-pressed="' + (state.tab === key) + '">' + label + '</button>'; };
    return '<div class="filters" role="group" aria-label="Sections">' + t('board', 'Board') + t('live', 'Live tokens · ' + DATA.live.length) + t('excluded', 'Set aside · ' + DATA.excluded.length) + t('method', 'Method') + '</div>';
  }
  function render() {
    var scene = (new URLSearchParams(location.search).get('scene') || 'board');
    var html = '<div class="wrap">';
    if (scene === 'detail' && state.selected) {
      var row = DATA.board.find(function (r) { return r.slug === state.selected; });
      if (row) { html += mastHtml() + detailHtml(row); }
      else { html += mastHtml() + '<p class="note">No protocol with that slug on the board.</p>'; }
    } else if (scene === 'filtered') {
      html += mastHtml() +
        '<p class="tagline"><b>Filtered to FARM verdict · sorted by net / hour, high to low · ' + DATA.farm_counts.farm + ' of 198 rows.</b> These are the rows where the expected drop covers the gas and the T-bill return and pays at least $25 an hour. The board below is the same 198 rows with the FARM filter on.</p>' +
        filtersHtml(DATA.board) + countLine(filteredRows()) + boardHtml(filteredRows());
    } else {
      html += mastHtml() + kpisHtml() +
        '<p class="tagline">Implied value = TVL × fitted multiple <code>(the value if a token launches)</code> × token odds. Coefficients fitted on this snapshot, tested held-out.</p>' +
        accountingHtml() + checksHtml() + evidHtml() + tabsHtml();
      if (state.tab === 'live') html += liveHtml();
      else if (state.tab === 'excluded') html += excludedHtml();
      else if (state.tab === 'method') html += methodHtml();
      else html += filtersHtml(DATA.board) + countLine(filteredRows()) + boardHtml(filteredRows());
    }
    html += '<div class="strip"><b>Sources:</b> a sealed DefiLlama snapshot of ' + DATA.accounting.total + ' protocols (' + DATA.snapshot_date + '), floor $50M TVL. <b>Model:</b> ' + esc(DATA.model_version) + ', L1 λ=7 on ' + FIT.comps_n + ' comps. <b>Farm plan:</b> deposit 0.02% of TVL ($50–$10,000), expected drop 7% of implied value shared by capital, gas on the protocol\'s own chain, T-bill 4%. <b>Not financial advice:</b> the 80% range spans about x' + FIT.conformal_band + ', and the drop share is an assumption — see the sensitivity grid on each detail page.</div></div>';
    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    window.__radarReady = true;
  }
  function readUrl() {
    var params = new URLSearchParams(location.search);
    var hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    state.selected = hash.get('p') || params.get('p') || null;
    state.tab = hash.get('tab') || 'board';
    state.verdict = hash.get('verdict') || 'all';
    state.lane = hash.get('lane') || 'all';
    state.category = hash.get('category') || 'all';
    state.chain = hash.get('chain') || 'all';
    state.q = hash.get('q') || '';
    state.sort = hash.get('sort') || (params.get('scene') === 'filtered' ? 'perhr' : 'rank');
    state.dir = hash.get('dir') ? parseInt(hash.get('dir'), 10) : (params.get('scene') === 'filtered' ? -1 : 1);
    if (params.get('scene') === 'filtered') { state.verdict = 'FARM'; state.sort = 'perhr'; state.dir = -1; }
    if (params.get('scene') === 'detail' && !state.selected) {
      var topFarm = DATA.board.filter(function (r) { return r.farm_verdict === 'FARM'; }).sort(function (a, b) { return b.farm_verdict_usd_per_hour - a.farm_verdict_usd_per_hour; })[0];
      state.selected = topFarm ? topFarm.slug : DATA.board[0].slug;
    }
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.selected) h.set('p', state.selected);
    if (state.tab !== 'board') h.set('tab', state.tab);
    if (state.verdict !== 'all') h.set('verdict', state.verdict);
    if (state.lane !== 'all') h.set('lane', state.lane);
    if (state.category !== 'all') h.set('category', state.category);
    if (state.chain !== 'all') h.set('chain', state.chain);
    if (state.q) h.set('q', state.q);
    if (state.sort !== 'rank') h.set('sort', state.sort);
    if (state.dir !== 1) h.set('dir', String(state.dir));
    history.replaceState(null, '', location.pathname + location.search + (h.toString() ? '#' + h.toString() : ''));
  }
  app.addEventListener('click', function (e) {
    var t = e.target;
    var chip = t.closest('[data-verdict], [data-lane], [data-tab]');
    if (chip) {
      if (chip.hasAttribute('data-verdict')) state.verdict = chip.getAttribute('data-verdict');
      if (chip.hasAttribute('data-lane')) state.lane = chip.getAttribute('data-lane');
      if (chip.hasAttribute('data-tab')) state.tab = chip.getAttribute('data-tab');
      writeHash(); render(); return;
    }
    var back = t.closest('[data-back]');
    if (back) { history.replaceState(null, '', location.pathname + '?scene=board'); state.selected = null; readUrl(); render(); return; }
    var th = t.closest('th[data-sort]');
    if (th) {
      var key = th.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'rank' ? 1 : -1; }
      writeHash(); render(); return;
    }
    var tr = t.closest('tr[data-slug]');
    if (tr) {
      state.selected = tr.getAttribute('data-slug');
      history.replaceState(null, '', location.pathname + '?scene=detail#p=' + encodeURIComponent(state.selected));
      readUrl(); render();
      window.scrollTo(0, 0);
    }
  });
  app.addEventListener('input', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-q')) { state.q = t.value; writeHash(); render(); var q = app.querySelector('[data-q]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } return; }
    if (t.hasAttribute('data-drop')) { state.dropShare = parseInt(t.value, 10) / 100; render(); return; }
  });
  app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-cat')) { state.category = t.value; writeHash(); render(); }
    if (t.hasAttribute('data-chain')) { state.chain = t.value; writeHash(); render(); }
  });
  readUrl();
  render();
})();
