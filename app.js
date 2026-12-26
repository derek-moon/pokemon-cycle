"use strict";
const SEG_ORDER = ["vintage", "ecard", "jp", "ex", "dp", "hgss", "xysm", "swsh", "sv", "mega", "sealed", "mtg"];
const SEG_SHORT = { vintage: "Vintage", ecard: "e-Card", ex: "EX era", dp: "DP / Platinum", hgss: "HGSS", xysm: "XY / Sun & Moon", swsh: "Sword & Shield", sv: "Scarlet & Violet", mega: "Mega", jp: "Japanese e-Card", sealed: "Sealed", mtg: "Magic" };
const TAGS = { mtg: "Magic comic cards", watch: "Crash buy list", prime: "Primes", rainbow: "Rainbow crystal", basket: "Check-in basket", mine: "My list" };
// cycle phases shaded on charts (PriceCharting history starts Dec 2020, near the last top)
const BANDS = [{ from: "2020-03", to: "2021-03", fill: "--bull", label: "COVID boom" },
               { from: "2021-03", to: "2024-03", fill: "--shade", label: "last bear market" },
               { from: "2024-03", to: null, fill: "--bull", label: "bull run" }];
const PEAK = "2026-10-26";  // the user's call on this cycle's top: the dotted vertical line marks it
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const segColor = (k) => css("--" + k);
const $ = (s) => document.querySelector(s);
// PriceCharting serves each image at 60, 240 and 1600 px; lists and grids use 240 (about 13 KB instead of 100 KB)
const thumb = (u) => (u || "").replace(/\/1600\.(jpg|png)$/, "/240.$1");
const usd = (v) => v == null ? "—" : "$" + (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2));
const pct = (v, d = 0) => v == null ? "—" : (v >= 0 ? "+" : "") + (v * 100).toFixed(d) + "%";
const cls = (v) => v == null ? "" : v >= 0 ? "up" : "down";
const mts = (m) => { const [y, mo] = m.split("-").map(Number); return Date.UTC(y, mo - 1, 15); };
const dts = (d) => Date.parse(d + "T12:00:00Z");
const monthsBetween = (a, b) => { const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number); return (y2 - y1) * 12 + m2 - m1; };
const fmtMonth = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const fmtDay = (d) => new Date(dts(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
                set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

let D, byId = {}, charts = {};
const state = { view: "cycle", hidden: new Set(store.get("hiddenSegs", [])), range: "all", log: false, unit: store.get("unit2", "usd"), proj: store.get("proj", true),
                salesSeg: "all", cardsSeg: "all", feedShown: 80, cardsShown: 80,
                };

// ---------- shared chart bits ----------
const bearBand = {
  id: "bands",
  beforeDatasetsDraw(chart) {
    const x = chart.scales.x, a = chart.chartArea; if (!x) return;
    const c = chart.ctx; c.save(); c.font = "11px -apple-system, sans-serif";
    for (const b of BANDS) {
      const x0 = Math.max(x.getPixelForValue(mts(b.from)), a.left);
      const x1 = Math.min(b.to ? x.getPixelForValue(mts(b.to)) : x.getPixelForValue(dts(D.today)), a.right);
      if (x1 <= x0) continue;
      c.fillStyle = css(b.fill); c.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
      if (x1 - x0 > 60) { c.fillStyle = css("--muted"); c.fillText(b.label, x0 + 4, a.top + 12); }
    }
    const t = x.getPixelForValue(dts(PEAK));
    if (t > a.left && t < a.right) { c.strokeStyle = css("--muted"); c.setLineDash([2, 3]); c.beginPath(); c.moveTo(t, a.top); c.lineTo(t, a.bottom); c.stroke();
      c.fillStyle = css("--muted"); c.fillText("peak", t + 3, a.bottom - 4); }
    c.restore();
  },
};
function baseOptions({ log = false, money = false, min } = {}) {
  const grid = css("--line"), ink = css("--muted");
  return {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "nearest", intersect: false },
    plugins: { legend: { display: false }, tooltip: { callbacks: {
      title: (it) => it.length ? (it[0].raw.d ? fmtDay(it[0].raw.d) : fmtMonth(it[0].parsed.x)) : "",
      label: (it) => `${it.dataset.label}: ${money ? usd(it.parsed.y) : it.parsed.y.toFixed(2) + "×"}${it.raw.flag ? " (flagged)" : ""}`,
      filter: (it) => !(it.dataset.proj && it.dataIndex === 0),
    } } },
    scales: {
      x: { type: "linear", min, grid: { color: grid }, ticks: { color: ink, maxTicksLimit: 6, callback: (v) => fmtMonth(v) } },
      y: { type: "linear", grid: { color: grid },
           ticks: { color: ink, maxTicksLimit: 6, callback: (v) => money ? usd(v) : (+v).toFixed(v < 1 ? 2 : 1) + "×" } },
    },
  };
}
function draw(key, canvas, config) {
  charts[key]?.destroy();
  charts[key] = new Chart(canvas, config);
}

// ---------- short term: daily Google searches and daily sales, last 2 weeks to 3 months ----------
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
function renderShort(segs) {
  const days = state.shortDays ?? 0, seg = state.shortSeg ||= "all";
  $("#short-segs").innerHTML = ["all", ...segs].filter((k) => D.daily?.[k]).map((k) =>
    `<button data-k="${k}" class="${k === seg ? "on" : ""}">${k === "all" ? "All PSA 10s" : SEG_SHORT[k]}</button>`).join("");
  $("#short-segs").querySelectorAll("button").forEach((b) => b.onclick = () => { state.shortSeg = b.dataset.k; renderShort(segs); });
  // sales: PriceCharting copies eBay sales within a day or two, so the newest days are short; leave them out until they fill in
  let rows = D.daily?.[seg] || [];
  const typical = (rows.slice(-30, -3).map((r) => r[1]).sort((a, b) => a - b)[13]) || 0;
  while (rows.length && rows.length > 1 && rows[rows.length - 1][1] < typical * 0.5) rows = rows.slice(0, -1);
  const roll = rows.map((r, i) => {
    const w = rows.slice(Math.max(0, i - 6), i + 1).filter((x) => x[2] != null);
    const n = w.reduce((s, x) => s + x[1], 0);
    return n ? w.reduce((s, x) => s + x[2] * x[1], 0) / n : null;
  });
  const g = (D.trends_daily || []).filter((r) => !r[2]);  // drop today's partial value
  const gRoll = g.map((r, i) => avg(g.slice(Math.max(0, i - 6), i + 1).map((x) => x[1])));
  const wk = (a, f) => [avg(a.slice(-30).map(f)), avg(a.slice(-60, -30).map(f))];  // last 30 days vs the 30 before
  const [g1, g0] = wk(g, (r) => r[1]);
  const pRoll = (i) => { const w = rows.slice(Math.max(0, rows.length - i - 30), rows.length - i).filter((x) => x[2] != null); const n = w.reduce((s, x) => s + x[1], 0); return n ? w.reduce((s, x) => s + x[2] * x[1], 0) / n : null; };
  const p1 = pRoll(0), p0 = pRoll(30);
  const tile = (label, v, sub) => `<div><small>${label}</small><b class="${cls(v)}">${pct(v, 1)}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  $("#short-stats").innerHTML = tile("Google searches, 30d vs 30 before", g1 && g0 ? g1 / g0 - 1 : null) +
    tile("Sale prices, last 30d", p1, p0 != null ? `30 before ${pct(p0, 1)}` : "");
  const end = Math.max(dts(g.length ? g[g.length - 1][0] : D.today), rows.length ? dts(rows[rows.length - 1][0]) : 0);
  const min = days ? end - days * 864e5 : dts("2026-08-01");
  const dayAxis = (o) => { o.scales.x.min = min; o.scales.x.max = end; o.scales.x.ticks.callback = (v) => fmtDay(isoDay(v));
    o.scales.x.ticks.stepSize = Math.ceil((end - min) / 864e5 / 5) * 864e5; o.scales.x.ticks.maxRotation = 0; return o; };
  const go = dayAxis(baseOptions()); go.scales.y.ticks.callback = (v) => v; go.plugins.tooltip.callbacks.label = (it) => `${it.dataset.label}: ${Math.round(it.parsed.y)}`;
  const inWin = (d) => dts(d) >= min - 864e5;
  draw("gday", $("#chart-gday"), { type: "line", options: go, data: { datasets: [
    { label: "7-day avg", data: g.map((r, i) => ({ x: dts(r[0]), y: gRoll[i], d: r[0] })).filter((p) => inWin(p.d)), borderColor: css("--accent"), borderWidth: 2.6, pointRadius: 0, tension: 0.3 },
    { label: "searches", data: g.map((r) => ({ x: dts(r[0]), y: r[1], d: r[0] })).filter((p) => inWin(p.d)), borderColor: css("--muted"), borderWidth: 1, pointRadius: days && days <= 30 ? 2 : 0, tension: 0.2 }] } });
  const so = dayAxis(baseOptions());
  so.scales.y.ticks.callback = (v) => pct(v); so.scales.y.grid = { color: (c) => c.tick.value === 0 ? css("--muted") : css("--line") };
  so.plugins.tooltip.callbacks.label = (it) => `prices ${pct(it.parsed.y, 1)} vs previous sales`;
  const col = segColor(seg === "all" ? "accent" : seg);
  draw("sday", $("#chart-sday"), { data: { datasets: [
    { type: "line", label: "prices", data: rows.map((r, i) => ({ x: dts(r[0]), y: roll[i], d: r[0] })).filter((p) => inWin(p.d) && p.y != null), borderColor: col, borderWidth: 2.6, pointRadius: 0, tension: 0.3, order: 1 } ] }, options: so });
}

// ---------- sales volume: PSA 10 sales per week, same cards every week ----------
function renderVolume() {
  const V = D.volume;
  if (!V) return;
  const segs = ["all", ...SEG_ORDER.filter((k) => V.series[k] && V.series[k].cards >= 30)];
  const seg = segs.includes(state.volSeg) ? state.volSeg : (state.volSeg = "all");
  $("#vol-segs").innerHTML = segs.map((k) => `<button data-k="${k}" class="${k === seg ? "on" : ""}">${k === "all" ? "All PSA 10s" : SEG_SHORT[k]}</button>`).join("");
  $("#vol-segs").querySelectorAll("button").forEach((b) => b.onclick = () => { state.volSeg = b.dataset.k; renderVolume(); });
  const s = V.series[seg], c = s.counts, full = c.slice(0, -1), part = c[c.length - 1], pace = Math.round(part / V.days_in_last * 7);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const last4 = sum(full.slice(-4)), prev4 = sum(full.slice(-8, -4)), peak = Math.max(...full), peakAt = V.weeks[full.indexOf(peak)];
  const tile = (label, v, sub) => `<div><small>${label}</small><b class="${cls(v)}">${pct(v)}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  $("#vol-stats").innerHTML = tile("Last 4 weeks vs 4 before", prev4 ? last4 / prev4 - 1 : null, `${last4} vs ${prev4} sales`) +
    tile("Last full week vs peak week", peak ? full[full.length - 1] / peak - 1 : null, `${full[full.length - 1]} vs ${peak} (wk of ${fmtDay(peakAt)})`);
  $("#vol-hint").textContent = `${s.cards} cards`;
  $("#vol-note").textContent = `PSA 10 sales per week (eBay, via PriceCharting), counting only the ${s.cards} cards with full sale history back to ${fmtDay(V.weeks[0])}, so every week compares the same cards. Faded bar = this week so far (${V.days_in_last} of 7 days; pace ≈ ${pace}). Newest days fill in over a day or two.`;
  const col = segColor(seg === "all" ? "accent" : seg);
  const o = baseOptions(); o.scales.x = { type: "category", grid: { display: false }, ticks: { color: css("--muted"), maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { return fmtDay(V.weeks[v]); } } };
  o.scales.y.ticks.callback = (v) => v; o.scales.y.beginAtZero = true;
  o.plugins.tooltip.callbacks = { title: (it) => "week of " + fmtDay(V.weeks[it[0].dataIndex]), label: (it) => `${it.parsed.y} sales` + (it.dataIndex === c.length - 1 ? ` so far (pace ${pace})` : "") };
  draw("vol", $("#chart-vol"), { type: "bar", data: { labels: V.weeks, datasets: [{ label: "sales", data: c,
    backgroundColor: c.map((_, i) => i === c.length - 1 ? col + "55" : col), borderRadius: 3 }] }, options: o });
}

// ---------- sale prices vs each card's own summer price (100 = Jun-Aug 2026) ----------
function renderVsBase() {
  const V = D.vs_base;
  if (!V) return;
  const segs = ["all", ...SEG_ORDER.filter((k) => V.series[k] && V.series[k].cards >= 15)];
  const seg = segs.includes(state.vbSeg) ? state.vbSeg : (state.vbSeg = "all");
  $("#vb-segs").innerHTML = segs.map((k) => `<button data-k="${k}" class="${k === seg ? "on" : ""}">${k === "all" ? "All PSA 10s" : SEG_SHORT[k]}</button>`).join("");
  $("#vb-segs").querySelectorAll("button").forEach((b) => b.onclick = () => { state.vbSeg = b.dataset.k; renderVsBase(); });
  const s = V.series[seg], vals = s.values;
  const pts = vals.map((v, i) => v == null ? null : i).filter((i) => i != null);
  const nowI = pts[pts.length - 1], now = vals[nowI];
  const peak = Math.max(...vals.filter((v) => v != null)), peakI = vals.indexOf(peak);
  const tile = (label, v, sub) => `<div><small>${label}</small><b class="${cls(v)}">${pct(v)}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  $("#vb-stats").innerHTML = tile("Now vs summer", now / 100 - 1, `wk of ${fmtDay(V.weeks[nowI])}`) +
    tile("Now vs peak", now / peak - 1, `peak ${pct(peak / 100 - 1)} wk of ${fmtDay(V.weeks[peakI])}`);
  $("#vb-hint").textContent = `${s.cards} cards`;
  $("#vb-note").textContent = `Each PSA 10 sale divided by that card's own median sale in Jun–Aug 2026, weekly median (100 = summer price). Doesn't reset after a drop, so it shows how much of the run is left. Cards with 2+ summer sales; newest week is partial.`;
  const col = segColor(seg === "all" ? "accent" : seg), ink = css("--muted"), grid = css("--line");
  draw("vb", $("#chart-vb"), { type: "line", data: { labels: V.weeks, datasets: [
    { label: "vs summer", data: vals, borderColor: col, backgroundColor: col + "22", fill: true, borderWidth: 2.4, pointRadius: 2, tension: 0.3, spanGaps: true },
    { label: "summer", data: V.weeks.map(() => 100), borderColor: ink, borderDash: [4, 4], borderWidth: 1, pointRadius: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => "week of " + fmtDay(V.weeks[it[0].dataIndex]),
        label: (it) => it.datasetIndex ? "" : `${Math.round(it.parsed.y)} (${pct(it.parsed.y / 100 - 1)} vs summer) · ${s.n[it.dataIndex]} sales` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: (v) => fmtDay(V.weeks[v]) } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, callback: (v) => v } } } } });
}

// ---------- cycle view ----------
function normalized(seg) {
  const s = D.segments[seg];
  // "x 2021 peak" (or x launch), or dollars: the index scaled so today = the median card's price now
  const base = state.unit === "usd" && s.median_now ? s.cycle.now / s.median_now : (s.cycle.peak || (s.guide[0] && s.guide[0][1]) || 1);
  const conv = ([m, v]) => ({ x: mts(m), y: v / base });
  return { base, pts: s.guide.map(conv), proj: (s.projection?.path || []).map(conv) };
}
function renderCycle() {
  const segs = SEG_ORDER.filter((k) => D.segments[k] && D.segments[k].guide?.length && k !== "sealed");  // a new segment with no price history yet (dp) waits  // PSA 10s only; sealed has its own tab
  // verdict
  const lines = segs.filter((k) => D.segments[k].cycle.peak).map((k) => {
    const c = D.segments[k].cycle; return { k, x: c.now / c.peak, fromAth: c.now / c.ath - 1, s: D.segments[k] };
  });
  const recent = segs.map((k) => D.segments[k].chg30).filter((v) => v != null);
  const med = recent.length ? recent.sort((a, b) => a - b)[Math.floor(recent.length / 2)] : null;
  const mood = med == null ? "Not enough sales" : med > 0.08 ? "🔥 Running hot" : med > 0.02 ? "📈 Rising" : med > -0.02 ? "➖ Flat" : med > -0.08 ? "📉 Cooling" : "🧊 Falling";
  $("#verdict").innerHTML = `<div class="hint">Right now (real PSA 10 sales, last 30 days vs the 60 before)</div>
    <div class="big">${mood} <span class="${cls(med)}">${pct(med, 1)}</span></div>
    <p>${lines.map((l) => `${SEG_SHORT[l.k]} is <b>${l.x.toFixed(1)}×</b> its 2021 peak${l.fromAth < -0.02 ? `, <span class="down">${pct(l.fromAth)}</span> from its high` : ", at its high"}`).join(" · ")}.</p>`;
  // segment tiles
  $("#seg-grid").innerHTML = segs.map((k) => {
    const s = D.segments[k], c = s.cycle;
    const big = c.peak ? (c.now / c.peak).toFixed(2) + "×" : pct(c.chg12m);
    return `<div class="seg" style="--c:${segColor(k)}" data-seg="${k}">
      <div class="name">${SEG_SHORT[k]}</div>
      <div class="val">${big}</div>
      <div class="row"><span>${c.peak ? "vs 2021 peak" : "past 12 mo"}</span><span>${s.cards} cards</span></div>
      <div class="row"><span>30d sales</span><span class="${cls(s.chg30)}">${pct(s.chg30, 1)}</span></div>
      <div class="row"><span>3 mo guide</span><span class="${cls(c.chg3m)}">${pct(c.chg3m)}</span></div>
      <div class="row"><span>from high</span><span>${c.now / c.ath > 0.98 ? "at high" : pct(c.now / c.ath - 1) + " · " + monthsBetween(c.ath_month, c.now_month) + " mo"}</span></div>
    </div>`;
  }).join("");
  document.querySelectorAll(".seg").forEach((el) => el.onclick = () => { state.salesSeg = el.dataset.seg; go("sales"); });
  // movers
  const mv = D.cards.filter((c) => c.chg30 != null && c.n30 >= 3).sort((a, b) => b.chg30 - a.chg30);
  const li = (c) => `<li data-id="${esc(c.id)}"><img loading="lazy" src="${esc(thumb(c.img))}" alt="">
    <div><div class="t">${esc(c.name)}</div><div class="s">${esc(c.set)} · ${c.n30} sales</div></div>
    <div class="p"><b>${usd(c.now)}</b><small class="${cls(c.chg30)}">${pct(c.chg30)}</small></div></li>`;
  $("#movers-up").innerHTML = mv.slice(0, 6).map(li).join("") || `<li class="empty">Not enough sales.</li>`;
  $("#movers-down").innerHTML = mv.slice(-6).reverse().map(li).join("");
  document.querySelectorAll(".movers li[data-id]").forEach((el) => el.onclick = () => openCard(el.dataset.id));
  // legend
  $("#legend-cycle").innerHTML = segs.map((k) => `<button style="--c:${segColor(k)}" data-seg="${k}" class="${state.hidden.has(k) ? "off" : ""}"><i></i>${SEG_SHORT[k]}${D.segments[k].cycle.peak ? "" : " ¹"}</button>`).join("");
  document.querySelectorAll("#legend-cycle button").forEach((b) => b.onclick = () => {
    const k = b.dataset.seg; state.hidden.has(k) ? state.hidden.delete(k) : state.hidden.add(k);
    store.set("hiddenSegs", [...state.hidden]); renderCycle();
  });
  const last = Math.max(...segs.flatMap((k) => D.segments[k].guide.map(([m]) => mts(m))));
  const min = state.range === "all" ? undefined : last - state.range * 30.4 * 864e5;
  const shown = segs.filter((k) => !state.hidden.has(k));
  const ds = shown.flatMap((k) => {
    const n = normalized(k);
    return [{ label: SEG_SHORT[k], data: n.pts, borderColor: segColor(k), backgroundColor: segColor(k), borderWidth: 2.2, pointRadius: 0, tension: 0.25 },
            ...(state.proj && n.proj.length ? [{ label: SEG_SHORT[k] + " (projected)", proj: 1, data: n.proj, borderColor: segColor(k), backgroundColor: segColor(k),
              borderWidth: 2, borderDash: [5, 4], pointRadius: 0, tension: 0.3 }] : [])];
  });
  const opt = baseOptions({ log: state.log, min, money: state.unit === "usd" });
  opt.scales.y.title = { display: true, text: state.unit === "usd" ? "typical PSA 10 in the era (median card)" : "× 2021 peak  (¹ × launch)", color: css("--muted"), font: { size: 11 } };
  draw("cycle", $("#chart-cycle"), { type: "line", data: { datasets: ds }, options: opt, plugins: [bearBand] });
  renderShort(segs);
  renderVolume();
  renderVsBase();
  // long view (Google Trends back to 2016)
  if (D.trends?.length) {
    const to = baseOptions({ min: mts(D.trends[0][0]) }); to.scales.y.ticks.callback = (v) => v; to.plugins.tooltip.callbacks.label = (it) => `searches: ${it.parsed.y}`;
    draw("trends", $("#chart-trends"), { type: "line", data: { datasets: [{ label: "Searches", data: D.trends.map(([m, v]) => ({ x: mts(m), y: v })),
      borderColor: css("--accent"), backgroundColor: css("--accent"), borderWidth: 2, pointRadius: 0, tension: 0.25 }] }, options: to, plugins: [bearBand] });
  }
  // real sales index
  const sds = segs.filter((k) => !state.hidden.has(k) && D.segments[k].sales.length > 1).map((k) => {
    const s = D.segments[k].sales; const b = s[0][1];
    return { label: SEG_SHORT[k], data: s.map(([m, v]) => ({ x: mts(m), y: v / b })), borderColor: segColor(k), backgroundColor: segColor(k), borderWidth: 2, pointRadius: 2, tension: 0.2 };
  });
  const so = baseOptions({ log: state.log }); so.scales.y.title = { display: true, text: "× first month", color: css("--muted"), font: { size: 11 } };
  draw("sales", $("#chart-sales"), { type: "line", data: { datasets: sds }, options: so });
  // table
  // last cycle (2021 peak -> low -> drop), then this cycle's peak (assumed in, per the user) and how far below it each era is now
  $("#cycle-table").innerHTML = `<tr><th>Segment</th><th>2021 peak</th><th>Low</th><th>Drop</th><th>Recent peak</th><th>From peak</th></tr>` +
    segs.map((k) => { const c = D.segments[k].cycle, off = c.ath ? c.now / c.ath - 1 : null; return `<tr><td>${SEG_SHORT[k]}</td>
      <td>${c.peak_month ? fmtMonth(mts(c.peak_month)) : "—"}</td><td>${c.low_month ? fmtMonth(mts(c.low_month)) : "—"}</td>
      <td class="down">${pct(c.drawdown)}</td><td>${c.ath_month ? fmtMonth(mts(c.ath_month)) : "—"}</td>
      <td class="${off != null && off < -0.005 ? "down" : ""}">${off == null ? "—" : off > -0.005 ? "at peak" : pct(off)}</td></tr>`; }).join("");
}

// ---------- sales feed ----------
function chips(el, current, onPick, withTags = true) {
  const present = new Set(D.cards.flatMap((c) => c.tags));
  const opts = [["all", "All"], ...SEG_ORDER.filter((k) => D.segments[k]).map((k) => [k, SEG_SHORT[k]]),
                ...(withTags ? Object.entries(TAGS).filter(([k]) => present.has(k)) : [])];
  el.innerHTML = opts.map(([k, n]) => `<button data-k="${k}" class="${k === current ? "on" : ""}">${n}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.onclick = () => onPick(b.dataset.k));
}
// a sale's own eBay listing (eBay keeps sold listings up about 90 days); linked from the card's details page
const saleUrl = (sid) => sid ? "https://www.ebay.com/itm/" + sid : "";
const matches = (c, k) => k === "all" || c.segment === k || c.tags.includes(k);
function renderSales() {
  chips($("#chips-sales"), state.salesSeg, (k) => { state.salesSeg = k; state.feedShown = 80; renderSales(); });
  const q = $("#q-sales").value.trim().toLowerCase();
  const rows = D.feed.filter(([d, id]) => { const c = byId[id]; return c && matches(c, state.salesSeg) && (!q || (c.name + " " + c.set).toLowerCase().includes(q)); });
  let html = "", day = "";
  for (const [d, id, price, vs, src, title, flag, sid] of rows.slice(0, state.feedShown)) {
    const c = byId[id];
    if (d !== day) { day = d; html += `<li class="day">${fmtDay(d)}${d === D.today ? " · today" : ""}</li>`; }
    html += `<li class="${flag ? "flag" : ""}" data-id="${esc(id)}" title="${esc(title)}">
      <img loading="lazy" src="${esc(thumb(c.img))}" alt="">
      <div><div class="t">${esc(c.name)}</div><div class="s">${esc(c.set)} · ${src === "t" ? "TCGplayer" : "eBay"}${flag ? " · flagged" : ""}</div></div>
      <div class="p"><b>${usd(price)}</b><small class="${cls(vs)}">${vs == null ? "" : pct(vs) + " vs usual"}</small></div></li>`;
  }
  $("#feed").innerHTML = html || `<li class="empty">No sales match.</li>`;
  if (rows.length > state.feedShown) $("#feed").insertAdjacentHTML("beforeend", `<li style="display:block;border:0"><button class="more" id="more-feed">Show more (${rows.length - state.feedShown})</button></li>`);
  $("#more-feed")?.addEventListener("click", (e) => { e.stopPropagation(); state.feedShown += 120; renderSales(); });
  $("#feed").querySelectorAll("li[data-id]").forEach((li) => li.onclick = () => openCard(li.dataset.id));
}

