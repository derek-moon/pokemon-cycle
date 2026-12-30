"use strict";
const SEG_ORDER = ["vintage", "ecard", "jp", "ex", "dp", "hgss", "xysm", "swsh", "sv", "mega", "sealed", "mtg"];
const SEG_SHORT = { vintage: "Vintage", ecard: "e-Card", ex: "EX era", dp: "DP / Platinum", hgss: "HGSS", xysm: "XY / Sun & Moon", swsh: "Sword & Shield", sv: "Scarlet & Violet", mega: "Mega", jp: "Japanese e-Card", sealed: "Sealed", mtg: "Magic", watch: "Watch list" };
const TAGS = { mtg: "Magic comic cards", watch: "Crash buy list", prime: "Primes", rainbow: "Rainbow crystal", basket: "Check-in basket", mine: "My list", fullart: "Cheap full art buylist" };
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
const usd = (v) => v == null || isNaN(v) ? "—" : "$" + (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2));
// zero (after rounding) is neutral: "0%", never "+0%" / "-0%"; negatives use a real minus sign
const pct = (v, d = 0) => { if (v == null || isNaN(v)) return "—"; const s = (v * 100).toFixed(d); return +s === 0 ? (0).toFixed(d) + "%" : (v > 0 ? "+" : "−") + s.replace("-", "") + "%"; };
const cls = (v, d = 0) => v == null || isNaN(v) ? "" : +(v * 100).toFixed(d) === 0 ? "zero" : v > 0 ? "up" : "down";
const mts = (m) => { const [y, mo] = m.split("-").map(Number); return Date.UTC(y, mo - 1, 15); };
// "2026-12-27" is a day (read at noon UTC); a full timestamp ("2026-12-29T21:52:48Z") is read as is
const dts = (d) => Date.parse(String(d).length > 10 ? d : d + "T12:00:00Z");
const monthsBetween = (a, b) => { const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number); return (y2 - y1) * 12 + m2 - m1; };
const fmtMonth = (t) => { const d = new Date(t); return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) + " '" + String(d.getUTCFullYear()).slice(2); };
const fmtDay = (d) => new Date(dts(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
                set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

let D, byId = {}, charts = {};
const state = { view: "cycle", tab: "cycle", hidden: new Set(store.get("hiddenSegs", [])), range: "all", log: false, unit: store.get("unit2", "usd"), proj: store.get("proj", true),
                salesSeg: "all", cardsSeg: "all", feedShown: 80, cardsShown: 80,
                };

// ---------- shared row pattern: summary (photo · title · one meta line · number + change · chevron), tap to expand ----------
const CHEV = `<span class="chev">›</span>`;
const PH = `<div class="thumb ph"><svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 9h6M9 13h4"/></svg></div>`;
function row({ key = "", img, title, tags = "", meta = "", val = "", valCls = "", sub = "", subCls = "", det = "", rc = "", hide = false }) {
  const im = img === null ? "" : img ? `<img class="thumb" loading="lazy" src="${esc(img)}" alt="">` : PH;
  return `<li class="row ${rc}${img === null ? " noimg" : ""}${hide ? " xtra" : ""}"${key ? ` data-key="${esc(key)}"` : ""}${hide ? " hidden" : ""}>
    <div class="sum">${im}<div><div class="t">${title}</div>${tags ? `<div class="tags">${tags}</div>` : ""}${meta ? `<div class="m">${meta}</div>` : ""}</div>
      <div class="r">${val ? `<b class="${valCls}">${val}</b>` : ""}${sub ? `<small class="${subCls}">${sub}</small>` : ""}</div>${det ? CHEV : "<span></span>"}</div>
    ${det ? `<div class="det"><div class="det-in"><div class="det-box">${det}</div></div></div>` : ""}</li>`;
}
const ICONS = { ok: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>`,
                none: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>`,
                err: `<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.01"/></svg>` };
const empty = (line, meta = "", icon = "none") => `<li class="empty"><div class="ic">${ICONS[icon]}</div><div><b>${line}</b>${meta ? `<small>${meta}</small>` : ""}</div></li>`;
const skel = (n = 6) => Array.from({ length: n }, () => `<li class="row skel"><div class="sum"><i class="sk thumb"></i><div><i class="sk l1"></i><i class="sk l2"></i></div><i class="sk r"></i><span></span></div></li>`).join("");
const moreLi = (n, label = "Show all") => `<li class="more-li"><button class="more" data-more>${label} (${n}) ›</button></li>`;
const btn = (href, label, pri) => `<a${pri ? ` class="pri"` : ""} href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
const cardBtn = (id, label = "Full card page ›") => byId[id] ? `<a class="pri" href="#card=${encodeURIComponent(id)}" data-open="${esc(id)}">${label}</a>` : "";
const srcName = (s) => s === "t" ? "TCGplayer" : "eBay";
// a sale's own eBay listing (eBay keeps sold listings up about 90 days)
const saleUrl = (sid) => sid ? "https://www.ebay.com/itm/" + sid : "";
function miniSales(c, n = 5) {
  return `<ul class="mini-sales">${c.sales.slice(0, n).map(([d, p, src, flag, sid]) => `<li>${sid ? `<a href="${esc(saleUrl(sid))}" target="_blank" rel="noopener">` : ""}
    <span>${fmtDay(d)}, ${d.slice(0, 4)} · ${srcName(src)}${flag ? " · flagged" : ""}${sid ? " · listing ›" : ""}</span><b>${usd(p)}</b>${sid ? "</a>" : ""}</li>`).join("") || `<li><span>No sales recorded yet.</span></li>`}</ul>`;
}
// the expand for any card row: price stats, last 5 sales, links
function cardDet(c, first = "") {
  return `<div class="kv">${first}
      <div><small>Now (median)</small><b>${usd(c.now)}</b></div>
      <div><small>30d vs 60 before</small><b class="${cls(c.chg30)}">${pct(c.chg30)}</b></div>
      ${first ? "" : `<div><small>Sales, 30 days</small><b>${c.n30}</b></div><div><small>Last sale</small><b>${c.last_sale ? fmtDay(c.last_sale) : "—"}</b></div>`}</div>
    <div><div class="caps">Last 5 sales</div>${miniSales(c)}</div>
    <div class="btns">${btn(c.ebay, "eBay sold")}${cardBtn(c.id)}</div>`;
}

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
      if (x1 - x0 > 80) { c.fillStyle = css("--ink-3"); c.fillText(b.label, x0 + 4, a.top + 12); }
    }
    const t = x.getPixelForValue(dts(PEAK));
    if (t > a.left && t < a.right) { c.strokeStyle = css("--ink-3"); c.setLineDash([2, 3]); c.beginPath(); c.moveTo(t, a.top); c.lineTo(t, a.bottom); c.stroke();
      c.fillStyle = css("--ink-3"); c.fillText("peak", t + 3, a.bottom - 4); }
    c.restore();
  },
};
function baseOptions({ log = false, money = false, min } = {}) {
  const grid = css("--line"), ink = css("--ink-3");
  return {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "nearest", intersect: false },
    plugins: { legend: { display: false }, tooltip: { callbacks: {
      title: (it) => it.length ? (it[0].raw.d ? fmtDay(it[0].raw.d) : fmtMonth(it[0].parsed.x)) : "",
      label: (it) => `${it.dataset.label}: ${money ? usd(it.parsed.y) : it.parsed.y.toFixed(2) + "×"}${it.raw.flag ? " (flagged)" : ""}`,
      filter: (it) => !(it.dataset.proj && it.dataIndex === 0),
    } } },
    scales: {
      x: { type: "linear", min, grid: { color: grid }, border: { display: false }, ticks: { color: ink, maxTicksLimit: 5, maxRotation: 0, font: { size: 11 }, callback: (v) => fmtMonth(v) } },
      y: { type: "linear", grid: { color: grid }, border: { display: false },
           ticks: { color: ink, maxTicksLimit: 6, font: { size: 11 }, callback: (v) => money ? usd(v) : (+v).toFixed(v < 1 ? 2 : 1) + "×" } },
    },
  };
}
function draw(key, canvas, config) {
  charts[key]?.destroy();
  charts[key] = new Chart(canvas, config);
}
const setHead = (id, html) => { const el = $("#" + id); if (el) el.innerHTML = html; };
const kvTile = (label, v, sub, d = 0) => `<div><small>${label}</small><b class="${cls(v, d)}">${pct(v, d)}</b>${sub ? `<em>${sub}</em>` : ""}</div>`;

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
  const gs = g1 && g0 ? g1 / g0 - 1 : null;
  $("#short-stats").innerHTML = kvTile("Searches, 30d vs 30 before", gs, "", 1) +
    kvTile("Sale prices, last 30d", p1, p0 != null ? `30 before ${pct(p0, 1)}` : "", 1);
  setHead("short-head", `searches <span class="${cls(gs, 1)}">${pct(gs, 1)}</span>`);
  const end = Math.max(dts(g.length ? g[g.length - 1][0] : D.today), rows.length ? dts(rows[rows.length - 1][0]) : 0);
  const min = days ? end - days * 864e5 : dts("2026-08-01");
  const dayAxis = (o) => { o.scales.x.min = min; o.scales.x.max = end; o.scales.x.ticks.callback = (v) => fmtDay(isoDay(v));
    o.scales.x.ticks.stepSize = Math.ceil((end - min) / 864e5 / 4) * 864e5; o.scales.x.ticks.maxRotation = 0; return o; };
  const go = dayAxis(baseOptions()); go.scales.y.ticks.callback = (v) => v; go.plugins.tooltip.callbacks.label = (it) => `${it.dataset.label}: ${Math.round(it.parsed.y)}`;
  const inWin = (d) => dts(d) >= min - 864e5;
  draw("gday", $("#chart-gday"), { type: "line", options: go, data: { datasets: [
    { label: "7-day avg", data: g.map((r, i) => ({ x: dts(r[0]), y: gRoll[i], d: r[0] })).filter((p) => inWin(p.d)), borderColor: css("--accent"), borderWidth: 2.6, pointRadius: 0, tension: 0.3 },
    { label: "searches", data: g.map((r) => ({ x: dts(r[0]), y: r[1], d: r[0] })).filter((p) => inWin(p.d)), borderColor: css("--ink-3"), borderWidth: 1, pointRadius: days && days <= 30 ? 2 : 0, tension: 0.2 }] } });
  const so = dayAxis(baseOptions());
  so.scales.y.ticks.callback = (v) => pct(v); so.scales.y.grid = { color: (c) => c.tick.value === 0 ? css("--ink-3") : css("--line") };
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
  const v4 = prev4 ? last4 / prev4 - 1 : null;
  $("#vol-stats").innerHTML = kvTile("Last 4 weeks vs 4 before", v4, `${last4} vs ${prev4} sales`) +
    kvTile("Last full week vs peak", peak ? full[full.length - 1] / peak - 1 : null, `${full[full.length - 1]} vs ${peak} (wk of ${fmtDay(peakAt)})`);
  setHead("vol-head", `<span class="${cls(v4)}">${pct(v4)}</span> vs 4 wks`);
  $("#vol-hint").textContent = `${s.cards} cards`;
  $("#vol-note").textContent = `PSA 10 sales per week (eBay, via PriceCharting), counting only the ${s.cards} cards with full sale history back to ${fmtDay(V.weeks[0])}, so every week compares the same cards. Faded bar = this week so far (${V.days_in_last} of 7 days; pace ≈ ${pace}). Newest days fill in over a day or two.`;
  const col = segColor(seg === "all" ? "accent" : seg);
  const o = baseOptions(); o.scales.x = { type: "category", grid: { display: false }, border: { display: false }, ticks: { color: css("--ink-3"), font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: function (v) { return fmtDay(V.weeks[v]); } } };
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
  $("#vb-stats").innerHTML = kvTile("Now vs summer", now / 100 - 1, `wk of ${fmtDay(V.weeks[nowI])}`) +
    kvTile("Now vs peak", now / peak - 1, `peak ${pct(peak / 100 - 1)} wk of ${fmtDay(V.weeks[peakI])}`);
  setHead("vb-head", `<span class="${cls(now / 100 - 1)}">${pct(now / 100 - 1)}</span> vs summer`);
  $("#vb-hint").textContent = `${s.cards} cards`;
  $("#vb-note").textContent = `Each PSA 10 sale divided by that card's own median sale in Jun–Aug 2026, weekly median (100 = summer price). Doesn't reset after a drop, so it shows how much of the run is left. Cards with 2+ summer sales; newest week is partial.`;
  const col = segColor(seg === "all" ? "accent" : seg), ink = css("--ink-3"), grid = css("--line");
  draw("vb", $("#chart-vb"), { type: "line", data: { labels: V.weeks, datasets: [
    { label: "vs summer", data: vals, borderColor: col, backgroundColor: col + "22", fill: true, borderWidth: 2.4, pointRadius: 2, tension: 0.3, spanGaps: true },
    { label: "summer", data: V.weeks.map(() => 100), borderColor: ink, borderDash: [4, 4], borderWidth: 1, pointRadius: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => "week of " + fmtDay(V.weeks[it[0].dataIndex]),
        label: (it) => it.datasetIndex ? "" : `${Math.round(it.parsed.y)} (${pct(it.parsed.y / 100 - 1)} vs summer) · ${s.n[it.dataIndex]} sales` } } },
      scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: ink, font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: (v) => fmtDay(V.weeks[v]) } },
        y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: { size: 11 }, callback: (v) => v } } } } });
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
  // verdict: the median era's 30-day change
  const recent = segs.map((k) => D.segments[k].chg30).filter((v) => v != null);
  const mid = recent.length ? [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)] : null;
  const mood = mid == null ? "Not enough sales" : mid > 0.08 ? "Running hot" : mid > 0.02 ? "Rising" : mid > -0.02 ? "Flat" : mid > -0.08 ? "Cooling" : "Falling";
  const mults = segs.filter((k) => D.segments[k].cycle.peak).map((k) => D.segments[k].cycle.now / D.segments[k].cycle.peak);
  const falling = recent.filter((v) => v < -0.005).length;
  $("#verdict").innerHTML = `<div class="caps">Market now</div>
    <div class="big">${mood}<span class="chg ${cls(mid, 1)}">${pct(mid, 1)}</span></div>
    <div class="meta">The median era's real PSA 10 sales, last 30 days vs the 60 before · updated ${new Date(D.updated).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
    <div class="kv"><div><small>Eras falling</small><b>${falling} of ${recent.length}</b></div>
      <div><small>Median vs 2021 peak</small><b>${mults.length ? med(mults).toFixed(1) + "×" : "—"}</b></div>
      <div><small>Cards tracked</small><b>${D.cards.length.toLocaleString()}</b></div>
      <div><small>Sales, 30 days</small><b>${D.cards.reduce((n, c) => n + (c.n30 || 0), 0).toLocaleString()}</b></div></div>`;
  // segment cards: name, big multiple, 30d change; tap for the rest
  $("#seg-grid").innerHTML = segs.map((k) => {
    const s = D.segments[k], c = s.cycle;
    const big = c.peak ? (c.now / c.peak).toFixed(2) + "×" : pct(c.chg12m);
    const atHigh = c.now / c.ath > 0.98;
    return `<div class="seg" style="--c:${segColor(k)}" data-seg="${k}">
      <div class="name"><i class="era"></i><span>${SEG_SHORT[k]}</span></div>
      <div class="val">${big}<small>${c.peak ? "vs '21" : "12 mo"}</small></div>
      <div class="chg"><span class="${cls(s.chg30, 1)}">${pct(s.chg30, 1)}</span> <span class="zero" style="font-weight:500">30d</span></div>
      <div class="seg-more"><div class="kv">
        <div><small>From high</small><b class="${atHigh ? "" : cls(c.now / c.ath - 1)}">${atHigh ? "At high" : pct(c.now / c.ath - 1)}</b><em>${atHigh ? fmtMonth(mts(c.ath_month)) : monthsBetween(c.ath_month, c.now_month) + " mo since " + fmtMonth(mts(c.ath_month))}</em></div>
        <div><small>3 mo guide</small><b class="${cls(c.chg3m)}">${pct(c.chg3m)}</b></div>
        <div><small>Cards</small><b>${s.cards}</b></div>
        <div><small>Typical card</small><b>${usd(s.median_now)}</b></div></div>
        <div class="btns" style="margin-top:12px"><button data-sales="${k}">${SEG_SHORT[k]} sales ›</button></div><p class="meta" style="margin:10px 0 0">${c.peak ? `${(c.now / c.peak).toFixed(2)}× its 2021 peak` : `${pct(c.chg12m)} over 12 months (no 2021 history)`}</p></div>
    </div>`;
  }).join("");
  document.querySelectorAll(".seg").forEach((el) => el.onclick = (e) => {
    const b = e.target.closest("[data-sales]");
    if (b) { state.salesSeg = b.dataset.sales; go("sales"); return; }
    if (el.classList.contains("open") && !e.target.closest(".name, .val, .chg")) return;
    const was = el.classList.contains("open");
    document.querySelectorAll(".seg.open").forEach((x) => x.classList.remove("open"));
    el.classList.toggle("open", !was);
  });
  // movers: top 3 up and down, Show all for the rest
  const mv = D.cards.filter((c) => c.chg30 != null && c.n30 >= 3).sort((a, b) => b.chg30 - a.chg30);
  const li = (c, i) => row({ key: c.id, img: thumb(c.img), title: esc(c.name), meta: `${esc(c.set)} · ${c.n30} sales`,
    val: usd(c.now), sub: pct(c.chg30), subCls: cls(c.chg30), det: cardDet(c), hide: i >= 3 });
  const up = mv.slice(0, 6), down = mv.length > 6 ? mv.slice(-6).reverse() : [];
  const grp = (label, rows) => `<li class="group${label === "Down" ? " xtra-keep" : ""}"><span class="caps">${label}</span></li>` + (rows.map(li).join("") || empty("Not enough sales", "Cards need 3+ sales in 30 days."));
  const extra = Math.max(0, up.length - 3) + Math.max(0, down.length - 3);
  $("#movers-list").innerHTML = grp("Up", up) + grp("Down", down) + (extra ? moreLi(up.length + down.length) : "");
  // legend
  $("#legend-cycle").innerHTML = segs.map((k) => `<button style="--c:${segColor(k)}" data-seg="${k}" class="${state.hidden.has(k) ? "off" : ""}"><i class="era"></i>${SEG_SHORT[k]}${D.segments[k].cycle.peak ? "" : " ¹"}</button>`).join("");
  document.querySelectorAll("#legend-cycle button").forEach((b) => b.onclick = () => {
    const k = b.dataset.seg; state.hidden.has(k) ? state.hidden.delete(k) : state.hidden.add(k);
    store.set("hiddenSegs", [...state.hidden]); renderCycle();
  });
  setHead("cycle-head", mults.length ? `median ${med(mults).toFixed(1)}× '21 peak` : "");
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
  opt.scales.y.title = { display: true, text: state.unit === "usd" ? "typical PSA 10 ($)" : "× 2021 peak (¹ × launch)", color: css("--ink-3"), font: { size: 11 } };
  draw("cycle", $("#chart-cycle"), { type: "line", data: { datasets: ds }, options: opt, plugins: [bearBand] });
  renderShort(segs);
  renderVolume();
  renderVsBase();
  // long view (Google Trends back to 2016)
  if (D.trends?.length) {
    const to = baseOptions({ min: mts(D.trends[0][0]) }); to.scales.y.ticks.callback = (v) => v; to.plugins.tooltip.callbacks.label = (it) => `searches: ${it.parsed.y}`;
    draw("trends", $("#chart-trends"), { type: "line", data: { datasets: [{ label: "Searches", data: D.trends.map(([m, v]) => ({ x: mts(m), y: v })),
      borderColor: css("--accent"), backgroundColor: css("--accent"), borderWidth: 2, pointRadius: 0, tension: 0.25 }] }, options: to, plugins: [bearBand] });
    setHead("trends-head", `now ${D.trends.at(-1)[1]} / 100`);
  }
  // real sales index
  const sds = segs.filter((k) => !state.hidden.has(k) && D.segments[k].sales.length > 1).map((k) => {
    const s = D.segments[k].sales; const b = s[0][1];
    return { label: SEG_SHORT[k], data: s.map(([m, v]) => ({ x: mts(m), y: v / b })), borderColor: segColor(k), backgroundColor: segColor(k), borderWidth: 2, pointRadius: 2, tension: 0.2 };
  });
  const so = baseOptions({ log: state.log }); so.scales.y.title = { display: true, text: "× first month", color: css("--ink-3"), font: { size: 11 } };
  draw("sales", $("#chart-sales"), { type: "line", data: { datasets: sds }, options: so });
  setHead("sales-head", `${sds.length} eras · monthly`);
  // last cycle (2021 peak -> low -> drop), then this cycle's peak (assumed in, per the user) and how far below it each era is now
  const drops = segs.map((k) => D.segments[k].cycle.drawdown).filter((v) => v != null);
  setHead("table-head", drops.length ? `median drop <span class="${cls(med(drops))}">${pct(med(drops))}</span>` : "");
  $("#cycle-table").innerHTML = segs.map((k) => { const c = D.segments[k].cycle, off = c.ath ? c.now / c.ath - 1 : null;
    return row({ img: null, rc: "wrap", title: `<i class="era" style="--c:${segColor(k)}"></i> ${SEG_SHORT[k]}`,
      meta: c.peak_month ? `2021 peak ${fmtMonth(mts(c.peak_month))} → low ${c.low_month ? fmtMonth(mts(c.low_month)) : "—"} · new peak ${c.ath_month ? fmtMonth(mts(c.ath_month)) : "—"}` : `new peak ${c.ath_month ? fmtMonth(mts(c.ath_month)) : "—"} · no 2021 history`,
      val: c.drawdown == null ? "—" : pct(c.drawdown), valCls: cls(c.drawdown), sub: off == null ? "—" : off > -0.005 ? "at peak now" : pct(off) + " now", subCls: off != null && off < -0.005 ? "down" : "" }); }).join("");
}

// ---------- sales feed ----------
function chips(el, current, onPick, withTags = true) {
  const present = new Set(D.cards.flatMap((c) => c.tags));
  const opts = [["all", "All"], ...SEG_ORDER.filter((k) => D.segments[k]).map((k) => [k, SEG_SHORT[k]]),
                ...(withTags ? Object.entries(TAGS).filter(([k]) => present.has(k)) : [])];
  el.innerHTML = opts.map(([k, n]) => `<button data-k="${k}" class="${k === current ? "on" : ""}">${n}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.onclick = () => onPick(b.dataset.k));
  el.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
const matches = (c, k) => k === "all" || c.segment === k || c.tags.includes(k);
const dayLi = (d, extra = "") => `<li class="day caps">${fmtDay(d)}${extra}</li>`;
function renderSales() {
  chips($("#chips-sales"), state.salesSeg, (k) => { state.salesSeg = k; state.feedShown = 80; renderSales(); });
  const q = $("#q-sales").value.trim().toLowerCase();
  // sealed boxes only under their own chip; the same card's sales on the same day fold into one row (averaged)
  const raw = D.feed.filter(([d, id]) => { const c = byId[id]; return c && (state.salesSeg !== "all" || c.segment !== "sealed") && matches(c, state.salesSeg) && (!q || (c.name + " " + c.set).toLowerCase().includes(q)); });
  const groups = new Map();
  for (const r of raw) { const k = r[0] + "|" + r[1]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const rows = [...groups.values()].map((g) => { const ok = g.filter((r) => !r[6]), use = ok.length ? ok : g, vs = use.map((r) => r[3]).filter((v) => v != null);
    return [g[0][0], g[0][1], avg(use.map((r) => r[2])), vs.length ? avg(vs) : null, g[0][4], g.map((r) => r[5]).join(" · "), ok.length ? 0 : 1, g[0][7], g.length]; });
  let html = "", day = "";
  for (const [d, id, price, vs, src, title, flag, sid, n] of rows.slice(0, state.feedShown)) {
    const c = byId[id];
    if (d !== day) { day = d; html += dayLi(d, d === D.today ? " · today" : ""); }
    html += row({ key: d + id, rc: flag ? "flag" : "", img: thumb(c.img), title: esc(c.name) + (n > 1 ? ` <span class="tag">×${n}</span>` : ""),
      meta: `${esc(c.set)} · ${srcName(src)}${n > 1 ? " · average" : ""}${flag ? " · flagged" : ""}`,
      val: usd(price), sub: vs == null ? "" : pct(vs), subCls: cls(vs),
      det: `<div class="kv"><div><small>${n > 1 ? `Average of ${n}` : "This sale"}</small><b>${usd(price)}</b><em>${srcName(src)}${flag ? " · flagged" : ""}</em></div>
          <div><small>vs usual</small><b class="${cls(vs)}">${pct(vs)}</b><em>vs the card's previous sales</em></div>
          <div><small>Now (median)</small><b>${usd(c.now)}</b></div><div><small>30d vs 60 before</small><b class="${cls(c.chg30)}">${pct(c.chg30)}</b></div></div>
        ${title ? `<details class="fold sub"><summary><span style="flex:1">Listing title${n > 1 ? "s (" + n + ")" : ""}</span>${CHEV}</summary><div class="fold-in"><p class="ex">${esc(title)}</p></div></details>` : ""}
        <div><div class="caps">Last 5 sales</div>${miniSales(c)}</div>
        <div class="btns">${sid ? btn(saleUrl(sid), "eBay listing") : ""}${btn(c.ebay, "eBay sold")}${cardBtn(c.id)}</div>` });
  }
  $("#feed").innerHTML = html || empty("No sales match", q ? `Nothing for "${esc(q)}". Try a shorter search.` : "Try another era.");
  if (rows.length > state.feedShown) $("#feed").insertAdjacentHTML("beforeend", `<li class="more-li"><button class="more" id="more-feed">Show more (${rows.length - state.feedShown}) ›</button></li>`);
  $("#more-feed")?.addEventListener("click", (e) => { e.stopPropagation(); state.feedShown += 120; renderSales(); });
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
    return row({ key: c.id, img: thumb(c.img), title: esc(c.name), tags: c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join(""), meta: `${esc(c.set)} · ${sub}`,
      val: usd(c.now), sub: c.chg30 == null ? "" : pct(c.chg30) + " 30d", subCls: cls(c.chg30), det: cardDet(c) });
  }).join("") || empty("No cards match");
  if (rows.length > state.cardsShown) $("#cards").insertAdjacentHTML("beforeend", `<li class="more-li"><button class="more" id="more-cards">Show more (${rows.length - state.cardsShown}) ›</button></li>`);
  $("#more-cards")?.addEventListener("click", (e) => { e.stopPropagation(); state.cardsShown += 120; renderCards(); });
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
HOLO_TABS.watch = { tag: "mine", also: "fullart", noun: "cards",  // the user's own picks (data/site_custom.csv), any era
  sets: [["all", "All"], ["fullart", "Cheap full art buylist"], ["psa10", "PSA 10"], ["psa9", "PSA 9"], ["psa8", "PSA 8"], ["Majestic Dawn", "Majestic Dawn"], ["JP Munch", "Munch"], ["other", "Other picks"]],
  match: (c, k) => k === "fullart" ? c.tags.includes("fullart") : k.startsWith("psa") ? (c.grade || "psa10") === k : k === "other" ? !c.tags.includes("fullart") && !["Majestic Dawn", "JP Munch"].includes(c.set) : c.set === k };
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
  $k("count").textContent = `${pick.length} ${cfg.noun || "holos"} · ${sales.length.toLocaleString()} sales`;
  const seg = D.segments[cfg.seg];
  $k("stats").hidden = !seg;
  $k("stats").innerHTML = seg ? `
    <div><small>Typical ${key === "sealed" ? "box" : "card"} now</small><b>${usd(seg.median_now)}</b></div>
    <div><small>vs 2021 peak</small><b>${seg.cycle.peak ? (seg.cycle.now / seg.cycle.peak).toFixed(1) + "×" : "—"}</b></div>
    <div><small>30d vs 60 before</small><b class="${cls(seg.chg30, 1)}">${pct(seg.chg30, 1)}</b></div>
    <div><small>Sales, 30 days</small><b>${n30}</b></div>` : "";
  if (seg) {
    const n = (() => { const b = seg.cycle.now / seg.median_now; const conv = ([m, v]) => ({ x: mts(m), y: v / b }); return { pts: seg.guide.map(conv), proj: (seg.projection?.path || []).map(conv) }; })();
    const ds = [{ label: "Typical card", data: n.pts, borderColor: segColor(cfg.seg), borderWidth: 2.2, pointRadius: 0, tension: 0.25 },
                { label: "Projected", proj: 1, data: n.proj, borderColor: segColor(cfg.seg), borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 }];
    draw(key, $k("chart"), { type: "line", data: { datasets: ds }, options: baseOptions({ money: true }), plugins: [bearBand] });
    setHead(key + "-head", `${usd(seg.median_now)} typical`);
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
      if (x.d !== day) { day = x.d; html += dayLi(x.d, ", " + x.d.slice(0, 4)); }
      const vs = x.mkt ? x.p / x.mkt - 1 : null;
      html += row({ rc: x.flag ? "flag" : "", img: thumb(x.c.img), title: esc(x.c.name), meta: `${esc(x.c.set)} · ${srcName(x.src)}${x.flag ? " · flagged" : ""}`,
        val: usd(x.p), sub: vs == null ? "" : pct(vs), subCls: cls(vs),
        det: `<div class="kv"><div><small>This sale</small><b>${usd(x.p)}</b><em>${fmtDay(x.d)}, ${x.d.slice(0, 4)} · ${srcName(x.src)}${x.flag ? " · flagged" : ""}</em></div>
            <div><small>vs market then</small><b class="${cls(vs)}">${pct(vs)}</b><em>${x.mkt ? "market " + usd(x.mkt) + " (median of 5 before)" : "not enough earlier sales"}</em></div>
            <div><small>Now (median)</small><b>${usd(x.c.now)}</b></div><div><small>30d vs 60 before</small><b class="${cls(x.c.chg30)}">${pct(x.c.chg30)}</b></div></div>
          <div><div class="caps">Last 5 sales</div>${miniSales(x.c)}</div>
          <div class="btns">${x.sid ? btn(saleUrl(x.sid), "eBay listing") : ""}${btn(x.c.ebay, "eBay sold")}${cardBtn(x.c.id)}</div>` });
    }
    $k("feed").innerHTML = html || empty("No sales yet", "Sales show up here a day or two after they happen.");
    if (sales.length > st.shown) $k("feed").insertAdjacentHTML("beforeend", `<li class="more-li"><button class="more" id="${key}-more">Show more (${sales.length - st.shown}) ›</button></li>`);
    $k("more")?.addEventListener("click", (e) => { e.stopPropagation(); st.shown += 200; renderEcard(key); });
  } else {
    const order = cfg.sets.map(([k]) => k);
    const grid = [...pick].sort((a, b) => order.indexOf(a.set) - order.indexOf(b.set) || holoNum(a) - holoNum(b) || a.name.length - b.name.length);
    $k("grid").innerHTML = `<ul class="list">${limitRows(grid.map((c) => row({ key: c.id, rc: c.sales.length ? "" : "flag", img: thumb(c.img),
      title: esc(c.name.replace(/ \[(?!1st).*?\]/, "").replace("[1st Edition]", "1st Ed.")),
      meta: `${esc(c.set)}${c.last_sale ? " · last sale " + fmtDay(c.last_sale) : " · no sales yet"}${key === "sealed" && c.ask?.low ? " · eBay from " + usd(c.ask.low) : ""}`,
      val: c.now ? usd(c.now) : "—", sub: c.chg30 == null ? "" : pct(c.chg30), subCls: cls(c.chg30), det: cardDet(c) })), 40) || empty("No cards in this set")}</ul>`;
  }
}

// Live eBay listings (site/live_jp.json, refreshed every 30 minutes; the 3-minute alert pass adds new ones): auctions by end time, Buy It Nows by % of market
const LIVE_FILTERS = [["auction", "Auctions"], ["deal", "Deals"], ["bin", "All Buy It Now"]];
const liveCache = {};
async function renderLive(key, cfg, st, pick) {
  const $k = (id) => $(`#${key}-${id}`);
  if (!liveCache[key] || Date.now() - liveCache[key].t > 5 * 60e3) {
    $k("live-head").textContent = "Loading live listings…"; $k("live-list").innerHTML = skel(6);
    try { const r = await fetch(cfg.live + "?v=" + Date.now(), { cache: "no-store" }); liveCache[key] = { t: Date.now(), d: await r.json() }; }
    catch (e) { $k("live-head").textContent = ""; $k("live-list").innerHTML = empty("Couldn't load live listings", "Tap Live eBay to retry.", "err"); return; }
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
  $k("live-head").innerHTML = `US eBay · checked ${mins < 1 ? "just now" : mins < 90 ? mins + " min ago" : Math.round(mins / 60) + " h ago"} · ` +
    `${all.filter((x) => x.kind === "auction").length} auctions · ${all.filter((x) => x.kind === "bin").length} Buy It Now · ` +
    `<b>${all.filter(deal).length} under ${Math.round(L.deal_share * 100)}% of market</b> ·`;
  $k("live-about").textContent = `Prices and bid counts as of ${new Date(L.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} (refreshed every 3 hours). Market = median of the card's recent PSA 10 sales. Auctions are sorted by end time, Buy It Nows by % of market. Check the photos before buying.`;
  $k("live-chips").innerHTML = [...LIVE_FILTERS, ...(mine.length || key === "jecard" ? [["mine", "Buy list PSA 10"]] : [])].map(([k, n]) => `<button data-k="${k}" class="${k === st.live ? "on" : ""}">${n}</button>`).join("");
  $k("live-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { st.live = b.dataset.k; renderLive(key, cfg, st, pick); });
  const left = (iso) => { if (!iso) return "auction"; const m = (new Date(iso) - Date.now()) / 60e3; return m < 0 ? "ended" : m < 60 ? Math.round(m) + "m left" : m < 2880 ? Math.round(m / 60) + "h left" : Math.round(m / 1440) + "d left"; };
  $k("live-list").innerHTML = rows.map((x) => {
    const auc = x.kind === "auction", shCls = auc || x.share == null ? "" : x.share <= L.deal_share ? "up" : x.share > 1.15 ? "down" : "";
    const share = x.share == null ? "—" : Math.round(x.share * 100) + "%";
    return row({ img: x.photo || thumb(x.img), title: esc(x.name),
      meta: auc ? `${x.bids} bid${x.bids === 1 ? "" : "s"} · ${esc(x.set)}` : `Buy It Now${x.offer ? " · or offer" : ""}`,
      val: usd(x.total), sub: auc ? left(x.ends) : x.share == null ? "" : share + " of mkt", subCls: shCls,
      det: `<div class="kv"><div><small>${auc ? "Current bid" : "Price"}</small><b>${usd(x.total)}</b><em>incl. ${usd(x.ship)} shipping</em></div>
          <div><small>Market</small><b>${usd(x.market)}</b><em>median of recent PSA 10 sales</em></div>
          <div><small>${auc ? "Bid" : "Price"} % of market</small><b class="${shCls}">${share}</b></div>
          <div><small>${auc ? "Ends" : "Set"}</small><b>${auc ? left(x.ends) : esc(x.set)}</b>${auc ? `<em>${x.bids} bid${x.bids === 1 ? "" : "s"} · ${esc(x.set)}</em>` : ""}</div></div>
        ${x.title ? `<p class="ex">${esc(x.title)}</p>` : ""}
        <div class="btns">${btn(x.url, "Open on eBay", true)}${byId[x.card] ? `<a href="#card=${encodeURIComponent(x.card)}" data-open="${esc(x.card)}">Full card page ›</a>` : ""}</div>` });
  }).join("") || empty(st.live === "deal" ? "No deals right now" : "Nothing live right now", st.live === "deal" ? `No Buy It Nows under ${Math.round(L.deal_share * 100)}% of market.` : "New listings are checked every 30 minutes.", "ok");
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
  if (!c) { v.innerHTML = `<button class="back" id="back">‹ Back</button><ul class="list">${empty("Card not found", "It may have left the tracked list.", "err")}</ul>`; $("#back").onclick = () => history.back(); return; }
  const cy = c.cycle || {}; const cp = cardProj(c);
  const grade = c.segment === "sealed" ? "factory sealed" : c.grade === "psa9" ? "PSA 9" : c.grade === "psa8" ? "PSA 8" : c.grade === "ungraded" ? "raw" : "PSA 10";
  const ask = c.ask;
  const at = (iso) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const saleLi = ([d, p, src, flag, sid], i) => `<li${i >= 5 ? ` class="xtra" hidden` : ""}>${sid ? `<a href="${esc(saleUrl(sid))}" target="_blank" rel="noopener">` : ""}
    <span>${fmtDay(d)}, ${d.slice(0, 4)} · ${srcName(src)}${flag ? " · flagged" : ""}${sid ? " · listing ›" : ""}</span><b${flag ? ` class="zero"` : ""}>${usd(p)}</b>${sid ? "</a>" : ""}</li>`;
  const sales = c.sales.slice(0, 40);
  v.innerHTML = `<button class="back" id="back">‹ Back</button>
    <div class="card-hero"><img src="${esc(c.img)}" alt="">
      <h1>${esc(c.name)}</h1><div class="meta">${esc(c.set)} · ${SEG_SHORT[c.segment]} · ${grade}</div>
      <div class="price">${usd(c.now)}${c.chg30 != null ? `<span class="pill ${cls(c.chg30)}">${pct(c.chg30)} 30d</span>` : ""}</div>
      <div class="last">${c.sales[0] ? `Last sale ${usd(c.sales[0][1])} · ${fmtDay(c.last_sale || c.sales[0][0])}` : "No sales yet"} · ${c.n30} sales in 30 days</div></div>
    <div class="stack">
    <details class="fold" open><summary><h2>Price</h2><span class="head-num">${vsPeak(c) ? vsPeak(c).toFixed(2) + "× '21 peak" : ""}</span>${CHEV}</summary><div class="fold-in">
      <div class="toolbar"><div class="seg-toggle" id="range-card"><button data-r="all">All</button><button data-r="36">3Y</button><button data-r="12">1Y</button><button data-r="3">3M</button></div>
        <button class="about" data-about="card-help">How to read <span class="chev"></span></button></div>
      <p class="about-body" id="card-help" hidden>Line: monthly PSA 10 guide. Dots: real sales (hollow = flagged as likely mislabel). Dashed: projected path from this card's last sale (rebuilt nightly) down to its base-case bottom (its bull-run high cut by the average of its own last-cycle drop and a typical card in its era, adjusted for today's momentum). Red dotted: bad case (how far the worst 10% fell).${cp?.note ? " " + cp.note : ""}</p>
      <div class="chart-box tall"><canvas id="chart-card"></canvas></div>
      <div class="btns" style="margin-top:14px">${btn(c.ebay, "eBay sold")}${btn(c.url, "PriceCharting")}</div></div></details>
    ${c.pop ? `<details class="fold"><summary><h2>Population</h2><span class="head-num">${c.pop.psa10.toLocaleString()} PSA 10s</span>${CHEV}</summary><div class="fold-in"><div class="kv">
      <div><small>PSA 10 pop</small><b>${c.pop.psa10.toLocaleString()}</b><em>${c.pop.psa ? (c.pop.psa10 / c.pop.psa * 100).toFixed(0) + "% of " + c.pop.psa.toLocaleString() + " graded" : "none graded yet"}</em></div>
      <div><small>PSA 9 pop</small><b>${c.pop.psa9.toLocaleString()}</b><em>census ${fmtDay(c.pop.at)}</em></div></div></div></details>` : ""}
    <details class="fold"><summary><h2>Cycle math</h2><span class="head-num">${cp ? "bottom " + usd(cp.base) : pct(cy.chg12m) + " 12 mo"}</span>${CHEV}</summary><div class="fold-in"><div class="kv">
      <div><small>2021 peak (guide)</small><b>${usd(cy.peak)}</b><em>${cy.peak_month ? fmtMonth(mts(cy.peak_month)) : ""}</em></div>
      <div><small>Bear low (guide)</small><b>${usd(cy.low)}</b><em class="${cls(cy.drawdown)}">${pct(cy.drawdown)}</em></div>
      <div><small>Now vs 2021 peak</small><b>${vsPeak(c) ? vsPeak(c).toFixed(2) + "×" : "—"}</b></div>
      <div><small>Guide, 12 months</small><b class="${cls(cy.chg12m)}">${pct(cy.chg12m)}</b></div>
      ${cp ? `<div><small>Projected bottom</small><b>${usd(cp.base)}</b><em>${fmtMonth(mts(cp.botM))} · <span class="${cls(cp.base / cp.high - 1)}">${pct(cp.base / cp.high - 1)}</span> from high</em></div>
      <div><small>Bad case</small><b>${usd(cp.bad)}</b><em>worst 10% last cycle · <span class="${cls(cp.bad / cp.high - 1)}">${pct(cp.bad / cp.high - 1)}</span></em></div>
      <div><small>Bull-run high (sales)</small><b>${usd(cp.high)}</b><em>${fmtMonth(mts(cp.highM))}</em></div>` : ""}</div>
      ${cp?.note ? `<p class="hint">${cp.note}</p>` : ""}</div></details>
    ${ask ? `<details class="fold"><summary><h2>Buy now</h2><span class="head-num">${ask.low ? "from " + usd(ask.low) : "none listed"}</span>${CHEV}</summary><div class="fold-in"><div class="kv">
      <div><small>Cheapest Buy It Now</small><b>${ask.low ? `<a href="${esc(ask.url)}" target="_blank" rel="noopener">${usd(ask.low)}</a>` : "none"}</b><em>US, incl. ship · ${ask.n} listed</em></div>
      <div><small>Next auction</small><b>${ask.next ? `<a href="${esc(ask.next[2])}" target="_blank" rel="noopener">${usd(ask.next[1])}</a>` : "none"}</b><em>${ask.next ? "ends " + at(ask.next[0]) : ""}</em></div></div>
      <p class="hint">Asks are live US eBay listings as of ${D.asks_at ? at(D.asks_at) : "the last update"}. Check the seller and photos: listings far under recent sales are often mislabeled or scams.</p>
      <div class="btns" style="margin-top:12px">${ask.low ? btn(ask.url, "Cheapest listing", true) : ""}${ask.next ? btn(ask.next[2], "Next auction") : ""}</div></div></details>` : ""}
    <section class="panel"><div class="panel-head"><h2>Recent sales</h2><span class="meta">${c.sales.length} on record</span></div>
      <ul class="mini-sales" id="card-sales" style="margin-top:8px">${sales.map(saleLi).join("") || `<li><span>No sales recorded yet.</span></li>`}</ul>
      ${sales.length > 5 ? `<button class="more" id="card-all" style="margin-top:12px">All sales (${sales.length}) ›</button>` : ""}</section>
    </div>`;
  $("#back").onclick = () => history.length > 1 ? history.back() : go(state.tab || "sales");
  $("#card-all")?.addEventListener("click", (e) => { v.querySelectorAll("#card-sales .xtra").forEach((x) => x.hidden = false); e.currentTarget.remove(); });
  v.querySelectorAll("#range-card button").forEach((b) => { b.classList.toggle("on", b.dataset.r === String(range)); b.onclick = () => renderCard(id, b.dataset.r); });
  const lastT = Math.max(...c.months.map(([m]) => mts(m)), ...c.sales.map(([d]) => dts(d)));
  const min = range === "all" ? undefined : lastT - range * 30.4 * 864e5;
  const color = segColor(c.segment);
  const ds = [
    // the line ends at the last clean sale when it's newer than the last guide month (the guide lags)
    { type: "line", label: "Guide", data: [...c.months.map(([m, p]) => ({ x: mts(m), y: p })),
      ...(cp && cp.startT > mts(c.months.at(-1)?.[0] || "1970-01") ? [{ x: cp.startT, y: cp.start }] : [])], borderColor: color, borderWidth: 2, pointRadius: 0, tension: 0.2 },
    { type: "scatter", label: "Sale", data: c.sales.filter((s) => !s[3]).map(([d, p]) => ({ x: dts(d), y: p, d })), backgroundColor: css("--ink"), pointRadius: 3 },
    { type: "scatter", label: "Sale", data: c.sales.filter((s) => s[3]).map(([d, p]) => ({ x: dts(d), y: p, d, flag: 1 })), borderColor: css("--neg"), backgroundColor: "transparent", pointRadius: 3.5 },
  ];
  if (cp) {
    ds.push({ type: "line", label: "Projected", proj: 1, data: cp.basePath, borderColor: color, borderDash: [5, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 });
    ds.push({ type: "line", label: "Bad case", proj: 1, data: cp.badPath, borderColor: css("--neg"), borderDash: [2, 4], borderWidth: 1.6, pointRadius: 0, tension: 0.3 });
  }
  draw("card", $("#chart-card"), { data: { datasets: ds }, options: baseOptions({ money: true, min }), plugins: [bearBand] });
}

// ---------- buy signals: price signals (signals.json, pmt.signals), grade gaps (deep_scan.json, pmt.deep_scan),
// track record (signals.json record); TCGplayer activity has its own tab (tcg_activity.json, pmt.tcg_activity) ----------
const SIG_TYPES = { raw: ["raw", "Raw flip"], psa9: ["psa9", "PSA 9 lag"], psa8: ["psa8", "PSA 8 lag"], psa7: ["psa7", "PSA 7 lag"], psa6: ["psa6", "PSA 6 lag"], psa5: ["psa5", "PSA 5 lag"] };
const sigType = (k) => SIG_TYPES[k] || [k, (k === "raw" ? "Raw" : "PSA " + String(k).slice(3)) + " lag"];
const lagLabel = (k) => k === "raw" ? "Raw" : "PSA " + String(k).slice(3);
const LADDER = ["raw", "psa5", "psa6", "psa7", "psa8", "psa9", "psa10"];
const unent = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
// the signals analyst (pmt.signals_brain, signals_notes.json): rating 1-10 hot to cold like the Sealed Lab strength badge, BUY / WATCH / PASS
const rateTag = (n) => n ? `<span class="tag rate" style="--h:${((n.rating - 1) / 9).toFixed(2)}" title="Analyst rating ${n.rating}/10">${n.rating}</span>` : "";
const vdPill = (n) => n ? `<span class="vd ${n.verdict}">${n.verdict}</span>` : "";
const ART_TAGS = { SIR: "SIR", IR: "IR", ALT: "Alt art", TG: "Gallery" };  // pmt.signals rarity codes for focus cards
const artTag = (r) => ART_TAGS[r.rarity || ""] ? `<span class="tag art">${ART_TAGS[r.rarity]}</span>` : "";
const VD_ORDER = { BUY: 0, WATCH: 1, PASS: 2 };
const badge = (k, label) => `<span class="badge ${k === "buy" ? "gold" : ""}">${esc(label)}</span>`;
const tag = (label) => `<span class="tag">${esc(label)}</span>`;
const pcUrl = (path) => "https://www.pricecharting.com/game/" + path;
const ebaySold = (q) => "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(q) + "&LH_Sold=1&LH_Complete=1&_sop=13";
const setName = (s) => s.replace(/^pokemon_/, "").replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
const sigJson = {}; const sigState = { mode: "price", k: "all" };
async function loadJson(f) {
  if (!(f in sigJson)) { try { const r = await fetch(f + "?v=" + Date.now(), { cache: "no-store" }); sigJson[f] = await r.json(); } catch { sigJson[f] = null; } }
  return sigJson[f];
}
const HELP = {
  price: `Every Pokémon card we have PriceCharting sales for (the site's cards plus the wider cache, refreshed nightly): PSA 10 up 15%+ over 3 months while the raw or PSA 9 moved less than half as much. "Then" is the median of real sales 2–4 months ago (PriceCharting's guide value when there weren't 3), "now" the median of the last 30 days' real sales; at least 3 clean sales per grade. A PSA 10 that more than doubled on under 6 sales is held back for a hand check. Each signal is rated 1–10 with a BUY / WATCH / PASS call and the reasoning behind it by a Claude analyst that reads the same numbers (sales counts, guide vs sales, the PSA 10 / lag-grade multiple against its usual level, liquidity, past cases, gem rate) and may only quote numbers from them. Modern SIRs and IRs rate higher when their numbers hold up. Tap a signal for its prices, sales and past cases. Past cases: about 5,000 times since 2021 when a PSA 10 jumped and a grade lagged, the lagging grade rose a median of +20% over the next 6 months (all cards: +4% to +10%). In 2021–23, a falling market, it lost money; it's a pattern, not a promise.`,
  gaps: `One grade cheap against the others, compared with the other cards in the same set (same print, same age), from real sales in the last 120 days. Raw gap: raw is cheap next to its PSA 9. PSA 8 gap: a PSA 8 costs a fraction of a PSA 9. PSA 9 gap: a PSA 9 costs a fraction of a PSA 10. A big gap on a card few copies grade well (low gem rate) mostly means clean copies are rare, not that raw is mispriced.`,
  movers: `Early signs a PSA 10 is moving, so you can get the PSA 9 before it catches up. Hot auction: a live eBay PSA 10 auction (2+ bids) already 1.2× or more over the card's 90-day sales. Record sale: a PSA 10 sale in the last 4 days 1.25× or more over its earlier 90-day median. Over 3× usually means a different card or a fake bid, so it's under "Check by hand". Checked every 2 hours, 8 AM–10 PM; a big auction ($1,000+) ending tonight sends a push.`,
  record: `Every price signal the day it first fired, and how the lagging grade has done since in real sales. A hit is the lagging grade up 10%+ from the day it fired, checked at 30, 90 and 180 days.`,
};
function priceDetail(r, note) {
  const lagK = r.signal, a = r.analogs || {}, b = a.base || {}, lag = r[lagK] || {};
  const tr = (label, g) => `<tr><td><b>${label}</b><em>${g.n30} in 30d · ${g.n90} in 90d</em></td><td>${usd(g.then)}${g.then_src === "guide" ? "<em>guide</em>" : ""}</td><td><b>${usd(g.now)}</b></td><td class="${cls(g.move)}">${pct(g.move)}</td></tr>`;
  const lagName = lagLabel(lagK);
  const ex = (a.examples || []).map((e) => `<div class="case"><b>${esc(e.name)}</b> <span class="ex">${fmtMonth(mts(e.month))}</span><br>PSA 10 ${pct(e.ten_move)} · ${lagName} ${pct(e.lag_move)} → ${lagName} next 3 mo <span class="${cls(e.next3)}">${pct(e.next3)}</span>${e.next6 != null ? `, 6 mo <span class="${cls(e.next6)}">${pct(e.next6)}</span>` : ""}</div>`).join("");
  const q = unent(r.name) + " " + unent(r.set) + (lagK === "raw" ? "" : " " + lagName);
  const why = note && note.why ? `<p class="why"><span class="tags">${rateTag(note)}${vdPill(note)}</span>${esc(note.why)}</p>` : "";
  return `${why}<table class="gtbl"><tr><th>Grade</th><th>3 mo ago</th><th>Now</th><th>Move</th></tr>${LADDER.filter((k) => r[k] && r[k].now != null).map((k) => tr(k === "psa10" ? "PSA 10" : lagLabel(k), r[k])).join("")}</table>
    <p>${lagK === "raw" ? `Buy raw around <b>${usd(lag.now)}</b> (median of ${lag.n30} raw sales in 30 days; Near Mint copies run higher).` : `${lagName} around <b>${usd(lag.now)}</b>.`}
      ${r.ask ? ` Cheapest live PSA 10 on eBay: ${usd(r.ask)}.` : ""}${r.gem != null ? ` Gem rate ${(r.gem * 100).toFixed(1)}% (${(r.pop10 || 0).toLocaleString()} PSA 10s).` : ""}</p>
    ${ex ? `<details class="fold sub"><summary><span style="flex:1">Closest past cases (${(a.examples || []).length})</span>${CHEV}</summary><div class="fold-in"><div class="cases">${ex}</div>
      <p class="ex" style="margin-top:10px">Across ${b.n || 0} past cases with a similar PSA 10 jump, the lagging grade moved a median ${pct(b.next3_median)} in 3 months and ${pct(b.next6_median)} in 6, and rose in ${b.up6 != null ? Math.round(b.up6 * 100) : "—"}% of them. Guide-value history; 2021–23 cases mostly fell.</p></div></details>` : ""}
    <div class="btns">${btn(ebaySold(q), `eBay sold (${lagK === "raw" ? "raw" : lagName})`)}${btn(pcUrl(r.id), "PriceCharting")}${byId[r.id] ? `<a class="pri" href="#card=${encodeURIComponent(r.id)}" data-open="${esc(r.id)}">PSA 10 chart ›</a>` : ""}</div>`;
}
const GAP = { raw: (c) => c.r9 && c.real.raw.n >= 8 && c.r9 >= 15, psa8: (c) => c.r98 && c.real.psa8.n >= 3 && c.r98 >= 4, psa9: (c) => c.r109 && c.real.psa9.n >= 3 && c.r109 >= 5 };
const GAP_NAMES = { raw: "Raw gap", psa8: "PSA 8 gap", psa9: "PSA 9 gap" };
function gapDetail(c) {
  // a 4-grade ladder, bar length on a log scale so raw and PSA 10 both read
  const G = [["raw", "Raw"], ["psa8", "PSA 8"], ["psa9", "PSA 9"], ["psa10", "PSA 10"]];
  const ps = G.map(([k]) => c.real[k].now).filter((v) => v > 0), lo = Math.log(Math.min(...ps) / 2), hi = Math.log(Math.max(...ps));
  const w = (p) => p > 0 && hi > lo ? Math.max(4, (Math.log(p) - lo) / (hi - lo) * 100) : 0;
  const step = ([k, l]) => `<div class="step"><span>${l}</span><div class="lbar"><i style="width:${w(c.real[k].now).toFixed(0)}%"></i></div><b>${usd(c.real[k].now)}<em>${c.real[k].n} sold</em></b></div>`;
  const x = (v, l) => `<div class="x">${l} ${v != null ? "×" + v : "n/a"}</div>`;
  return `<div class="ladder">${step(G[0])}${x(c.r9, "One PSA 9 = raw copies")}${step(G[1])}${x(c.r98, "PSA 9 ÷ PSA 8")}${step(G[2])}${x(c.r109, "PSA 10 ÷ PSA 9")}${step(G[3])}</div>
    <p>Median sales over 120 days. Set peers' raw gap: this card's raw is <b>${c.raw_gap}×</b> cheaper than its set's usual raw-to-graded ratio (guide values, ${c.peers} cards).${c.gem != null ? ` Gem rate ${(c.gem * 100).toFixed(1)}%.` : ""}</p>
    <div class="btns">${btn(ebaySold(c.title + " " + setName(c.set)), "eBay sold")}${btn(pcUrl(c.path), "PriceCharting")}${cardBtn(c.path)}</div>`;
}
function limitRows(rows, n = 20) { return rows.map((r, i) => i < n ? r : r.replace('class="row ', 'hidden class="xtra row ')).join("") + (rows.length > n ? moreLi(rows.length) : ""); }
async function renderSignals() {
  $("#signals-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === sigState.mode);
    b.onclick = () => { sigState.mode = b.dataset.m; sigState.k = "all"; renderSignals(); }; });
  $("#signals-help").textContent = HELP[sigState.mode];
  const list = $("#signals-list"), chipsEl = $("#signals-chips"), top = $("#signals-top");
  const file = { price: "signals.json", record: "signals.json", movers: "movers.json", gaps: "deep_scan.json" }[sigState.mode];
  if (!(file in sigJson)) { list.innerHTML = skel(6); top.innerHTML = ""; }
  let html = "", chipsList = [], n = 0, when = "", topHtml = "";
  const mode = sigState.mode;
  if (mode === "price" || mode === "record") {
    const d = await loadJson("signals.json");
    if (mode !== sigState.mode) return;
    if (!d) { list.innerHTML = empty("Couldn't load signals", "Pull to refresh in a minute.", "err"); return; }
    when = d.today;
    if (mode === "price") {
      const N = (await loadJson("signals_notes.json")) || {}, notes = N.notes || {};
      if (mode !== sigState.mode) return;
      const kOf = (r) => r.id + "|" + r.signal, noteOf = (r) => notes[kOf(r)];
      const kinds = [...new Set(d.signals.map((r) => r.signal))].sort((a, b) => LADDER.indexOf(a) - LADDER.indexOf(b));
      chipsList = [["all", "All"], ...kinds.map((k) => [k, k === "raw" ? "Raw flips" : sigType(k)[1]])];
      const rank = (r) => { const t = noteOf(r); return t ? [-t.rating, VD_ORDER[t.verdict] ?? 3, -(r.score || 0)] : [1, 9, -(r.score || 0)]; };
      const byRank = (a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
      const rows = d.signals.filter((r) => (sigState.k === "all" || r.signal === sigState.k)).sort(byRank); n = rows.length;
      html = rows.map((r) => { const lag = r[r.signal] || {}, t = noteOf(r), ln = lagLabel(r.signal);
        return row({ key: kOf(r), img: thumb(r.img), title: esc(unent(r.name)), tags: rateTag(t) + vdPill(t) + artTag(r) + (t ? tag(sigType(r.signal)[1]) : badge(...sigType(r.signal))) + (r.mine ? tag("Watch") : "") + `<span class="m">${esc(unent(r.set))}</span>`,
          meta: `PSA 10 <span class="${cls(r.ten_move ?? r.psa10.move)}">${pct(r.ten_move ?? r.psa10.move)}</span> · ${r.signal === "raw" ? "raw" : ln} <span class="${cls(lag.move)}">${pct(lag.move)}</span>`,
          val: usd(lag.now), sub: `${r.signal === "raw" ? "raw" : ln} now`, det: priceDetail(r, t) }); }).join("")
        || empty("No price signals today", "They need 4+ clean PSA 10 sales in 30 days, so thin cards stay off.", "ok");
      const tk = N.top && N.top.key, tr0 = tk && d.signals.find((r) => kOf(r) === tk), tn = tr0 && notes[tk];
      const topCard = tr0 && tn ? (() => { const lag = tr0[tr0.signal] || {}, ln = lagLabel(tr0.signal);
        return `<div class="sig-top"><div class="caps">Top signal · analyst pick</div>
          <div class="st-head">${tr0.img ? `<img class="thumb" src="${esc(thumb(tr0.img))}" alt="">` : PH}<div><div class="t">${esc(unent(tr0.name))}</div>
            <div class="tags">${vdPill(tn)}${artTag(tr0)}${tag(sigType(tr0.signal)[1])}</div>
            <div class="m">${esc(unent(tr0.set))} · ${ln} ${usd(lag.now)} · PSA 10 <span class="${cls(tr0.ten_move ?? tr0.psa10.move)}">${pct(tr0.ten_move ?? tr0.psa10.move)}</span></div></div>
            <b class="st-rate" style="--h:${((tn.rating - 1) / 9).toFixed(2)}">${tn.rating}<small>/10</small></b></div>
          ${N.top.writeup ? `<p>${esc(N.top.writeup)}</p>` : tn.why ? `<p>${esc(tn.why)}</p>` : ""}
          <div class="btns"><button class="pri" data-goto="${esc(tk)}">Open signal ›</button>${btn(ebaySold(unent(tr0.name) + " " + unent(tr0.set) + (tr0.signal === "raw" ? "" : " " + ln)), `eBay sold (${tr0.signal === "raw" ? "raw" : ln})`)}</div>
          ${N.summary ? `<p class="ex">${esc(N.summary)}</p>` : ""}</div>`; })() : "";
      topHtml = topCard;
    } else {
      const R = d.record || { signals: [] }, rows = R.signals; n = rows.length;
      const sc = await loadJson("signal_record.json"), T = sc && sc.days.at(-1);
      const pc0 = (v) => v === "" || v == null ? "—" : Math.round(v * 100) + "%";
      const tile = (label, big, sub) => `<div><small>${label}</small><b>${big}</b>${sub ? `<em>${sub}</em>` : ""}</div>`;
      const hitTile = (x) => { const s = R["d" + x] || {}; return tile(`Hits at ${x} days`, s.n ? `${s.hits}/${s.n}` : "—", s.n ? `median ${pct(s.median)}` : "none yet"); };
      const trend = sc ? sc.days.slice(-14).map((r) => `<li><span>${fmtDay(r.date)}</span><b>cards ${r.card_aged ? r.card_hits + "/" + r.card_aged : "—"} · BUY 7d ${pc0(r.buy_7_hit)}</b></li>`).reverse().join("") : "";
      topHtml = `<div class="strip">${hitTile(30)}${hitTile(90)}${hitTile(180)}
        ${T ? (+T.card_aged ? tile("Card signals", `${T.card_hits}/${T.card_aged}`, `up 10%+ (${sc.min_age}+ days old) · median ${pct(+T.card_median)}`) : tile("Card signals", T.card_n, "logged, none 7 days old yet")) : ""}
        ${T && +T.buy_7_n ? tile("Sealed BUY, 7 days", pc0(T.buy_7_hit) + " rose", `avg ${pct(+T.buy_7_avg, 1)} · ${T.buy_7_n} calls`) + tile("Every product, 7 days", pc0(T.all_7_hit) + " rose", `avg ${pct(+T.all_7_avg, 1)}`) : ""}</div>
        ${T ? `<details class="fold" style="margin-top:12px"><summary><h2>Scored daily at 6 PM</h2><span class="head-num">${fmtDay(T.date)}</span>${CHEV}</summary><div class="fold-in"><div class="caps">Last 14 days</div><ul class="mini-sales">${trend}</ul></div></details>` : ""}`;
      // newest-first within each status group
      const sigImg = Object.fromEntries((d.signals || []).map((r) => [r.id, r.img]));
      const status = (e) => { const done = [30, 90, 180].filter((x) => e["d" + x] !== undefined && e["d" + x] !== "");
        return { done, st: done.length ? (+e["d" + done.at(-1)] >= R.hit ? "hit" : "miss") : "open" }; };
      const groups = [["open", "Open"], ["hit", "Hits"], ["miss", "Misses"]];
      html = groups.map(([g, gl]) => { const rs = rows.map((e) => ({ e, ...status(e) })).filter((x) => x.st === g);
        if (!rs.length) return "";
        return `<li class="group"><span class="caps">${gl}</span><span class="meta">${rs.length}</span></li>` + rs.map(({ e, done }) => {
          const mv = e.lag_now && e.lag_at ? e.lag_now / e.lag_at - 1 : null, img = sigImg[e.id] || byId[e.id]?.img;
          const lagName = e.signal === "raw" ? "Raw" : "PSA " + e.signal.slice(3);
          return row({ key: e.key || e.id + e.fired, img: img ? thumb(img) : "", title: esc(e.name), tags: tag(sigType(e.signal)[1]), meta: `Fired ${fmtDay(e.fired)} at ${usd(+e.lag_at)} · now ${usd(+e.lag_now)}`,
            val: pct(mv), valCls: cls(mv), sub: "since fired", det: `<div class="kv">
              <div><small>Fired</small><b>${fmtDay(e.fired)}</b><em>${lagName} at ${usd(+e.lag_at)}</em></div>
              <div><small>${lagName} now</small><b>${usd(+e.lag_now)}</b><em class="${cls(mv)}">${pct(mv)} since fired</em></div>
              <div><small>PSA 10 when fired</small><b>${usd(+e.ten_at)}</b></div>
              <div><small>Checked</small><b>${e.checked ? fmtDay(e.checked) : "—"}</b><em>last seen ${e.last_seen ? fmtDay(e.last_seen) : "—"}</em></div>
              ${[30, 90, 180].map((x) => `<div><small>After ${x} days</small><b class="${done.includes(x) ? cls(+e["d" + x]) : ""}">${done.includes(x) ? pct(+e["d" + x]) : "—"}</b></div>`).join("")}</div>
              <div class="btns">${btn(ebaySold(e.name + (e.signal === "raw" ? "" : " " + lagName)), `eBay sold (${lagName === "Raw" ? "raw" : lagName})`)}${btn(pcUrl(e.id), "PriceCharting")}${cardBtn(e.id, "PSA 10 chart ›")}</div>` })
; }).join("");
      }).join("") || empty("Nothing logged yet", "Signals are logged the day they first fire.");
    }
  } else if (mode === "movers") {
    const d = await loadJson("movers.json");
    if (mode !== sigState.mode) return;
    if (!d) { list.innerHTML = empty("Couldn't load movers", "", "err"); return; }
    when = d.at.slice(0, 10);
    chipsList = [["all", "All"], ["hot auction", "Hot auctions"], ["record sale", "Record sales"], ["check by hand", "Check by hand"]];
    const rows = d.events.filter((e) => sigState.k === "all" || e.kind === sigState.k); n = rows.length;
    const K = { "hot auction": "Hot auction", "record sale": "Record sale", "check by hand": "Check by hand" };
    const left = (s) => { const h = (new Date(s) - Date.now()) / 36e5; return h <= 0 ? "ended" : h < 24 ? `ends in ${Math.floor(h)}h ${Math.round(h % 1 * 60)}m` : `ends ${fmtDay(s)}`; };
    html = rows.map((e) => { const sold = e.kind === "record sale" || e.on;
      return row({ img: thumb(e.img), title: esc(e.name), tags: (e.kind === "check by hand" ? tag(K[e.kind]) : badge("hot", K[e.kind])) + `<span class="m">${esc(e.set)}</span>`,
        meta: `PSA 10 ${sold ? `sold ${usd(e.price)}` : `bid ${usd(e.price)}`} (${e.ratio.toFixed(2)}×)`,
        val: e.psa9 ? usd(e.psa9) : "—", sub: "PSA 9", det: `<div class="kv">
          <div><small>PSA 10 ${sold ? "sold" : "bid"}</small><b>${usd(e.price)}</b><em>${sold ? (e.on ? fmtDay(e.on) : "") : `${e.bids} bids · ${left(e.ends)}`}</em></div>
          <div><small>vs 90-day sales</small><b>${e.ratio.toFixed(2)}×</b><em>median ${usd(e.ref10)}</em></div>
          <div><small>PSA 9</small><b>${e.psa9 ? usd(e.psa9) : "—"}</b><em>${e.psa9 ? `${e.psa9_n} sales in 90 days` : "no recent sales"}</em></div>
          <div><small>Set</small><b>${esc(e.set)}</b></div></div>
          <div class="btns">${btn(e.url, e.item ? "Auction" : "PriceCharting", true)}${btn(e.psa9_url, "PSA 9 on eBay")}${byId[e.path] ? `<a href="#card=${encodeURIComponent(e.path)}" data-open="${esc(e.path)}">Full card page ›</a>` : ""}</div>` }); }).join("")
      || empty("No movers right now", "Checked every 2 hours, 8 AM–10 PM.", "ok");
  } else {
    const d = await loadJson("deep_scan.json");
    if (mode !== sigState.mode) return;
    if (!d) { list.innerHTML = empty("Couldn't load the grade gaps", "", "err"); return; }
    when = d.today;
    chipsList = [["all", "All"], ["raw", "Raw gap"], ["psa8", "PSA 8 gap"], ["psa9", "PSA 9 gap"]];
    const rows = d.cards.map((c) => ({ c, kinds: Object.keys(GAP).filter((k) => GAP[k](c)) })).filter((x) => x.kinds.length && (sigState.k === "all" || x.kinds.includes(sigState.k)))
      .sort((a, b) => (b.c.real.psa9.now || 0) - (a.c.real.psa9.now || 0)); n = rows.length;
    html = limitRows(rows.map(({ c, kinds }) => row({ key: c.path, img: thumb(c.img), title: esc(c.title),
      tags: kinds.map((k, i) => i ? tag(GAP_NAMES[k]) : badge(k, GAP_NAMES[k])).join(""),
      meta: `${esc(setName(c.set))}${c.gem != null ? ` · gem ${(c.gem * 100).toFixed(1)}%` : ""}`,
      val: usd(c.real.raw.now), sub: "raw", det: gapDetail(c) })))
      || empty("No grade gaps match", "Try another chip.");
  }
  $("#signals-count").textContent = `${n} ${mode === "record" ? "logged" : "signals"}${when ? " · " + fmtDay(when) : ""}`;
  chipsEl.hidden = !chipsList.length;
  chipsEl.innerHTML = chipsList.map(([k, nm]) => `<button data-k="${k}" class="${k === sigState.k ? "on" : ""}">${nm}</button>`).join("");
  chipsEl.querySelectorAll("button").forEach((b) => b.onclick = () => { sigState.k = b.dataset.k; renderSignals(); });
  top.innerHTML = topHtml; top.hidden = !topHtml;
  list.innerHTML = html;
  top.querySelectorAll("[data-goto]").forEach((b) => b.onclick = async () => {
    const k = b.dataset.goto, find = () => [...list.querySelectorAll("li.row")].find((li) => li.dataset.key === k);
    if (!find()) { sigState.k = "all"; await renderSignals(); }
    const li = find(); if (!li) return;
    list.querySelectorAll(":scope > .row.open").forEach((x) => x.classList.remove("open"));
    li.classList.add("open"); li.scrollIntoView({ behavior: "smooth", block: "start" }); });
}

// ---------- TCGplayer activity ----------
const actState = { mode: "tcg", help: null };
function arbDetail(c) {
  const sale = (x) => `<li><span>${fmtDay(x.sold_on)}${x.how && x.how !== "sale" ? ` (${esc(x.how)})` : ""} · ${esc(x.title)}</span><b>${usd(x.price)}</b></li>`;
  const nm = (x) => `<li><span>${esc(x.seller)}${x.qty > 1 ? ` (${x.qty} in stock)` : ""} · ${usd(x.price)} + ${usd(x.ship)} ship</span><b>${usd(x.total)}</b></li>`;
  return `<div class="kv"><div><small>Buy on TCGplayer</small><b>${usd(c.buy)}</b><em>NM shipped · ${esc(c.printing)}</em></div>
      <div><small>eBay raw (median 7)</small><b>${usd(c.ebay)}</b><em>lowest ${usd(c.ebay_floor)} · ${c.ebay_n} sales</em></div>
      <div><small>eBay resale profit</small><b class="${cls(c.profit)}">${usd(c.profit)}</b><em>about ${usd(c.net)} after fees + ship</em></div>
      <div><small>TCG market price</small><b>${usd(c.tcg_market)}</b><em>lowest listing ${usd(c.tcg_low)}</em></div></div>
    <p>At a con you keep the full price.${c.lone ? " Only one copy is this cheap; the next costs " + usd(c.nm[1]?.total) + ". It may be mispriced, mislabeled, or gone soon." : ""}</p>
    <div><div class="caps">Cheapest Near Mint on TCGplayer</div><ul class="mini-sales">${c.nm.map(nm).join("")}</ul></div>
    <div><div class="caps">Latest eBay raw sales (any condition)</div><ul class="mini-sales">${c.sales.map(sale).join("")}</ul></div>
    <div class="btns">${btn(c.tcg_url, "TCGplayer", true)}${btn(ebaySold(c.name.replace(/[\[\]#]/g, "") + " " + c.set), "eBay sold")}${btn(pcUrl(c.path), "PriceCharting")}</div>`;
}
async function renderArb() {
  const list = $("#activity-list");
  if (!("raw_arb.json" in sigJson)) list.innerHTML = skel(6);
  const d = await loadJson("raw_arb.json");
  if (actState.mode !== "arb") return;
  if (!d) { list.innerHTML = empty("Couldn't load the TCG vs eBay scan", "", "err"); return; }
  $("#activity-help").textContent = `Raw cards where the cheapest Near Mint English copy on TCGplayer, shipping included, is ${Math.round(d.gap * 100)}%+ under the median of the newest 7 eBay raw sales (${d.min_sales}+ clean eBay sales in ${d.days} days; no graded, lots, sealed promos, foreign or reverse copies). eBay raw sales mix conditions, so check the photos in the sold listings. Profit assumes a resale on eBay (${(d.ebay_fee * 100).toFixed(2)}% fee + $0.40 + $${d.ship_out} shipping); at a con you keep the full price. Checked on TCGplayer: the ${d.checked} widest gaps of ${d.candidates}.`;
  $("#activity-count").textContent = `${d.cards.length} buys · ${fmtDay(d.today)}`;
  list.innerHTML = d.cards.map((c) => row({ key: c.path, img: c.img, title: esc(c.name),
      tags: `<span class="pill down">−${Math.round(c.gap * 100)}%</span>${c.lone ? tag("1 cheap copy") : ""}<span class="m">${esc(c.set)}</span>`,
      meta: `eBay ${usd(c.ebay)} · resale <span class="${cls(c.profit)}">${c.profit >= 0 ? "+" : "−"}${usd(Math.abs(c.profit))}</span>`,
      val: usd(c.buy), sub: "TCG NM", det: arbDetail(c) })).join("")
    || empty(`Nothing ${Math.round(d.gap * 100)}%+ under eBay today`, `${d.checked} of ${d.candidates} candidates checked on TCGplayer.`, "ok");
}
async function renderActivity() {
  $("#activity-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === actState.mode);
    b.onclick = () => { actState.mode = b.dataset.m; renderActivity(); }; });
  if (actState.help === null) actState.help = $("#activity-help").innerHTML;
  if (actState.mode === "arb") return renderArb();
  $("#activity-help").innerHTML = actState.help;
  if (!("tcg_activity.json" in sigJson)) $("#activity-list").innerHTML = skel(5);
  const d = await loadJson("tcg_activity.json");
  if (actState.mode !== "tcg") return;
  if (!d) { $("#activity-list").innerHTML = empty("Couldn't load TCGplayer activity", "", "err"); return; }
  $("#activity-count").textContent = `${d.cards.length} flagged · ${d.checked} checked · ${fmtDay(d.today)}`;
  const label = { buyout: "Buyout", run: "Run", volume: "Volume spike" };
  $("#activity-list").innerHTML = d.cards.map((c) => row({ img: c.img, title: esc(c.name),
    tags: c.kinds.map((k, i) => i ? tag(label[k]) : badge(k, label[k])).join("") + `<span class="m">${esc(c.set)}${c.sub ? " · " + esc(c.sub) : ""}</span>`,
    meta: `Market ${usd(c.market)}${c.market_then ? ` <span class="${cls(c.mkt_move)}">${pct(c.mkt_move)}</span>` : ""} · low ${usd(c.low)}${c.low_then ? ` <span class="${cls(c.low_move)}">${pct(c.low_move)}</span>` : ""}`,
    val: usd(c.market), sub: c.market_then ? pct(c.mkt_move) : "market", subCls: c.market_then ? cls(c.mkt_move) : "",
    det: `<div class="kv"><div><small>Market</small><b>${usd(c.market)}</b><em>${c.market_then ? `${pct(c.mkt_move)} since ${fmtDay(c.since)}` : "TCGplayer market price"}</em></div>
        <div><small>Lowest listing</small><b>${usd(c.low)}</b><em>${c.low_then ? `${pct(c.low_move)} since ${fmtDay(c.since)}` : ""}</em></div>
        ${c.volume ? `<div><small>Sold, last 6 days</small><b>${c.volume.recent.join(" + ")}</b><em>vs ${c.volume.base} usual per 3 days</em></div>` : ""}
        ${c.supply ? `<div><small>Listings</small><b>${c.supply.listings}</b></div>` : ""}</div>
      <div class="btns">${btn(c.url, "TCGplayer", true)}</div>` })).join("")
    || empty("Nothing unusual today", `${d.checked} cards checked for volume spikes.${d.history_days < d.lookback ? ` Buyout and run flags need ${d.lookback} days of daily prices; they start once ${d.lookback - d.history_days} more days are logged.` : ""}`, "ok");
}


// ---------- art-card buy / sell zone (pmt.art_cycle) ----------
let ART = null;
async function renderArtCycle() {
  const el = $("#art-cycle"); if (!el) return;
  try { ART ||= await (await fetch("art_cycle.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch (e) { el.innerHTML = ""; return; }
  const n = ART.now, h = ART.history.slice(-36), lo = Math.min(...h.map((x) => x.level)), hi = Math.max(...h.map((x) => x.level));
  const X = (i) => (i / (h.length - 1)) * 300, Y = (v) => 56 - ((v - lo) / (hi - lo || 1)) * 50;
  const col = { SELL: "var(--down, #c0392b)", "BUY+": "var(--up, #1e8e5a)", BUY: "var(--accent)", HOLD: "var(--ink-3)" };
  const dots = h.map((x, i) => x.zone === "HOLD" ? "" : `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.level).toFixed(1)}" r="2.6" fill="${col[x.zone]}"/>`).join("");
  const p = (v) => (v >= 0 ? "+" : "−") + Math.abs(Math.round(v * 100)) + "%";
  el.innerHTML = `<div class="artcyc"><div class="artcyc-top"><span class="artcyc-z" style="background:${col[n.zone]}">${n.zone}</span>
    <div><div class="t">Art-card cycle · raw illustration rares &amp; alt arts</div><div class="m">${esc(ART.rules[n.zone])}</div></div></div>
    <div class="artcyc-stats"><span><b>${p(n.from_peak)}</b> vs 2-yr peak</span><span><b>${p(n.m3)}</b> 3 mo</span><span><b>${p(n.m12)}</b> 12 mo</span><span>${ART.basket} cards · ${esc(n.month)}</span></div>
    <svg viewBox="0 0 300 60" preserveAspectRatio="none" class="artcyc-spark"><polyline fill="none" stroke="var(--ink-2)" stroke-width="1.5" points="${h.map((x, i) => X(i).toFixed(1) + "," + Y(x.level).toFixed(1)).join(" ")}"/>${dots}</svg>
    <div class="m">Last 3 years. Dots: <span style="color:${col["BUY+"]}">BUY+</span> · <span style="color:${col.BUY}">BUY</span> · <span style="color:${col.SELL}">SELL</span>. Backtest: SELL fired at the early-2025 and mid-2026 tops, BUY+ at the early-2024 bottom.</div></div>`;
}
// ---------- routing ----------
function go(view) { location.hash = view === "cycle" ? "" : view; if (view === "cycle") route(); }
function route() {
  let h = decodeURIComponent(location.hash.slice(1));
  if (h === "buylist") { h = "watch"; holoState.watch = { set: "fullart", mode: "sales", shown: 100 }; }  // direct link to the cheap full art buylist
  const view = h.startsWith("card=") ? "card" : h === "cards" ? "sales" : ["sales", "ecard", "jecard", "watch", "signals", "activity"].includes(h) ? h : "cycle";  // the Cards tab was folded into Sales
  state.view = view;
  if (view !== "card") state.tab = view;  // a card page keeps the tab it was opened from lit
  document.querySelectorAll(".view").forEach((v) => v.hidden = v.id !== "view-" + view);
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === state.tab));
  if (view === "cycle") renderCycle();
  if (view === "sales") renderSales();
  if (view === "cards") renderCards();
  if (view === "ecard" || view === "jecard" || view === "watch") renderEcard(view);
  if (view === "watch") renderArtCycle();
  if (view === "signals") renderSignals();
  if (view === "activity") renderActivity();
  if (view === "card") renderCard(h.slice(5));
  window.scrollTo(0, 0);
}

// one click handler for every expandable row, "About ›" toggle, "Show all" and card link
document.addEventListener("click", (e) => {
  const o = e.target.closest("[data-open]");
  if (o) { e.preventDefault(); openCard(o.dataset.open); return; }
  const a = e.target.closest("[data-about]");
  if (a) { const el = document.getElementById(a.dataset.about); el.hidden = !el.hidden; a.setAttribute("aria-expanded", String(!el.hidden)); return; }
  const m = e.target.closest("[data-more]");
  if (m) { const li = m.closest("li"); li.parentElement.querySelectorAll(":scope > .xtra").forEach((x) => x.hidden = false); li.remove(); return; }
  const s = e.target.closest(".row > .sum");
  if (s && !e.target.closest("a") && !s.parentElement.classList.contains("skel")) {
    const li = s.parentElement, was = li.classList.contains("open");
    li.parentElement.querySelectorAll(":scope > .row.open").forEach((x) => x.classList.remove("open"));
    li.classList.toggle("open", !was);
  }
});
// charts drawn inside a closed panel have no size until it opens
document.addEventListener("toggle", (e) => { if (e.target.open) Object.values(charts).forEach((c) => c.canvas.isConnected && c.resize()); }, true);

async function init() {
  const r = await fetch("data.json?v=" + Date.now(), { cache: "no-store" });
  D = await r.json();
  D.cards.forEach((c) => byId[c.id] = c);
  const upd = new Date(D.updated);
  if ($("#updated")) $("#updated").textContent = upd.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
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
init().catch((e) => { $("#verdict").innerHTML = `<ul class="list">${empty("Couldn't load the market data", "Check your connection and reload.", "err")}</ul>`; $("#seg-grid").innerHTML = ""; console.error(e); });
