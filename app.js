"use strict";
const SEG_ORDER = ["vintage", "ecard", "jp", "ex", "dp", "hgss", "xysm", "swsh", "sv", "mega", "sealed", "mtg"];
const SEG_SHORT = { vintage: "Vintage", ecard: "e-Card", ex: "EX era", dp: "DP / Platinum", hgss: "HGSS", xysm: "XY / Sun & Moon", swsh: "Sword & Shield", sv: "Scarlet & Violet", mega: "Mega", jp: "Japanese e-Card", sealed: "Sealed", mtg: "Magic", watch: "Watch list" };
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
  // sealed boxes only under their own chip; the same card's sales on the same day fold into one row (averaged)
  const raw = D.feed.filter(([d, id]) => { const c = byId[id]; return c && (state.salesSeg !== "all" || c.segment !== "sealed") && matches(c, state.salesSeg) && (!q || (c.name + " " + c.set).toLowerCase().includes(q)); });
  const groups = new Map();
  for (const r of raw) { const k = r[0] + "|" + r[1]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const rows = [...groups.values()].map((g) => { const ok = g.filter((r) => !r[6]), use = ok.length ? ok : g, vs = use.map((r) => r[3]).filter((v) => v != null);
    return [g[0][0], g[0][1], avg(use.map((r) => r[2])), vs.length ? avg(vs) : null, g[0][4], g.map((r) => r[5]).join("\n"), ok.length ? 0 : 1, g[0][7], g.length]; });
  let html = "", day = "";
  for (const [d, id, price, vs, src, title, flag, sid, n] of rows.slice(0, state.feedShown)) {
    const c = byId[id];
    if (d !== day) { day = d; html += `<li class="day">${fmtDay(d)}${d === D.today ? " · today" : ""}</li>`; }
    html += `<li class="${flag ? "flag" : ""}" data-id="${esc(id)}" title="${esc(title)}">
      <img loading="lazy" src="${esc(thumb(c.img))}" alt="">
      <div><div class="t">${esc(c.name)}${n > 1 ? ` <span class="tag">×${n}</span>` : ""}</div><div class="s">${esc(c.set)} · ${src === "t" ? "TCGplayer" : "eBay"}${n > 1 ? " · average" : ""}${flag ? " · flagged" : ""}</div></div>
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
  sets: [["all", "All"], ["psa10", "PSA 10"], ["psa9", "PSA 9"], ["psa8", "PSA 8"], ["Majestic Dawn", "Majestic Dawn"], ["JP Munch", "Munch"], ["other", "Other picks"]],
  match: (c, k) => k.startsWith("psa") ? (c.grade || "psa10") === k : k === "other" ? !["Majestic Dawn", "JP Munch"].includes(c.set) : c.set === k };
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
      <div><h1>${esc(c.name)}</h1><div class="s">${esc(c.set)} · ${SEG_SHORT[c.segment]} · ${c.segment === "sealed" ? "factory sealed" : c.grade === "psa9" ? "PSA 9" : c.grade === "psa8" ? "PSA 8" : "PSA 10"}</div>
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

// ---------- buy signals: price signals (signals.json, pmt.signals), grade gaps (deep_scan.json, pmt.deep_scan),
// track record (signals.json record); TCGplayer activity has its own tab (tcg_activity.json, pmt.tcg_activity) ----------
const SIG_TYPES = { raw: ["raw", "Raw flip"], psa9: ["psa9", "PSA 9 lag"], psa8: ["psa8", "PSA 8 lag"] };
const badge = (k, label) => `<span class="badge ${k}">${esc(label)}</span>`;
const pcUrl = (path) => "https://www.pricecharting.com/game/" + path;
const ebaySold = (q) => "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(q) + "&LH_Sold=1&LH_Complete=1&_sop=13";
const sigJson = {}; const sigState = { mode: "price", k: "all", open: null };
async function loadJson(f) {
  if (!sigJson[f]) { try { const r = await fetch(f + "?v=" + Date.now(), { cache: "no-store" }); sigJson[f] = await r.json(); } catch { sigJson[f] = null; } }
  return sigJson[f];
}
const HELP = {
  price: `Every Pokémon card we have PriceCharting sales for (the site's cards plus the wider cache, refreshed nightly): PSA 10 up 15%+ over 3 months while the raw or PSA 9 moved less than half as much. "Then" is the median of real sales 2–4 months ago (PriceCharting's guide value when there weren't 3), "now" the median of the last 30 days' real sales; at least 3 clean sales per grade. A PSA 10 that more than doubled on under 6 sales is held back for a hand check. Tap a signal for its prices, sales and past cases. Past cases: about 5,000 times since 2021 when a PSA 10 jumped and a grade lagged, the lagging grade rose a median of +20% over the next 6 months (all cards: +4% to +10%). In 2021–23, a falling market, it lost money; it's a pattern, not a promise.`,
  gaps: `One grade cheap against the others, compared with the other cards in the same set (same print, same age), from real sales in the last 120 days. Raw gap: raw is cheap next to its PSA 9. PSA 8 gap: a PSA 8 costs a fraction of a PSA 9. PSA 9 gap: a PSA 9 costs a fraction of a PSA 10. A big gap on a card few copies grade well (low gem rate) mostly means clean copies are rare, not that raw is mispriced.`,
  movers: `Early signs a PSA 10 is moving, so you can get the PSA 9 before it catches up. Hot auction: a live eBay PSA 10 auction (2+ bids) already 1.2× or more over the card's 90-day sales. Record sale: a PSA 10 sale in the last 4 days 1.25× or more over its earlier 90-day median. Over 3× usually means a different card or a fake bid, so it's under "Check by hand". Checked every 2 hours, 8 AM–10 PM; a big auction ($1,000+) ending tonight sends a push.`,
  record: `Every price signal the day it first fired, and how the lagging grade has done since in real sales. A hit is the lagging grade up 10%+ from the day it fired, checked at 30, 90 and 180 days.`,
};
function sigCountLine(g, n) { return `${n} sold` + (g.auctions30 ? `, ${g.auctions30} auctions` : ""); }
function priceDetail(r) {
  const lagK = r.signal, lag = r[lagK], a = r.analogs || {}, b = a.base || {};
  const row = (label, g, k) => `<tr><td>${label}</td><td>${usd(g.then)}${g.then_src === "guide" ? " <span class='ex'>(guide)</span>" : ""}</td><td><b>${usd(g.now)}</b></td><td class="${cls(g.move)}">${pct(g.move)}</td><td class="ex">${g.n30} in 30d · ${g.n90} in 90d</td></tr>`;
  const lagName = lagK === "raw" ? "Raw" : "PSA " + lagK.slice(3);
  const ex = (a.examples || []).map((e) => `<div class="case"><b>${esc(e.name)}</b> <span class="ex">${fmtMonth(e.month)}</span><br>PSA 10 ${pct(e.ten_move)} · ${lagName} ${pct(e.lag_move)} → ${lagName} next 3 mo <span class="${cls(e.next3)}">${pct(e.next3)}</span>${e.next6 != null ? `, 6 mo <span class="${cls(e.next6)}">${pct(e.next6)}</span>` : ""}</div>`).join("");
  const q = r.name + " " + r.set + (lagK === "raw" ? "" : lagK === "psa9" ? " PSA 9" : " PSA 8");
  return `<div class="sig-detail">
    <table><tr><th></th><th>3 months ago</th><th>Now</th><th>Move</th><th>Sales</th></tr>
      ${row("Raw", r.raw)}${row("PSA 9", r.psa9)}${row("PSA 10", r.psa10)}</table>
    <div>${lagK === "raw" ? `Buy raw around <b>${usd(r.raw.now)}</b> (median of ${r.raw.n30} raw sales in 30 days; Near Mint copies run higher).` : `PSA 9 around <b>${usd(r.psa9.now)}</b>.`}
      ${r.ask ? ` Cheapest live PSA 10 on eBay: ${usd(r.ask)}.` : ""}${r.gem != null ? ` Gem rate ${(r.gem * 100).toFixed(1)}% (${(r.pop10 || 0).toLocaleString()} PSA 10s).` : ""}</div>
    ${ex ? `<div><b>Closest past cases</b><div class="cases">${ex}</div>
      <div class="ex">Across ${b.n || 0} past cases with a similar PSA 10 jump, the lagging grade moved a median ${pct(b.next3_median)} in 3 months and ${pct(b.next6_median)} in 6, and rose in ${b.up6 != null ? Math.round(b.up6 * 100) : "—"}% of them. Guide-value history; 2021–23 cases mostly fell.</div></div>` : ""}
    <div class="links"><a href="${ebaySold(q)}" target="_blank" rel="noopener">eBay sold (${lagK === "raw" ? "raw" : "PSA " + lagK.slice(3)})</a><a href="${pcUrl(r.id)}" target="_blank" rel="noopener">PriceCharting</a><a href="#" data-open="${esc(r.id)}">PSA 10 chart</a></div></div>`;
}
const GAP = { raw: (c) => c.r9 && c.real.raw.n >= 8 && c.r9 >= 15, psa8: (c) => c.r98 && c.real.psa8.n >= 3 && c.r98 >= 4, psa9: (c) => c.r109 && c.real.psa9.n >= 3 && c.r109 >= 5 };
function gapDetail(c) {
  const g = (k, l) => `<tr><td>${l}</td><td><b>${usd(c.real[k].now)}</b></td><td class="ex">${c.real[k].n} sold in 120 days</td></tr>`;
  return `<div class="sig-detail"><table><tr><th></th><th>Median sale</th><th>Sales</th></tr>${g("raw", "Raw")}${g("psa8", "PSA 8")}${g("psa9", "PSA 9")}${g("psa10", "PSA 10")}</table>
    <div>One PSA 9 = ${c.r9 ?? "—"} raw copies · PSA 9 ÷ PSA 8 = ${c.r98 ?? "—"} · PSA 10 ÷ PSA 9 = ${c.r109 ?? "—"}. Set peers' raw gap: this card's raw is ${c.raw_gap}× cheaper than its set's usual raw-to-graded ratio (guide values, ${c.peers} cards).${c.gem != null ? ` Gem rate ${(c.gem * 100).toFixed(1)}%.` : ""}</div>
    <div class="links"><a href="${ebaySold(c.title + " " + c.set.replace(/^pokemon_/, "").replace(/_/g, " "))}" target="_blank" rel="noopener">eBay sold</a><a href="${pcUrl(c.path)}" target="_blank" rel="noopener">PriceCharting</a></div></div>`;
}
// big sales (movers.json big / ended): every $2,500+ sale in a week from eBay, Fanatics, Goldin, Heritage, plus big eBay
// PSA 10 auctions that ended since the last 2-hourly check (the user, 2026-12-27)
const VENUE_CLS = { eBay: "raw", Fanatics: "psa9", Goldin: "buyout", Heritage: "psa8" };
const GRADE_LBL = { psa10: "PSA 10", psa9: "PSA 9", raw: "Raw" };
function bigSales(d) {
  const ended = (d.ended || []).map((a) => `<li><img loading="lazy" src="${esc(a.img)}" alt="">
      <div><div class="t">${badge("hot", "Auction ended")}${badge("raw", "eBay")}${esc(a.name)}</div><div class="s">${esc(a.set || a.title)}</div>
        <div class="s">Last bid seen ${usd(a.price)} · ${a.bids} bids · ended ${fmtDay(a.ended)}${a.ref ? ` · ${a.ratio}× its PSA 10 sales (${usd(a.ref)})` : ""}. The final bid can be higher.</div>
        <div class="links" style="display:flex;gap:6px;margin-top:4px"><a href="${esc(a.url)}" target="_blank" rel="noopener">Auction</a></div></div>
      <div class="p"><b>${usd(a.price)}</b><small>PSA 10</small></div></li>`);
  const big = (d.big || []).map((b) => `<li><img loading="lazy" src="${esc(thumb(b.img))}" alt="">
      <div><div class="t">${badge(VENUE_CLS[b.venue] || "raw", b.venue)}${b.check ? badge(b.check === "check by hand" ? "wait" : "psa8", b.check) : ""}${esc(b.name)}</div>
        <div class="s">${esc(b.set)} · ${GRADE_LBL[b.grade] || b.grade} · sold ${fmtDay(b.on)}${b.how && b.how !== "sale" ? ` (${esc(b.how)})` : ""}</div>
        <div class="s">${b.ref ? `${b.ratio}× its other ${GRADE_LBL[b.grade] || ""} sales (median ${usd(b.ref)}, ${b.ref_n} in 90 days)` : "Few other sales to compare"}</div>
        <div class="s ex">${esc(b.title)}</div>
        <div class="links" style="display:flex;gap:6px;margin-top:4px"><a href="${esc(b.url)}" target="_blank" rel="noopener">PriceCharting</a></div></div>
      <div class="p"><b>${usd(b.price)}</b><small>${GRADE_LBL[b.grade] || ""}</small></div></li>`);
  const head = `<li class="day">Sales of ${usd(d.big_min)}+ in the last ${d.big_days} days, newest first. Auction-house sales (Fanatics, Goldin, Heritage) come through PriceCharting, usually a few days after the sale. Big eBay PSA 10 auctions show here within 2 hours of ending. "Check by hand": the price is far from the card's other sales, so it may be a different card or a bad record.</li>`;
  return { n: ended.length + big.length, html: head + (ended.length ? `<li class="day">Auctions just ended</li>` + ended.join("") : "") + `<li class="day">Sales</li>` + (big.join("") || `<li class="empty">No big sales this week.</li>`) };
}
async function renderSignals() {
  $("#signals-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === sigState.mode);
    b.onclick = () => { sigState.mode = b.dataset.m; sigState.k = "all"; sigState.open = null; renderSignals(); }; });
  $("#signals-help").textContent = HELP[sigState.mode];
  const list = $("#signals-list"), chipsEl = $("#signals-chips");
  let html = "", chipsList = [], n = 0, when = "";
  if (sigState.mode === "price" || sigState.mode === "record") {
    const d = await loadJson("signals.json");
    if (!d) { list.innerHTML = `<li class="empty">Couldn't load signals.</li>`; return; }
    when = d.today;
    if (sigState.mode === "price") {
      chipsList = [["all", "All"], ["raw", "Raw flips"], ["psa9", "PSA 9 lag"]];
      const rows = d.signals.filter((r) => sigState.k === "all" || r.signal === sigState.k); n = rows.length;
      html = rows.map((r) => { const lag = r[r.signal], key = r.id + "|" + r.signal, open = sigState.open === key;
        return `<li data-key="${esc(key)}"><img loading="lazy" src="${esc(thumb(r.img))}" alt="">
          <div><div class="t">${badge(...SIG_TYPES[r.signal])}${esc(r.name)}</div><div class="s">${esc(r.set)}${r.mine ? " · Watch" : ""}</div>
            <div class="s">PSA 10 <span class="${cls(r.psa10.move)}">${pct(r.psa10.move)}</span> · ${r.signal === "raw" ? "raw" : "PSA 9"} ${usd(lag.now)} <span class="${cls(lag.move)}">${pct(lag.move)}</span></div></div>
          <div class="p"><b>${r.signal === "raw" ? usd(r.raw.now) : usd(r.psa9.now)}</b><small>${r.signal === "raw" ? "raw now" : "PSA 9 now"}</small></div>${open ? priceDetail(r) : ""}</li>`; }).join("") || `<li class="empty">No price signals today. They need 4+ clean PSA 10 sales in 30 days, so thin cards stay off.</li>`;
    } else {
      const R = d.record || { signals: [] }, rows = R.signals; n = rows.length;
      const sum = [30, 90, 180].map((x) => { const s = R["d" + x] || {}; return `${x} days: ${s.n ? `${s.hits}/${s.n} hit, median ${pct(s.median)}` : "none yet"}`; }).join(" · ");
      const sc = await loadJson("signal_record.json"), T = sc && sc.days.at(-1);
      const pc0 = (v) => v === "" || v == null ? "—" : Math.round(v * 100) + "%";
      const card = T ? (+T.card_aged ? `Card signals so far (${sc.min_age}+ days old): ${T.card_hits}/${T.card_aged} up 10%+, median ${pct(+T.card_median)}.` : `Card signals: ${T.card_n} logged, none 7 days old yet.`) : "";
      const seal = T && +T.buy_7_n ? `Sealed Lab BUY calls, 7 days later: ${pc0(T.buy_7_hit)} rose, avg ${pct(+T.buy_7_avg)} (${T.buy_7_n} calls) vs every product ${pc0(T.all_7_hit)} rose, avg ${pct(+T.all_7_avg)}.` : "";
      const trend = sc ? sc.days.slice(-14).map((r) => `${r.date.slice(5)}: cards ${r.card_aged ? r.card_hits + "/" + r.card_aged : "—"} · BUY 7d ${pc0(r.buy_7_hit)}`).reverse().join("<br>") : "";
      html = (T ? `<li class="scorecard"><b>Scored daily at 6 PM (${fmtDay(T.date)})</b><br>${esc(card)}${seal ? "<br>" + esc(seal) : ""}<details><summary>Last 14 days</summary><span class="ex">${trend}</span></details></li>` : "")
        + `<li class="scorecard">${esc(sum)}</li>` + rows.map((e) => { const mv = e.lag_now && e.lag_at ? e.lag_now / e.lag_at - 1 : null;
        const done = [30, 90, 180].filter((x) => e["d" + x] !== undefined && e["d" + x] !== "");
        const st = done.length ? (+e["d" + done.at(-1)] >= R.hit ? ["hit", "Hit"] : ["miss", "Miss"]) : ["wait", "Open"];
        return `<li data-id="${esc(e.id)}"><div></div><div><div class="t">${badge(...st)}${badge(...SIG_TYPES[e.signal])}${esc(e.name)}</div>
          <div class="s">Fired ${fmtDay(e.fired)} at ${usd(+e.lag_at)} · now ${usd(+e.lag_now)}${done.map((x) => ` · ${x}d ${pct(+e["d" + x])}`).join("")}</div></div>
          <div class="p"><b class="${cls(mv)}">${pct(mv)}</b><small>since fired</small></div></li>`; }).join("");
    }
  } else if (sigState.mode === "movers") {
    const d = await loadJson("movers.json");
    if (!d) { list.innerHTML = `<li class="empty">Couldn't load movers.</li>`; return; }
    when = d.at.slice(0, 10);
    chipsList = [["all", "All"], ["big", "Big sales"], ["hot auction", "Hot auctions"], ["record sale", "Record sales"], ["check by hand", "Check by hand"]];
    if (sigState.k === "big") { const r = bigSales(d); html = r.html; n = r.n; }
    const rows = sigState.k === "big" ? [] : d.events.filter((e) => sigState.k === "all" || e.kind === sigState.k); if (sigState.k !== "big") n = rows.length;
    const K = { "hot auction": ["hot", "Hot auction"], "record sale": ["rec", "Record sale"], "check by hand": ["wait", "Check by hand"] };
    const left = (s) => { const h = (new Date(s) - Date.now()) / 36e5; return h <= 0 ? "ended" : h < 24 ? `ends in ${Math.floor(h)}h ${Math.round(h % 1 * 60)}m` : `ends ${fmtDay(s)}`; };
    html = rows.map((e) => `<li><img loading="lazy" src="${esc(thumb(e.img))}" alt="">
        <div><div class="t">${badge(...K[e.kind])}${esc(e.name)}</div><div class="s">${esc(e.set)}</div>
          <div class="s">PSA 10 ${e.kind === "record sale" || e.on ? `sold ${usd(e.price)} ${e.on ? fmtDay(e.on) : ""}` : `bid ${usd(e.price)} · ${e.bids} bids · ${left(e.ends)}`} vs ${usd(e.ref10)} (${e.ratio.toFixed(2)}×)</div>
          <div class="s">PSA 9 ${e.psa9 ? `${usd(e.psa9)} (${e.psa9_n} sales in 90d)` : "no recent sales"}</div>
          <div class="links" style="display:flex;gap:6px;margin-top:4px"><a href="${esc(e.url)}" target="_blank" rel="noopener">${e.item ? "Auction" : "PriceCharting"}</a><a href="${esc(e.psa9_url)}" target="_blank" rel="noopener">PSA 9 on eBay</a></div></div>
        <div class="p"><b>${e.psa9 ? usd(e.psa9) : "—"}</b><small>PSA 9</small></div></li>`).join("") || (sigState.k === "big" ? html : `<li class="empty">No movers right now.</li>`);
  } else {
    const d = await loadJson("deep_scan.json");
    if (!d) { list.innerHTML = `<li class="empty">Couldn't load the grade gaps.</li>`; return; }
    when = d.today;
    chipsList = [["all", "All"], ["raw", "Raw gap"], ["psa8", "PSA 8 gap"], ["psa9", "PSA 9 gap"]];
    const rows = d.cards.map((c) => ({ c, kinds: Object.keys(GAP).filter((k) => GAP[k](c)) })).filter((x) => x.kinds.length && (sigState.k === "all" || x.kinds.includes(sigState.k)))
      .sort((a, b) => (b.c.real.psa9.now || 0) - (a.c.real.psa9.now || 0)); n = rows.length;
    html = rows.map(({ c, kinds }) => { const open = sigState.open === c.path;
      return `<li data-key="${esc(c.path)}"><img loading="lazy" src="${esc(thumb(c.img))}" alt="">
        <div><div class="t">${kinds.map((k) => badge(k, { raw: "Raw gap", psa8: "PSA 8 gap", psa9: "PSA 9 gap" }[k])).join("")}${esc(c.title)}</div>
          <div class="s">${esc(c.set.replace(/^pokemon_/, "").replace(/_/g, " "))}${c.gem != null ? ` · gem ${(c.gem * 100).toFixed(1)}%` : ""}</div>
          <div class="s">Raw ${usd(c.real.raw.now)} · PSA 8 ${usd(c.real.psa8.now)} · PSA 9 ${usd(c.real.psa9.now)} · PSA 10 ${usd(c.real.psa10.now)}</div></div>
        <div class="p"><b>${usd(c.real.raw.now)}</b><small>raw</small></div>${open ? gapDetail(c) : ""}</li>`; }).join("") || `<li class="empty">No grade gaps match.</li>`;
  }
  $("#signals-count").textContent = `${n} ${sigState.mode === "record" ? "logged" : "signals"}${when ? " · " + fmtDay(when) : ""}`;
  chipsEl.innerHTML = chipsList.map(([k, nm]) => `<button data-k="${k}" class="${k === sigState.k ? "on" : ""}">${nm}</button>`).join("");
  chipsEl.querySelectorAll("button").forEach((b) => b.onclick = () => { sigState.k = b.dataset.k; renderSignals(); });
  list.innerHTML = html;
  list.querySelectorAll("li[data-key]").forEach((li) => li.onclick = (e) => {
    const o = e.target.closest("[data-open]"); if (o) { e.preventDefault(); openCard(o.dataset.open); return; }
    if (e.target.closest(".sig-detail")) return;
    sigState.open = sigState.open === li.dataset.key ? null : li.dataset.key; renderSignals(); });
  list.querySelectorAll("li[data-id]").forEach((li) => li.onclick = () => openCard(li.dataset.id));
}
const actState = { mode: "tcg", open: null, help: null };
function arbDetail(c) {
  const sale = (x) => `<li>${fmtDay(x.sold_on)} · <b>${usd(x.price)}</b> ${x.how && x.how !== "sale" ? `<span class="ex">(${esc(x.how)})</span>` : ""} <span class="ex">${esc(x.title)}</span></li>`;
  const nm = (x) => `<li><b>${usd(x.price)}</b> + ${usd(x.ship)} shipping = ${usd(x.total)} · ${esc(x.seller)}${x.qty > 1 ? ` (${x.qty} in stock)` : ""}</li>`;
  return `<div class="sig-detail">
    <div><b>Cheapest Near Mint on TCGplayer</b> (${esc(c.printing)})<ul class="ex" style="margin:4px 0 0;padding-left:18px">${c.nm.map(nm).join("")}</ul></div>
    <div><b>Latest eBay raw sales</b> (any condition; median of the newest 7 = ${usd(c.ebay)}, lowest ${usd(c.ebay_floor)})<ul class="ex" style="margin:4px 0 0;padding-left:18px">${c.sales.map(sale).join("")}</ul></div>
    <div>Resold on eBay at ${usd(c.ebay)}: about ${usd(c.net)} after fees and shipping, so <b class="${cls(c.profit)}">${usd(c.profit)}</b> on a ${usd(c.buy)} buy. At a con you keep the full price. TCGplayer's own market price: ${usd(c.tcg_market)}.${c.lone ? " Only one copy is this cheap; the next costs " + usd(c.nm[1].total) + ". It may be mispriced, mislabeled, or gone soon." : ""}</div>
    <div class="links"><a href="${esc(c.tcg_url)}" target="_blank" rel="noopener">TCGplayer</a><a href="${ebaySold(c.name.replace(/[\[\]#]/g, "") + " " + c.set)}" target="_blank" rel="noopener">eBay sold</a><a href="${pcUrl(c.path)}" target="_blank" rel="noopener">PriceCharting</a></div></div>`;
}
async function renderArb() {
  const d = await loadJson("raw_arb.json"), list = $("#activity-list");
  if (!d) { list.innerHTML = `<li class="empty">Couldn't load the TCG vs eBay scan.</li>`; return; }
  $("#activity-help").textContent = `Raw cards where the cheapest Near Mint English copy on TCGplayer, shipping included, is ${Math.round(d.gap * 100)}%+ under the median of the newest 7 eBay raw sales (${d.min_sales}+ clean eBay sales in ${d.days} days; no graded, lots, sealed promos, foreign or reverse copies). eBay raw sales mix conditions, so check the photos in the sold listings. Profit assumes a resale on eBay (${(d.ebay_fee * 100).toFixed(2)}% fee + $0.40 + $${d.ship_out} shipping); at a con you keep the full price. Checked on TCGplayer: the ${d.checked} widest gaps of ${d.candidates}.`;
  $("#activity-count").textContent = `${d.cards.length} buys · ${fmtDay(d.today)}`;
  list.innerHTML = d.cards.map((c) => { const open = actState.open === c.path;
    return `<li data-key="${esc(c.path)}"><img loading="lazy" src="${esc(c.img)}" alt="">
      <div><div class="t">${badge("raw", Math.round(c.gap * 100) + "% under eBay")}${c.lone ? badge("wait", "1 cheap copy") : ""}${esc(c.name)}</div><div class="s">${esc(c.set)} · ${esc(c.printing)}</div>
        <div class="s">TCGplayer NM ${usd(c.buy)} shipped · eBay raw ${usd(c.ebay)} (${c.ebay_n} sales in ${d.days} days) · eBay resale <span class="${cls(c.profit)}">${usd(c.profit)}</span></div></div>
      <div class="p"><b>${usd(c.buy)}</b><small>NM shipped</small></div>${open ? arbDetail(c) : ""}</li>`; }).join("")
    || `<li class="empty">No Near Mint copies ${Math.round(d.gap * 100)}%+ under eBay today.</li>`;
  list.querySelectorAll("li[data-key]").forEach((li) => li.onclick = (e) => {
    if (e.target.closest(".sig-detail")) return;
    actState.open = actState.open === li.dataset.key ? null : li.dataset.key; renderArb(); });
}
async function renderActivity() {
  $("#activity-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === actState.mode);
    b.onclick = () => { actState.mode = b.dataset.m; actState.open = null; renderActivity(); }; });
  if (actState.help === null) actState.help = $("#activity-help").innerHTML;
  if (actState.mode === "arb") return renderArb();
  $("#activity-help").innerHTML = actState.help;
  const d = await loadJson("tcg_activity.json");
  if (!d) { $("#activity-list").innerHTML = `<li class="empty">Couldn't load TCGplayer activity.</li>`; return; }
  $("#activity-count").textContent = `${d.cards.length} flagged · ${d.checked} checked on TCGplayer · ${fmtDay(d.today)}`;
  const label = { buyout: "Buyout", run: "Run", volume: "Volume spike" };
  $("#activity-list").innerHTML = d.cards.map((c) => `<li><img loading="lazy" src="${esc(c.img)}" alt="">
    <div><div class="t">${c.kinds.map((k) => badge(k, label[k])).join("")}${esc(c.name)}</div><div class="s">${esc(c.set)}${c.sub ? " · " + esc(c.sub) : ""}</div>
      <div class="s">Market ${usd(c.market)}${c.market_then ? ` (${pct(c.mkt_move)} since ${fmtDay(c.since)})` : ""} · lowest listing ${usd(c.low)}${c.low_then ? ` (${pct(c.low_move)})` : ""}
      ${c.volume ? ` · sold ${c.volume.recent.join(" + ")} in the last 6 days vs ${c.volume.base} usual per 3 days` : ""}${c.supply ? ` · ${c.supply.listings} listings` : ""}</div></div>
    <div class="p"><b>${usd(c.market)}</b><small><a href="${esc(c.url)}" target="_blank" rel="noopener">TCGplayer</a></small></div></li>`).join("")
    || `<li class="empty">No unusual TCGplayer activity today. ${d.history_days < d.lookback ? `Buyout and run flags need ${d.lookback} days of daily prices; they start once ${d.lookback - d.history_days} more days are logged.` : ""} Volume spikes were checked on ${d.checked} cards.</li>`;
}

// ---------- routing ----------
function go(view) { location.hash = view === "cycle" ? "" : view; if (view === "cycle") route(); }
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  const view = h.startsWith("card=") ? "card" : h === "cards" ? "sales" : ["sales", "ecard", "jecard", "watch", "signals", "activity"].includes(h) ? h : "cycle";  // the Cards tab was folded into Sales
  state.view = view;
  document.querySelectorAll(".view").forEach((v) => v.hidden = v.id !== "view-" + view);
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view || (view === "card" && b.dataset.view === "sales")));
  if (view === "cycle") renderCycle();
  if (view === "sales") renderSales();
  if (view === "cards") renderCards();
  if (view === "ecard" || view === "jecard" || view === "watch") renderEcard(view);
  if (view === "signals") renderSignals();
  if (view === "activity") renderActivity();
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