// ---------- cards list ----------
function vsPeak(c) { return c.cycle && c.cycle.peak ? c.now / c.cycle.peak : null; }
function renderCards() {
  chips($("#chips-cards"), state.cardsSeg, (k) => { state.cardsSeg = k; state.cardsShown = 80; renderCards(); });
  const q = $("#q-cards").value.trim().toLowerCase(), sort = $("#sort-cards").value;
  const key = { last: (c) => c.last_sale || "", chg30: (c) => c.chg30 ?? -9, now: (c) => c.now ?? 0, vspeak: (c) => vsPeak(c) ?? -9,
                drawdown: (c) => -(c.cycle?.drawdown ?? 9), n30: (c) => c.n30,
                deal: (c) => c.ask?.low && c.now ? -(c.ask.low / c.now) : -99 }[sort];
  const rows = D.cards.filter((c) => matches(c, state.cardsSeg) && (!q || (c.name + " " + c.set).toLowerCase().includes(q)))
    .sort((a, b) => (key(b) > key(a) ? 1 : key(b) < key(a) ? -1 : 0));
  $("#cards").innerHTML = rows.slice(0, state.cardsShown).map((c) => {
    const sub = sort === "vspeak" ? `${vsPeak(c) ? vsPeak(c).toFixed(1) + "× 2021 peak" : "no 2021 history"}`
      : sort === "drawdown" ? `last bear ${pct(c.cycle?.drawdown)}`
      : sort === "deal" ? (c.ask?.low ? `ask ${usd(c.ask.low)} (${pct(c.ask.low / c.now - 1)} vs recent sales)` : "no Buy It Now listed") : `${c.n30} sales / 30d · last ${c.last_sale ? fmtDay(c.last_sale) : "—"}`;
    return `<li data-id="${esc(c.id)}"><img loading="lazy" src="${esc(thumb(c.img))}" alt="">
      <div><div class="t">${esc(c.name)}${c.tags.map((t) => `<span class="tag">${t}</span>`).join("")}</div><div class="s">${esc(c.set)} · ${sub}</div></div>
      <div class="p"><b>${usd(c.now)}</b><small class="${cls(c.chg30)}">${c.chg30 == null ? "" : pct(c.chg30) + " 30d"}</small></div></li>`;
  }).join("") || `<li class="empty">No cards match.</li>`;
  if (rows.length > state.cardsShown) $("#cards").insertAdjacentHTML("beforeend", `<li style="display:block;border:0"><button class="more" id="more-cards">Show more (${rows.length - state.cardsShown})</button></li>`);
  $("#more-cards")?.addEventListener("click", (e) => { e.stopPropagation(); state.cardsShown += 120; renderCards(); });
  $("#cards").querySelectorAll("li[data-id]").forEach((li) => li.onclick = () => openCard(li.dataset.id));
}

// ---------- e-Card holo tabs (English and Japanese) ----------
const HOLO_TABS = {
  ecard: { tag: "eholo", seg: "ecard",
    sets: [["all", "All"], ["Expedition", "Expedition"], ["Aquapolis", "Aquapolis"], ["Skyridge", "Skyridge"], ["crystal", "Crystals"]],
    crystal: (c) => /#1[45]\d$/.test(c.name) && c.set !== "Expedition" },
  jecard: { tag: "jholo", seg: "jp", live: "live_jp.json",  // every Japanese e-Card holo plus the 12 Pokemon VS holos
    sets: [["all", "All"], ["JP VS", "VS"], ["JP Base Expansion Pack", "Base Exp."], ["JP Town on No Map", "Town on No Map"], ["JP Wind from the Sea", "Wind from the Sea"],
           ["JP Split Earth", "Split Earth"], ["JP Mysterious Mountains", "Mysterious Mtns"], ["JP e-Card Promo", "e-Promos"],
           ["JP Munch", "Munch"], ["first", "1st Edition"], ["crystal", "Crystals"]],
    crystal: (c) => /#(8[89]|9[01])$/.test(c.name) && c.set !== "JP Base Expansion Pack" && c.set !== "JP Town on No Map" },
};
HOLO_TABS.watch = { tag: "mine", noun: "cards",  // the user's own picks (data/site_custom.csv), any era
  sets: [["all", "All"]] };
HOLO_TABS.sealed = { seg: "sealed", noun: "boxes",  // the expensive sealed boxes, factory sealed
  sets: [["all", "All"], ["tagteam", "Tag Team era"], ["box", "Booster boxes"], ["etb", "Elite Trainer Boxes"]],
  match: (c, k) => k === "tagteam" ? c.tags.includes("tagteam") : k === "etb" ? /Elite Trainer/.test(c.name) : k === "box" ? /Booster Box/.test(c.name) : true };
const holoNum = (c) => { const m = c.name.match(/#(H?)(\d+)$/); return m ? (m[1] ? 0 : 1000) + +m[2] : 9999; };
const holoState = {};
function renderEcard(key = "ecard") {
  const cfg = HOLO_TABS[key]; const st = holoState[key] ||= { set: "all", mode: "sales", shown: 100 };
  const $k = (id) => $(`#${key}-${id}`);
  const holos = D.cards.filter((c) => cfg.tag ? c.tags.includes(cfg.tag) || c.tags.includes(cfg.also) : c.segment === cfg.seg);
  const pick = holos.filter((c) => st.set === "all" || (st.set === "mine" && c.tags.includes("mine")) || (cfg.match ? cfg.match(c, st.set) : st.set === "crystal" ? cfg.crystal(c) : st.set === "first" ? c.name.includes("1st Edition") : c.set === st.set));
  // market at the time of each sale: median of the card's 5 sales before it (unflagged), so each sale reads as above or below the going rate
  const mktBefore = (c, i) => { const v = c.sales.slice(i + 1).filter((r) => !r[3]).slice(0, 5).map((r) => r[1]).sort((a, b) => a - b);
    return v.length >= 2 ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
  const sales = pick.flatMap((c) => c.sales.map(([d, p, src, flag, sid], i) => ({ d, p, src, flag, sid, c, mkt: mktBefore(c, i) }))).sort((a, b) => b.d.localeCompare(a.d) || b.p - a.p);
  const n30 = sales.filter((x) => (dts(D.today) - dts(x.d)) / 864e5 <= 30 && !x.flag).length;
  $k("count").textContent = `${pick.length} ${cfg.noun || "holos"} · ${sales.length} sales on record`;
  const seg = D.segments[cfg.seg];
  $k("stats").innerHTML = seg ? `
    <div><small>Typical ${key === "sealed" ? "box" : "card"} now</small><b>${usd(seg.median_now)}</b></div>
    <div><small>vs 2021 peak</small><b>${seg.cycle.peak ? (seg.cycle.now / seg.cycle.peak).toFixed(1) + "×" : "—"}</b></div>
    <div><small>30-day sales vs 60 before</small><b class="${cls(seg.chg30)}">${pct(seg.chg30, 1)}</b></div>
    <div><small>Sales, last 30 days</small><b>${n30}</b></div>` : "";
  if (seg) {
    const n = (() => { const b = seg.cycle.now / seg.median_now; const conv = ([m, v]) => ({ x: mts(m), y: v / b }); return { pts: seg.guide.map(conv), proj: (seg.projection?.path || []).map(conv) }; })();
    const ds = [{ label: "Typical card", data: n.pts, borderColor: segColor(cfg.seg), borderWidth: 2.2, pointRadius: 0, tension: 0.25 },
                { label: "Projected", proj: 1, data: n.proj, borderColor: segColor(cfg.seg), borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 }];
    draw(key, $k("chart"), { type: "line", data: { datasets: ds }, options: baseOptions({ money: true }), plugins: [bearBand] });
  }
  $k("chips").innerHTML = cfg.sets.map(([k, n]) => `<button data-k="${esc(k)}" class="${k === st.set ? "on" : ""}">${n}</button>`).join("");
  $k("chips").querySelectorAll("button").forEach((b) => b.onclick = () => { st.set = b.dataset.k; st.shown = 100; renderEcard(key); });
  $k("mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === st.mode);
    b.onclick = () => { st.mode = b.dataset.m; renderEcard(key); }; });
  $k("feed").hidden = st.mode !== "sales"; $k("grid").hidden = st.mode !== "holos";
  if ($k("live")) $k("live").hidden = st.mode !== "live";
  if (st.mode === "live") renderLive(key, cfg, st, pick);
  else if (st.mode === "sales") {
    let html = "", day = "";
    for (const x of sales.slice(0, st.shown)) {
      if (x.d !== day) { day = x.d; html += `<li class="day">${fmtDay(x.d)}, ${x.d.slice(0, 4)}</li>`; }
      html += `<li class="${x.flag ? "flag" : ""}" data-id="${esc(x.c.id)}"><img loading="lazy" src="${esc(thumb(x.c.img))}" alt="">
        <div><div class="t">${esc(x.c.name)}</div><div class="s">${esc(x.c.set)} · ${x.src === "t" ? "TCGplayer" : "eBay"}${x.flag ? " · flagged" : ""}</div></div>
        <div class="p"><b>${usd(x.p)}</b>${x.mkt ? `<small class="${cls(x.p / x.mkt - 1)}">${pct(x.p / x.mkt - 1, 0)} vs ${usd(x.mkt)}</small>` : ""}</div></li>`;
    }
    $k("feed").innerHTML = html || `<li class="empty">No sales yet.</li>`;
    if (sales.length > st.shown) $k("feed").insertAdjacentHTML("beforeend", `<li style="display:block;border:0"><button class="more" id="${key}-more">Show more (${sales.length - st.shown})</button></li>`);
    $k("more")?.addEventListener("click", (e) => { e.stopPropagation(); st.shown += 200; renderEcard(key); });
    $k("feed").querySelectorAll("li[data-id]").forEach((li) => li.onclick = () => openCard(li.dataset.id));
  } else {
    const order = cfg.sets.map(([k]) => k);
    const grid = [...pick].sort((a, b) => order.indexOf(a.set) - order.indexOf(b.set) || holoNum(a) - holoNum(b) || a.name.length - b.name.length);
    $k("grid").innerHTML = grid.map((c) => `<div class="holo ${c.sales.length ? "" : "nosale"}" data-id="${esc(c.id)}">
      <img loading="lazy" src="${esc(thumb(c.img))}" alt="">
      <div class="t">${esc(c.name.replace(/ \[(?!1st).*?\]/, "").replace("[1st Edition]", "1st Ed."))}</div>
      <div class="s">${c.now ? usd(c.now) : "no sales"}${c.last_sale ? " · " + fmtDay(c.last_sale) : ""}</div>${key === "sealed" && c.ask?.low ? `<div class="s">eBay from ${usd(c.ask.low)}</div>` : ""}</div>`).join("");
    $k("grid").querySelectorAll(".holo").forEach((el) => el.onclick = () => openCard(el.dataset.id));
  }
}

// Supply & demand for the sealed products the alerts watch (site/supply.json, from pmt.sealed_supply every 2 hours).
// Price line, supply bars (listings within 20% of market), sales bars, and signal bands:
// BUY = sales rising, supply down 10%+ in a week and under 25 days of it left; WATCH = two of the three.
let supplyData = null; const supplyState = { k: "prismatic", src: "tcg", days: 0, show: { price: 1, supply: 1, sales: 1, signals: 1 } };
const SD_SIG = { buy: ["rgba(61,214,140,.13)", "#3dd68c", "BUY"], watch: ["rgba(232,185,49,.12)", "#e8b931", "WATCH"], neutral: ["rgba(165,150,191,.06)", "#a596bf", "NEUTRAL"] };
function sdSignals(win, w) {
  const L = Math.ceil(7 / w), sold7 = (i) => win.slice(Math.max(0, i - L + 1), i + 1).reduce((a, x) => a + (x.sold ?? 0), 0);
  const raw = win.map((x, i) => {
    const then = i >= L ? win[i - L].supply : null;
    if (x.supply == null || then == null || i < 2 * L) return null;  // needs two weeks of log
    const perDay = sold7(i) / (L * w), rising = sold7(i) > sold7(i - L), falling = x.supply <= then * 0.9, thin = perDay > 0 && x.supply / perDay < 25;
    const n = rising + falling + thin;
    return n === 3 ? "buy" : n === 2 ? "watch" : "neutral";
  });
  // daily windows: a signal has to hold 3 days to show, so one noisy day doesn't flip the band
  const out = [...raw];
  if (w === 1) for (let i = 0; i < raw.length;) { let j = i; while (j + 1 < raw.length && raw[j + 1] === raw[i]) j++;
    if (j - i < 2 && i > 0 && out[i - 1]) for (let k = i; k <= j; k++) out[k] = out[i - 1];
    i = j + 1; }
  return out;
}
const sdBands = {
  id: "sdBands",
  beforeDatasetsDraw(chart) {
    const sig = chart.config.options.sdSig; if (!sig || !supplyState.show.signals) return;
    const x = chart.scales.x, a = chart.chartArea, c = chart.ctx, half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2 || 0;
    c.save();
    for (let i = 0; i < sig.length;) {
      let j = i; while (j + 1 < sig.length && sig[j + 1] === sig[i]) j++;
      if (sig[i]) {
        const [fill, line, label] = SD_SIG[sig[i]], x0 = Math.max(x.getPixelForValue(i) - half, a.left), x1 = Math.min(x.getPixelForValue(j) + half, a.right);
        c.fillStyle = fill; c.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
        c.strokeStyle = line; c.setLineDash([4, 4]); c.globalAlpha = 0.8; c.beginPath(); c.moveTo(x0, a.top); c.lineTo(x0, a.bottom); c.stroke(); c.globalAlpha = 1;
        if (x1 - x0 > 16) { c.save(); c.translate(x0 + 14, a.top + (a.bottom - a.top) * 0.45); c.rotate(-Math.PI / 2); c.fillStyle = line; c.globalAlpha = 0.75;
          c.font = "600 13px ui-monospace, Menlo, monospace"; c.textAlign = "center"; c.fillText(label, 0, 0); c.restore(); }
      }
      i = j + 1;
    }
    c.restore();
  },
};
async function renderSupply() {
  if (!supplyData) { try { const r = await fetch("supply.json?v=" + Date.now(), { cache: "no-store" }); supplyData = await r.json(); } catch { return; } }
  const P = supplyData.products, k = P[supplyState.k] ? supplyState.k : Object.keys(P)[0], p = P[k];
  $("#supply-panel").hidden = false;
  $("#supply-at").textContent = new Date(supplyData.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  $("#supply-chips").innerHTML = Object.entries(P).map(([key, v]) => `<button data-k="${key}" class="${key === k ? "on" : ""}">${esc(v.name.replace(/ ETB$/, ""))}</button>`).join("");
  $("#supply-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { supplyState.k = b.dataset.k; renderSupply(); });
  $("#supply-range").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", +b.dataset.d === supplyState.days);
    b.onclick = () => { supplyState.days = +b.dataset.d; renderSupply(); }; });
  let win = [], w = 1, days = 0;
  if (p.tcg) {
    // TCGplayer + eBay together: TCGplayer's sales buckets (3-day for 3M, weekly beyond); supply = boxes listed within 20%
    // on both sites (each one's last snapshot in the bucket), sold = TCGplayer sales + eBay sales in the bucket
    w = supplyState.days && supplyState.days <= 90 ? 3 : 7;
    const today = isoDay(Date.now()), cut = supplyState.days ? isoDay(Date.now() - supplyState.days * 864e5) : "";
    const bk = (p.tcg["sales" + w] || []).filter((r) => isoDay(dts(r[0]) + w * 864e5) <= today && r[0] >= cut);  // whole buckets only
    const both = (a, b) => a == null && b == null ? null : (a ?? 0) + (b ?? 0), ebayFrom = p.sales[0]?.[0] ?? "9";  // eBay sold: only from our first log
    const lastIn = (rows, from, to, i) => { const xs = rows.filter((x) => x[0] >= from && x[0] < to && x[i] != null); return xs.length ? xs.at(-1)[i] : null; };
    const soldIn = (from, to) => { const xs = p.sales.filter((x) => x[0] >= from && x[0] < to && x[1] != null); return xs.length ? xs.reduce((a, x) => a + x[1], 0) : null; };
    win = bk.map((r, i) => { const end = bk[i + 1]?.[0] ?? isoDay(dts(r[0]) + w * 864e5);
      return { label: r[0], supply: both(lastIn(p.tcg.supply, r[0], end, 1), lastIn(p.supply, r[0], end, 1)), sold: r[1], esold: end > ebayFrom ? soldIn(r[0], end) : null, price: r[2] }; });
    // snapshots newer than the last whole bucket go in one more bar (supply only) so today's count shows
    const lastEnd = bk.length ? isoDay(dts(bk.at(-1)[0]) + w * 864e5) : "";
    const tail = p.tcg.supply.filter((x) => x[0] >= lastEnd);
    if (tail.length) win.push({ label: tail.at(-1)[0], supply: both(tail.at(-1)[1], lastIn(p.supply, lastEnd, "9", 1)), sold: null, price: tail.at(-1)[4] });
    days = win.length * w;
  } else {
    // eBay: one label per day, first log to last, so gaps show as gaps
    const first = [p.supply[0]?.[0], p.sales[0]?.[0]].filter(Boolean).sort()[0], last = [p.supply.at(-1)?.[0], p.sales.at(-1)?.[0]].filter(Boolean).sort().at(-1);
    let dl = []; for (let t = dts(first); first && t <= dts(last); t += 864e5) dl.push(isoDay(t));
    const sup = Object.fromEntries(p.supply.map((r) => [r[0], r])), sal = Object.fromEntries(p.sales.map((r) => [r[0], r]));
    if (supplyState.days) { const cut = isoDay(dts(last) - supplyState.days * 864e5); dl = dl.filter((d) => d >= cut); }
    w = dl.length > 60 ? 7 : 1; days = dl.length;  // a week per bar past ~2 months
    for (let e = dl.length; e > 0; e -= w) {
      const chunk = dl.slice(Math.max(0, e - w), e), ps = chunk.map((d) => sal[d]?.[2] ?? sup[d]?.[3]).filter((v) => v != null);
      const sups = chunk.map((d) => sup[d]?.[1]).filter((v) => v != null), sold = chunk.map((d) => sal[d]?.[1]).filter((v) => v != null);
      win.unshift({ label: chunk.at(-1), supply: sups.length ? sups.at(-1) : null, sold: sold.length ? sold.reduce((a, v) => a + v, 0) : null,
                    price: ps.length ? ps.reduce((a, v) => a + v, 0) / ps.length : null });
    }
  }
  const sig = sdSignals(win, w);
  const sold = win.reduce((a, x) => a + (x.sold ?? 0), 0), esold = win.reduce((a, x) => a + (x.esold ?? 0), 0);
  $("#supply-sold").innerHTML = `≈ <b>${sold.toLocaleString()}</b> sold${p.tcg ? ` on TCGplayer + <b>${esold.toLocaleString()}</b> on eBay${p.sales[0] ? ` (logged from ${fmtDay(p.sales[0][0])})` : ""}` : ""} · ${win.length} ${w === 7 ? "weeks" : w === 3 ? "3-day windows" : "days"}`;
  const sh = supplyState.show, legend = [["price", "Price", "--up"], ["supply", "Supply", "--swsh"], ["sales", "Sales volume", "--accent"], ["signals", "Signals", "--up"]];
  $("#supply-legend").innerHTML = legend.map(([key, n, col]) => `<label style="--c:${css(col)}"><input type="checkbox" data-k="${key}" ${sh[key] ? "checked" : ""}>${n}</label>`).join("");
  $("#supply-legend").querySelectorAll("input").forEach((x) => x.onchange = () => { sh[x.dataset.k] = x.checked ? 1 : 0; renderSupply(); });
  const grid = css("--line"), ink = css("--muted"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  const ds = [
    { type: "line", label: "Price", data: win.map((x) => x.price), hidden: !sh.price, borderColor: css("--up"), borderWidth: 2.4, pointRadius: 0, tension: 0.3, spanGaps: true, yAxisID: "y", order: 0 },
    { type: "bar", label: "Supply", stack: "supply", data: win.map((x) => x.supply), hidden: !sh.supply, backgroundColor: "rgba(91,155,255,.55)", borderColor: "rgba(91,155,255,.9)", borderWidth: 1, yAxisID: "y1", order: 1, barPercentage: 0.9, categoryPercentage: 0.75 },
    { type: "bar", label: "Sold (TCGplayer)", stack: "sold", data: win.map((x) => x.sold), hidden: !sh.sales, backgroundColor: "rgba(232,185,49,.6)", borderColor: "rgba(232,185,49,.95)", borderWidth: 1, yAxisID: "y1", order: 1, barPercentage: 0.9, categoryPercentage: 0.75 },
    { type: "bar", label: "Sold (eBay)", stack: "sold", data: win.map((x) => x.esold), hidden: !sh.sales, backgroundColor: "rgba(255,92,147,.55)", borderColor: "rgba(255,92,147,.9)", borderWidth: 1, yAxisID: "y1", order: 1, barPercentage: 0.9, categoryPercentage: 0.75 },
  ];
  draw("supply", $("#supply-chart"), { type: "bar", data: { labels: win.map((x) => x.label), datasets: ds }, plugins: [sdBands], options: {
    sdSig: sig, responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
    plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => it.length ? fmtDay(it[0].label) + (sig[it[0].dataIndex] ? " · " + SD_SIG[sig[it[0].dataIndex]][2] : "") : "",
      label: (it) => `${it.dataset.label}${w > 1 && it.dataset.label.startsWith("Sold") ? (w === 7 ? " (week)" : " (3 days)") : ""}: ${it.dataset.yAxisID === "y" ? usd(it.parsed.y) : it.parsed.y}` } } },
    scales: { x: { stacked: true, grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 6,
                   callback: function (v) { const d = this.getLabelForValue(v); return `${+d.slice(5, 7)}/${+d.slice(8)}/${d.slice(2, 4)}`; } } },
      y: { position: "left", beginAtZero: true, grid: { color: grid }, ticks: { color: css("--up"), font: mono, maxTicksLimit: 6, callback: (v) => "$" + v } },
      y1: { position: "right", stacked: true, beginAtZero: true, grid: { display: false }, ticks: { color: ink, font: mono, maxTicksLimit: 6, precision: 0 } } } } });
}

// Live eBay listings (site/live_jp.json, refreshed every 30 minutes; the 3-minute alert pass adds new ones): auctions by end time, Buy It Nows by % of market
const LIVE_FILTERS = [["auction", "Auctions"], ["deal", "Deals"], ["bin", "All Buy It Now"]];
const liveCache = {};
async function renderLive(key, cfg, st, pick) {
  const $k = (id) => $(`#${key}-${id}`);
  if (!liveCache[key] || Date.now() - liveCache[key].t > 5 * 60e3) {
    $k("live-head").textContent = "Loading live listings…";
    try { const r = await fetch(cfg.live + "?v=" + Date.now(), { cache: "no-store" }); liveCache[key] = { t: Date.now(), d: await r.json() }; }
    catch (e) { $k("live-head").textContent = "Couldn't load live listings. Tap Live eBay to retry."; return; }
    if (st.mode !== "live") return;  // switched tabs while loading
  }
  const L = liveCache[key].d; st.live ||= "auction";
  const ids = new Set(pick.map((c) => c.id));
  const all = L.listings.filter((x) => ids.has(x.card));
  // "Buy list PSA 10": the user's My list cards (pmt.watch_cards, hourly), whatever the tab's set picks
  const mine = L.listings.filter((x) => x.mine).sort((a, b) => (a.share ?? 9) - (b.share ?? 9));
  const deal = (x) => x.kind === "bin" && x.share != null && x.share <= L.deal_share;
  const rows = st.live === "mine" ? mine : st.live === "auction" ? all.filter((x) => x.kind === "auction").sort((a, b) => (a.ends || "~").localeCompare(b.ends || "~"))
    : all.filter((x) => x.kind === "bin" && (st.live === "bin" || deal(x))).sort((a, b) => (a.share ?? 9) - (b.share ?? 9));
  const mins = Math.round((Date.now() - new Date(L.at)) / 60e3);
  $k("live-head").innerHTML = `US eBay, checked ${mins < 1 ? "just now" : mins < 90 ? mins + " min ago" : Math.round(mins / 60) + " h ago"} · ` +
    `${all.filter((x) => x.kind === "auction").length} auctions · ${all.filter((x) => x.kind === "bin").length} Buy It Now · ` +
    `<b>${all.filter(deal).length} under ${Math.round(L.deal_share * 100)}% of market</b>. Prices and bid counts as of ${new Date(L.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} (refreshed every 3 hours). Market = median of the card's recent PSA 10 sales. Check the photos before buying.`;
  $k("live-chips").innerHTML = [...LIVE_FILTERS, ...(mine.length || key === "jecard" ? [["mine", "Buy list PSA 10"]] : [])].map(([k, n]) => `<button data-k="${k}" class="${k === st.live ? "on" : ""}">${n}</button>`).join("");
  $k("live-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { st.live = b.dataset.k; renderLive(key, cfg, st, pick); });
  const left = (iso) => { if (!iso) return "auction"; const m = (new Date(iso) - Date.now()) / 60e3; return m < 0 ? "ended" : m < 60 ? Math.round(m) + "m left" : m < 2880 ? Math.round(m / 60) + "h left" : Math.round(m / 1440) + "d left"; };
  $k("live-list").innerHTML = rows.map((x) => {
    const sh = x.share == null ? "" : `<small class="${x.kind === "auction" ? "" : x.share <= L.deal_share ? "up" : x.share > 1.15 ? "down" : ""}">${x.kind === "auction" ? "bid " : ""}${Math.round(x.share * 100)}% of mkt</small>`;
    const sub = x.kind === "auction" ? left(x.ends) : `Buy It Now${x.offer ? " · or offer" : ""}`;
    const bids = x.kind === "auction" ? `<small class="bids">${x.bids} bid${x.bids === 1 ? "" : "s"}</small>` : "";
    return `<li class="live-row"><a href="${esc(x.url)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(x.photo || thumb(x.img))}" alt="">
      <div><div class="t">${esc(x.name)}</div><div class="s">${esc(x.set)} · ${sub}${x.market ? " · mkt " + usd(x.market) : ""}</div></div>
      <div class="p"><b>${usd(x.total)}</b>${bids}${sh}</div></a></li>`;
  }).join("") || `<li class="empty">${st.live === "deal" ? "No Buy It Nows under market right now." : "Nothing live right now."}</li>`;
}

// One card's own projection from its bull-run high and latest 3 sales: base case = the average of this card's
// own last-cycle drop and its era's typical card's, times today's momentum; bad case = the era's worst 10%.
const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const addDays = (d, k) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10);
const addM = (m, k) => { const [y, mo] = m.split("-").map(Number), n = y * 12 + mo - 1 + k; return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, "0")}`; };
function cardProj(c) {
  const sp = D.segments[c.segment]?.projection;
  const clean = c.sales.filter((s) => !s[3]);
  if (!sp?.depth || clean.length < 3) return null;
  const byMonth = {};
  clean.forEach(([d, p]) => (byMonth[d.slice(0, 7)] ||= []).push(p));
  let high = 0, highM = null;
  const bull = (m) => m >= (c.cycle?.low_month || "2024-01");
  Object.entries(byMonth).forEach(([m, ps]) => { const v = med(ps); if (bull(m) && v > high) [high, highM] = [v, m]; });
  c.months.forEach(([m, v]) => { if (bull(m) && v > high) [high, highM] = [v, m]; });
  if (!high) return null;
  // start at the last clean sale (the user, 2026-12-25: the line should go through the last sale)
  const start = clean[0][1], startT = dts(clean[0][0]);
  const nowM = D.today.slice(0, 7);
  // half this card's own last-cycle drop, half its era's typical card, then today's momentum
  const own = c.cycle?.drawdown;
  const depth = own != null && sp.base_dd != null ? Math.max(((own + sp.base_dd) / 2) * sp.factor, -0.85) : sp.depth;
  let base = high * (1 + depth), bad = high * (1 + Math.min(sp.worst, depth)), note = "";
  if (start <= base) { note = "Latest sales are already at or below the base-case bottom."; base = start; }
  if (start <= bad) bad = start * 0.9;
  let botM = addM(highM, sp.months_down);
  if (botM < addM(nowM, 4)) botM = addM(nowM, 4);
  const n = (+botM.slice(0, 4) * 12 + +botM.slice(5)) - (+nowM.slice(0, 4) * 12 + +nowM.slice(5));
  const path = (to) => { const out = [{ x: Math.max(startT, mts(nowM)), y: start }];
    for (let k = 1; k <= n; k++) { const t = k / n; out.push({ x: mts(addM(nowM, k)), y: start + (to - start) * (highM < nowM ? 1 - (1 - t) ** 2 : (1 - Math.cos(Math.PI * t)) / 2) }); }
    for (let k = 1; k <= 12; k++) out.push({ x: mts(addM(botM, k)), y: to });
    return out; };
  return { high, highM, start, startT, base, bad, botM, note, basePath: path(base), badPath: path(bad) };
}

// ---------- card detail ----------
function openCard(id) { location.hash = "card=" + encodeURIComponent(id); }
function renderCard(id, range = "all") {
  const c = byId[id]; const v = $("#view-card");
  if (!c) { v.innerHTML = `<p class="empty">Card not found.</p>`; return; }
  const cy = c.cycle || {}; const cp = cardProj(c);
  v.innerHTML = `<button class="back" id="back">‹ Back</button>
    <div class="card-head"><img src="${esc(c.img)}" alt="">
      <div><h1>${esc(c.name)}</h1><div class="s">${esc(c.set)} · ${SEG_SHORT[c.segment]} · ${c.segment === "sealed" ? "factory sealed" : "PSA 10"}</div>
        <div class="stats">
          <div><small>Now (median of recent sales)</small><b>${usd(c.now)}</b></div>
          <div><small>Last sale</small><b>${c.sales[0] ? usd(c.sales[0][1]) : "—"}</b> <small>${c.last_sale ? fmtDay(c.last_sale) : ""}</small></div>
          <div><small>30 days vs 60 before</small><b class="${cls(c.chg30)}">${pct(c.chg30)}</b></div>
          <div><small>Sales, last 30 days</small><b>${c.n30}</b></div>
          ${c.pop ? `<div><small>PSA 10 pop</small><b>${c.pop.psa10.toLocaleString()}</b> <small>${(c.pop.psa10 / c.pop.psa * 100).toFixed(0)}% of ${c.pop.psa.toLocaleString()} graded</small></div>
          <div><small>PSA 9 pop</small><b>${c.pop.psa9.toLocaleString()}</b> <small>census ${fmtDay(c.pop.at)}</small></div>` : ""}
          <div><small>2021 peak (guide)</small><b>${usd(cy.peak)}</b> <small>${cy.peak_month ? fmtMonth(mts(cy.peak_month)) : ""}</small></div>
          <div><small>Bear low (guide)</small><b>${usd(cy.low)}</b> <small class="down">${pct(cy.drawdown)}</small></div>
          <div><small>Now vs 2021 peak</small><b>${vsPeak(c) ? vsPeak(c).toFixed(2) + "×" : "—"}</b></div>
          <div><small>Guide, 12 months</small><b class="${cls(cy.chg12m)}">${pct(cy.chg12m)}</b></div>
          ${cp ? `<div><small>Projected bottom, ${fmtMonth(mts(cp.botM))}</small><b>${usd(cp.base)}</b> <small class="down">${pct(cp.base / cp.high - 1)} from high</small></div>
          <div><small>Bad case (worst 10% last cycle)</small><b>${usd(cp.bad)}</b> <small class="down">${pct(cp.bad / cp.high - 1)}</small></div>
          <div><small>Bull-run high (sales)</small><b>${usd(cp.high)}</b> <small>${fmtMonth(mts(cp.highM))}</small></div>` : ""}
          ${c.ask ? `<div><small>Cheapest Buy It Now (US, incl. ship)</small><b>${c.ask.low ? `<a href="${esc(c.ask.url)}" target="_blank" rel="noopener">${usd(c.ask.low)}</a>` : "none"}</b> <small>${c.ask.n} listed</small></div>
          <div><small>Next auction</small><b>${c.ask.next ? `<a href="${esc(c.ask.next[2])}" target="_blank" rel="noopener">${usd(c.ask.next[1])}</a>` : "none"}</b> <small>${c.ask.next ? "ends " + new Date(c.ask.next[0]).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</small></div>` : ""}
        </div></div></div>
    <div class="panel"><div class="panel-head"><h2>Price</h2>
      <div class="seg-toggle" id="range-card"><button data-r="all">All</button><button data-r="36">3Y</button><button data-r="12">1Y</button><button data-r="3">3M</button></div></div>
      <p class="hint">Line: monthly PSA 10 guide. Dots: real sales (hollow = flagged as likely mislabel). Dashed: projected path from this card's last sale (rebuilt nightly) down to its base-case bottom (its bull-run high cut by the average of its own last-cycle drop and a typical card in its era, adjusted for today's momentum). Red dotted: bad case (how far the worst 10% fell).${cp?.note ? " " + cp.note : ""}</p>
      <div class="chart-box tall"><canvas id="chart-card"></canvas></div>
      ${c.ask ? `<p class="hint">Asks are live US eBay listings as of ${D.asks_at ? new Date(D.asks_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "the last update"}. Check the seller and photos: listings far under recent sales are often mislabeled or scams.</p>` : ""}
      <div class="links"><a href="${esc(c.ebay)}" target="_blank" rel="noopener">eBay sold</a><a href="${esc(c.url)}" target="_blank" rel="noopener">PriceCharting</a></div></div>
    <div class="panel"><div class="panel-head"><h2>Recent sales</h2></div>
      <ul class="feed">${c.sales.slice(0, 40).map(([d, p, src, flag, sid]) => `<li class="${flag ? "flag" : ""} ${sid ? "live-row" : ""}" style="grid-template-columns:1fr auto;cursor:${sid ? "pointer" : "default"}">
        ${sid ? `<a href="${esc(saleUrl(sid))}" target="_blank" rel="noopener" style="grid-template-columns:1fr auto">` : ""}
        <div><div class="t">${fmtDay(d)}, ${d.slice(0, 4)}</div><div class="s">${src === "t" ? "TCGplayer" : "eBay"}${flag ? " · flagged" : ""}${sid ? " · view listing ›" : ""}</div></div>
        <div class="p"><b>${usd(p)}</b></div>${sid ? "</a>" : ""}</li>`).join("") || `<li class="empty">No sales recorded yet.</li>`}</ul></div>`;
  $("#back").onclick = () => history.length > 1 ? history.back() : go("sales");
  v.querySelectorAll("#range-card button").forEach((b) => { b.classList.toggle("on", b.dataset.r === String(range)); b.onclick = () => renderCard(id, b.dataset.r); });
  const lastT = Math.max(...c.months.map(([m]) => mts(m)), ...c.sales.map(([d]) => dts(d)));
  const min = range === "all" ? undefined : lastT - range * 30.4 * 864e5;
  const color = segColor(c.segment);
  const ds = [
    // the line ends at the last clean sale when it's newer than the last guide month (the guide lags)
    { type: "line", label: "Guide", data: [...c.months.map(([m, p]) => ({ x: mts(m), y: p })),
      ...(cp && cp.startT > mts(c.months.at(-1)?.[0] || "1970-01") ? [{ x: cp.startT, y: cp.start }] : [])], borderColor: color, borderWidth: 2, pointRadius: 0, tension: 0.2 },
    { type: "scatter", label: "Sale", data: c.sales.filter((s) => !s[3]).map(([d, p]) => ({ x: dts(d), y: p, d })), backgroundColor: css("--ink"), pointRadius: 3 },
    { type: "scatter", label: "Sale", data: c.sales.filter((s) => s[3]).map(([d, p]) => ({ x: dts(d), y: p, d, flag: 1 })), borderColor: css("--down"), backgroundColor: "transparent", pointRadius: 3.5 },
  ];
  if (cp) {
    ds.push({ type: "line", label: "Projected", proj: 1, data: cp.basePath, borderColor: color, borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 });
    ds.push({ type: "line", label: "Bad case", proj: 1, data: cp.badPath, borderColor: css("--down"), borderDash: [2, 4], borderWidth: 1.6, pointRadius: 0, tension: 0.3 });
  }
  draw("card", $("#chart-card"), { data: { datasets: ds }, options: baseOptions({ money: true, min }), plugins: [bearBand] });
}

// ---------- routing ----------
function go(view) { location.hash = view === "cycle" ? "" : view; if (view === "cycle") route(); }
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  const view = h.startsWith("card=") ? "card" : h === "cards" ? "sales" : ["sales", "ecard", "jecard", "watch", "sealed"].includes(h) ? h : "cycle";  // the Cards tab was folded into Sales
  state.view = view;
  document.querySelectorAll(".view").forEach((v) => v.hidden = v.id !== "view-" + view);
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view || (view === "card" && b.dataset.view === "sales")));
  if (view === "cycle") renderCycle();
  if (view === "sales") renderSales();
  if (view === "cards") renderCards();
  if (view === "ecard" || view === "jecard" || view === "watch" || view === "sealed") renderEcard(view);
  if (view === "sealed") renderSupply();
  if (view === "card") renderCard(h.slice(5));
  window.scrollTo(0, 0);
}

async function init() {
  const r = await fetch("data.json?v=" + Date.now(), { cache: "no-store" });
  D = await r.json();
  D.cards.forEach((c) => byId[c.id] = c);
  const upd = new Date(D.updated);
  $("#updated").textContent = "updated " + upd.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => go(b.dataset.view));
  document.querySelectorAll("#range-short button").forEach((b) => b.onclick = () => {
    state.shortDays = +b.dataset.d; document.querySelectorAll("#range-short button").forEach((x) => x.classList.toggle("on", x === b)); renderShort(SEG_ORDER.filter((k) => D.segments[k] && k !== "sealed"));
  });
  document.querySelectorAll("#range-cycle button").forEach((b) => b.onclick = () => {
    state.range = b.dataset.r === "all" ? "all" : +b.dataset.r;
    document.querySelectorAll("#range-cycle button").forEach((x) => x.classList.toggle("on", x === b)); renderCycle();
  });
  $("#proj-cycle").checked = state.proj;
  $("#proj-cycle").onchange = (e) => { state.proj = e.target.checked; store.set("proj", state.proj); renderCycle(); };
  document.querySelectorAll("#unit-cycle button").forEach((b) => { b.classList.toggle("on", b.dataset.u === state.unit); b.onclick = () => {
    state.unit = b.dataset.u; store.set("unit2", state.unit);
    document.querySelectorAll("#unit-cycle button").forEach((x) => x.classList.toggle("on", x === b)); renderCycle(); }; });
  $("#q-sales").oninput = () => { state.feedShown = 80; renderSales(); };
  $("#q-cards").oninput = () => { state.cardsShown = 80; renderCards(); };
  $("#sort-cards").onchange = renderCards;
  window.addEventListener("hashchange", route);
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", route);
  route();
}
init().catch((e) => { $("#updated").textContent = "couldn't load data"; console.error(e); });
