// Sealed Lab (V2): every set's booster box (ETB when there's no box), supply & demand, scored daily.
// Data: ../sets.json (pmt.set_supply), ../youtube.json (pmt.youtube), ../set_trends.json (pmt.set_trends, optional).
const $ = (s) => document.querySelector(s);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const usd = (v) => v == null ? "—" : "$" + (v >= 100 ? Math.round(v).toLocaleString() : (+v).toFixed(2));
const pct = (v, d = 0) => v == null ? "—" : (v > 0 ? "+" : "") + (v * 100).toFixed(d) + "%";
const cls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
const dts = (d) => Date.parse(d + "T00:00:00Z");
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const fmtDay = (d) => new Date(dts(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const mdY = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}/${d.slice(2, 4)}`;
const ERA_NAME = { all: "All", ME: "Mega", SV: "Scarlet & Violet", SWSH: "Sword & Shield", SM: "Sun & Moon" };
const ERA_COLOR = { ME: "--mega", SV: "--sv", SWSH: "--swsh", SM: "--accent" };
const short = (s) => s.name.replace(/ Pokemon Center Elite Trainer Box( Plus)?( \(Exclusive\))?/, " PC ETB$1").replace(/ (Booster Box|Elite Trainer Box)$/, "").replace(/ Ultra-Premium Collection \[(\w+)\]$/, " UPC $1");
const kindShort = (s) => ({ "Booster Box": "Box", "Ultra-Premium Collection": "UPC", "Pokemon Center Elite Trainer Box": "PC ETB" })[s.kind] || "ETB";
const PACKS = { "Booster Box": 36, "Elite Trainer Box": 9, "Ultra-Premium Collection": 29, "Pokemon Center Elite Trainer Box": 11 };
let S = null, YT = null, GT = null, LAD = null, RIP = null;
const charts = {};
function draw(key, canvas, config) { charts[key]?.destroy(); charts[key] = new Chart(canvas, config); }
const state = { era: "all", sort: "signal", kind: "all", mvWin: "chg4w", mvEra: "all", sigEra: "all", ytGroup: "market", gt: null };

function eraChips(el, cur, on) {
  el.innerHTML = Object.entries(ERA_NAME).map(([k, n]) => `<button data-k="${k}" class="${k === cur ? "on" : ""}">${n}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.onclick = () => on(b.dataset.k));
}
const inEra = (era) => (s) => era === "all" || s.era === era;
const stars = (v) => `<span class="st" title="${(+v).toFixed(1)} of 10"><span>☆☆☆☆☆</span><span class="on" style="width:${Math.max(0, Math.min(10, v)) / 10 * 100}%">★★★★★</span></span>`;  // 0-10 (a star is 2), partial fill
// 🍞 cooking: price sideways 12+ months in a band of 25% or less (pmt.set_supply.cooking)
const cook = (s) => s.cooking ? `<span class="badge cooking" title="Sideways ${s.cooking.months} months: $${Math.round(s.cooking.lo)}-$${Math.round(s.cooking.hi)} (${Math.round(s.cooking.band * 100)}% band). Cooking.">🍞 ${s.cooking.months} mo</span>` : "";
const squeeze = (s) => s.squeeze ? `<span class="badge squeeze" title="Since ${s.squeeze.since}: TCGplayer market $${Math.round(s.squeeze.market_from)} → $${Math.round(s.squeeze.market_to)}, listings ${s.squeeze.listings_from} → ${s.squeeze.listings_to}">🔥 squeeze ${Math.round(s.squeeze.market_chg * 100)}% / ${Math.round(s.squeeze.listings_chg * 100)}% listings</span>` : "";
const badges = (s) => `<div class="badges">${squeeze(s)}${cook(s)}<span class="badge ${s.signal_tier}">${s.signal_tier} ${s.signal}</span><span class="badge ${s.tier}">${s.score.toFixed(1)}/10 ${s.tier}</span><span class="badge era">${s.era} · ${kindShort(s)}</span></div>`;
function setRow(s, right) {
  return `<li data-id="${s.pid}"><img loading="lazy" src="${esc(s.img)}" alt=""><div><div class="t">${esc(short(s))}</div>
    <div class="s">${s.days_stock != null ? s.days_stock + " days of stock · " : ""}${s.sold4w + (s.ebay_sold4w || 0)} sold / 4 wks</div>${badges(s)}</div>${right}</li>`;
}
const thinTcg = (s) => s.sold4w < 4 && s.ebay30?.n >= 3;  // TCGplayer market barely trades: eBay sales tell the price
const srcNote = (s) => s.price_src === "tcg" ? "TCGplayer list price, few recent sales" : `median of ${s.price_n} eBay sales, ${s.price_src === "ebay14" ? 14 : 30} days`;
// eBay sale price, plus TCGplayer's when they've split 10%+ (Prismatic ETB, 2026-12-26: $118 eBay vs $149 TCGplayer);
// the 4-week change says which market it measures
const tcgGap = (s) => s.tcg_market && s.price_src !== "tcg" && Math.abs(s.tcg_market / s.market - 1) >= 0.1 ? `<small class="muted" style="display:block">TCG ${usd(s.tcg_market)}</small>` : "";
const priceCell = (s) => `<div class="p"><b title="${srcNote(s)}">${usd(s.market)}${s.price_src === "tcg" ? "*" : ""}</b>${tcgGap(s)}<small class="${cls(s.chg4w)}">${pct(s.chg4w, 1)} 4w${s.chg_src?.chg4w === "tcg" && s.price_src !== "tcg" ? " TCG" : ""}</small></div>`;
function bindRows(el) { el.querySelectorAll("li[data-id]").forEach((li) => li.onclick = () => { location.hash = "set=" + li.dataset.id; }); }

// ---------- Sets ----------
function renderSets() {
  const all = S.sets;
  const med = (a) => { a = a.filter((v) => v != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const sold = all.reduce((a, s) => a + s.sold4w, 0), prev = all.reduce((a, s) => a + s.sold_prev4w, 0);
  const buys = all.filter((s) => s.signal_tier === "BUY"), top = [...all].filter((s) => s.chg4w != null).sort((a, b) => b.chg4w - a.chg4w)[0];
  $("#pulse").innerHTML = `
    <div><small>Typical box, 4 weeks</small><b class="${cls(med(all.map((s) => s.chg4w)))}">${pct(med(all.map((s) => s.chg4w)), 1)}</b><div class="sub2">median of ${all.length} sets</div></div>
    <div><small>Boxes sold, 4 weeks</small><b>${sold.toLocaleString()}</b><div class="sub2 ${cls(prev ? sold / prev - 1 : null)}">${prev ? pct(sold / prev - 1) + " vs 4 before" : ""}</div></div>
    <div><small>Buy signals</small><b>${buys.length}</b><div class="sub2">${buys.slice(0, 2).map(short).join(", ") || "none today"}</div></div>
    <div><small>Top mover, 4 weeks</small><b class="up">${top ? pct(top.chg4w) : "—"}</b><div class="sub2">${top ? esc(short(top)) : ""}</div></div>`;
  // one-line read of the whole market from the same numbers
  const vol = prev ? sold / prev - 1 : 0, px = med(all.map((s) => s.chg4w)) ?? 0, px12 = med(all.map((s) => s.chg12w)) ?? 0;
  const up = all.filter((s) => (s.chg4w ?? 0) > 0.02).length, down = all.filter((s) => (s.chg4w ?? 0) < -0.02).length;
  const head = vol > 0.15 && px < 0.03 ? "Busy but flat" : vol > 0.1 && px >= 0.03 ? "Heating up" : vol < -0.15 && px < 0 ? "Cooling off" : px <= -0.03 ? "Sliding" : "Steady";
  const why = vol > 0.15 && px < 0.03 ? "Lots of boxes changing hands without prices moving: holiday and store-credit buying, not a breakout. Expect fewer buyers after the holidays."
    : vol > 0.1 && px >= 0.03 ? "More boxes selling and prices rising together: real demand." : vol < -0.15 ? "Fewer boxes selling; sellers will have to cut prices to move stock."
    : "No strong push either way.";
  $("#read").innerHTML = `<b>${head}.</b> <p>Boxes sold ${pct(vol)} vs the 4 weeks before; typical price ${pct(px, 1)} in 4 weeks, ${pct(px12, 1)} in 12. ${up} sets up, ${down} down. ${why}</p>`;
  eraChips($("#era-chips"), state.era, (k) => { state.era = k; renderSets(); });
  $("#sort").value = state.sort; $("#sort").onchange = (e) => { state.sort = e.target.value; renderSets(); };
  $("#kind-toggle").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.k === state.kind); b.onclick = () => { state.kind = b.dataset.k; renderSets(); }; });
  const key = { score: (s) => -s.score, signal: (s) => -s.signal - s.score / 100, days: (s) => s.days_stock ?? 1e9, chg4w: (s) => -(s.chg4w ?? -9),
                sold: (s) => -s.sold4w, market: (s) => -s.market, new: (s) => -dts(s.published) }[state.sort];
  const rows = all.filter(inEra(state.era)).filter((s) => state.kind === "all" || s.kind === state.kind).sort((a, b) => key(a) - key(b));
  $("#setlist").innerHTML = rows.map((s) => setRow(s, priceCell(s))).join("") || `<li class="empty">No sets</li>`;
  bindRows($("#setlist"));
}

// ---------- Movers ----------
function renderMovers() {
  eraChips($("#mv-era"), state.mvEra, (k) => { state.mvEra = k; renderMovers(); });
  $("#mv-window").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.w === state.mvWin); b.onclick = () => { state.mvWin = b.dataset.w; renderMovers(); }; });
  const w = state.mvWin, pool = S.sets.filter(inEra(state.mvEra));
  const li = (s, v, sub) => `<li data-id="${s.pid}"><img loading="lazy" src="${esc(s.img)}" alt=""><div class="t">${esc(short(s))}<small>${usd(s.market)} · ${s.era}</small></div><div class="v">${v}${sub ? `<small>${sub}</small>` : ""}</div></li>`;
  const ranked = pool.filter((s) => s[w] != null).sort((a, b) => b[w] - a[w]);
  $("#mv-up").innerHTML = ranked.filter((s) => s[w] > 0).slice(0, 6).map((s) => li(s, `<span class="up">${pct(s[w], 1)}</span>`)).join("") || `<li class="noimg"><div class="t">Nothing up</div></li>`;
  $("#mv-down").innerHTML = ranked.filter((s) => s[w] < 0).reverse().slice(0, 6).map((s) => li(s, `<span class="down">${pct(s[w], 1)}</span>`)).join("") || `<li class="noimg"><div class="t">Nothing down</div></li>`;
  $("#mv-demand").innerHTML = pool.filter((s) => s.sold_prev4w >= 8).sort((a, b) => b.sold4w / b.sold_prev4w - a.sold4w / a.sold_prev4w).slice(0, 6)
    .map((s) => li(s, `<span class="${cls(s.sold4w / s.sold_prev4w - 1)}">${pct(s.sold4w / s.sold_prev4w - 1)}</span>`, `${s.sold_prev4w} → ${s.sold4w} sold`)).join("");
  $("#mv-stock").innerHTML = pool.filter((s) => s.days_stock != null).sort((a, b) => a.days_stock - b.days_stock).slice(0, 6)
    .map((s) => li(s, `${s.days_stock} days`, `${s.units} listed · ${s.per_day >= 10 ? Math.round(s.per_day) : s.per_day.toFixed(1)}/day`)).join("");
  // week over week: price (TCGplayer weekly), stock (TCGplayer + eBay within 20%, 7 days), sales (last full week vs the one
  // before), and signal changes (daily signal log, newest entry at least a week old); an empty list hides itself
  const top = (xs, f) => xs.filter((x) => f(x) != null && f(x) !== 0).sort((a, b) => Math.abs(f(b)) - Math.abs(f(a))).slice(0, 6);
  const fill = (id, html) => { $(id).innerHTML = html; $(id).closest("div").hidden = !html; };
  fill("#wk-price", top(pool, (s) => s.chg1w).map((s) => li(s, `<span class="${cls(s.chg1w)}">${pct(s.chg1w, 1)}</span>`)).join(""));
  fill("#wk-supply", top(pool, (s) => s.supply_chg7).map((s) => li(s, `<span class="${s.supply_chg7 < 0 ? "up" : "down"}">${pct(s.supply_chg7, 0)}</span>`, `${s.units} listed`)).join(""));
  const sales = (s) => s.sold_prev1w >= 5 ? s.sold_1w / s.sold_prev1w - 1 : null;
  fill("#wk-sales", top(pool, sales).map((s) => li(s, `<span class="${cls(sales(s))}">${pct(sales(s), 0)}</span>`, `${s.sold_prev1w} → ${s.sold_1w} sold`)).join(""));
  const moved = pool.filter((s) => s.week_ago && s.week_ago.signal_tier !== s.signal_tier);
  fill("#wk-signal", moved.map((s) => li(s, `<span class="${s.signal > s.week_ago.signal ? "up" : "down"}">${s.week_ago.signal_tier} → ${s.signal_tier}</span>`, `${s.week_ago.signal} → ${s.signal}`)).join(""));
  [$("#mv-up"), $("#mv-down"), $("#mv-demand"), $("#mv-stock"), $("#wk-price"), $("#wk-supply"), $("#wk-sales"), $("#wk-signal")].forEach(bindRows);
  renderIndex();
  renderSeason();
}
let SEA = null;
async function renderSeason() {
  if (SEA === null) { try { SEA = await (await fetch("../seasonality.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { SEA = false; } }
  if (!SEA) return;
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], now = new Date().getMonth() + 1;
  $("#sea-hint").textContent = `${SEA.products} products`;
  const best = [...SEA.months].sort((a, b) => a.median - b.median), hot = [...SEA.months].sort((a, b) => b.median - a.median);
  $("#sea-note").innerHTML = `Calmest: <b>${best.slice(0, 3).map((x) => M[x.m - 1]).join(", ")}</b>. Biggest jumps: <b>${hot.slice(0, 3).map((x) => `${M[x.m - 1]} ${pct(x.median, 1)}`).join(", ")}</b>. Smoothed guide prices in a mostly rising market, so the sizes run high; the order is what matters.`;
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  draw("sea", $("#sea-chart"), { type: "bar", data: { labels: SEA.months.map((x) => M[x.m - 1]), datasets: [{ data: SEA.months.map((x) => x.median * 100),
      backgroundColor: SEA.months.map((x) => x.m === now ? css("--accent") : x.median >= 0.03 ? "rgba(255,107,129,.55)" : "rgba(61,214,140,.5)"), borderRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: {
        label: (it) => { const x = SEA.months[it.dataIndex]; return [`Median ${pct(x.median, 1)}, up ${Math.round(x.up_share * 100)}% of the time`, ...Object.entries(x.by_year).map(([y, v]) => `${y}: ${pct(v, 1)}`)]; } } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono } }, y: { grid: { color: grid }, ticks: { color: ink, font: mono, callback: (v) => v + "%" } } } } });
}
function renderIndex() {
  // price index: each set's weekly market / its first week in the last year, median per era; bars = all boxes sold that week
  const weeks = [...new Set(S.sets.flatMap((s) => s.sales7.map((r) => r[0])))].sort().slice(0, -1);
  const eras = ["ME", "SV", "SWSH", "SM"];
  const ds = eras.map((e) => {
    const sets = S.sets.filter((s) => s.era === e && s.sales7.length > 8);
    const data = weeks.map((w) => { const v = sets.map((s) => { const r = s.sales7.find((x) => x[0] === w), b = s.sales7.find((x) => x[2] > 0);
      return r && r[2] && b ? r[2] / b[2] * 100 : null; }).filter((v) => v != null).sort((a, b) => a - b);
      return v.length >= 2 ? v[Math.floor(v.length / 2)] : null; });
    return { type: "line", label: ERA_NAME[e], data, borderColor: css(ERA_COLOR[e]), borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true, yAxisID: "y" };
  });
  ds.push({ type: "bar", label: "Boxes sold", data: weeks.map((w) => S.sets.reduce((a, s) => a + (s.sales7.find((x) => x[0] === w)?.[1] ?? 0), 0)),
            backgroundColor: "rgba(232,185,49,.35)", yAxisID: "y1", order: 2 });
  $("#idx-hint").textContent = `${weeks.length} weeks`;
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  draw("idx", $("#idx-chart"), { type: "bar", data: { labels: weeks, datasets: ds }, options: {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
    plugins: { legend: { labels: { color: ink, boxWidth: 10, font: { size: 11 } } }, tooltip: { callbacks: { title: (it) => it.length ? "Week of " + fmtDay(it[0].label) : "",
      label: (it) => `${it.dataset.label}: ${it.dataset.yAxisID === "y" ? it.parsed.y.toFixed(0) : it.parsed.y.toLocaleString()}` } } },
    scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
      y: { grid: { color: grid }, ticks: { color: ink, font: mono } }, y1: { position: "right", grid: { display: false }, ticks: { color: ink, font: mono } } } } });
}

// ---------- Signals ----------
function renderSignals() {
  eraChips($("#sig-era"), state.sigEra, (k) => { state.sigEra = k; renderSignals(); });
  const rows = S.sets.filter(inEra(state.sigEra)).sort((a, b) => b.signal - a.signal || (a.days_stock ?? 1e9) - (b.days_stock ?? 1e9));
  $("#sig-count").textContent = `${rows.filter((s) => s.signal_tier === "BUY").length} BUY · ${rows.filter((s) => s.signal_tier === "WATCH").length} WATCH`;
  $("#sig-list").innerHTML = rows.map((s) => setRow(s, `<div class="p"><b>${s.signal}/10</b></div>`)).join("");
  bindRows($("#sig-list"));
}

// ---------- Hype ----------
async function renderHype() {
  if (!YT) { try { YT = await (await fetch("../youtube.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { YT = { channels: [] }; } }
  if (GT === null) { try { GT = await (await fetch("../set_trends.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { GT = false; } }
  renderHypeSummary(); renderTrends(); renderYT();
}
function renderHypeSummary() {
  // per set: Google search interest, last 7 days vs the 7 before (GT, every set on one scale), plus YouTube videos naming it
  // (tracked channels' recent uploads); the Rising / Cooling label is search only, which has the history
  const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null; };
  const yt = Object.fromEntries((YT.mentions || []).map((m) => [m.set, m]));
  const rows = Object.entries(GT ? GT.series : {}).map(([name, v]) => {
    const now = avg(v.slice(-7)), before = avg(v.slice(-14, -7)), m = yt[name];
    const chg = now != null && before >= 1 ? now / before - 1 : null;
    const s = S.sets.find((x) => short(x) === name || x.set.endsWith(name));
    return { name, now, chg, m, s, label: chg == null ? "" : chg >= 0.25 ? "Rising" : chg <= -0.25 ? "Cooling" : "Steady" };
  }).filter((r) => r.now != null);
  const top = Math.max(1, ...rows.map((r) => r.now));
  rows.forEach((r) => { r.heat = r.now / top + (r.m ? Math.min(1, r.m.views / 1e6) * 0.5 : 0); });
  rows.sort((a, b) => b.heat - a.heat);
  const names = (xs) => xs.slice(0, 3).map((r) => `<b>${esc(r.name)}</b>`).join(", ") || "none";
  const rising = rows.filter((r) => r.label === "Rising").sort((a, b) => (b.chg ?? 0) - (a.chg ?? 0));
  const cooling = rows.filter((r) => r.label === "Cooling").sort((a, b) => a.chg - b.chg);
  const vids = (YT.mentions || []).slice().sort((a, b) => b.views - a.views);
  $("#hype-read").innerHTML = `Most attention: ${names(rows)}. Heating up: ${names(rising)}. Cooling off: ${names(cooling)}.` +
    (vids.length ? ` On YouTube: ${vids.slice(0, 2).map((m) => `<b>${esc(m.set)}</b> (${m.videos} video${m.videos > 1 ? "s" : ""}, ${m.views >= 1e6 ? (m.views / 1e6).toFixed(1) + "M" : Math.round(m.views / 1e3) + "K"} views)`).join(", ")}.` : "");
  $("#hype-list").innerHTML = rows.slice(0, 10).map((r) => `<li${r.s ? ` data-id="${r.s.pid}"` : ` class="noimg"`}>${r.s ? `<img loading="lazy" src="${esc(r.s.img)}" alt="">` : ""}<div class="t">${esc(r.name)}
    <small>search ${Math.round(r.now / top * 100)}${r.chg != null ? ` (<span class="${cls(r.chg)}">${pct(r.chg, 0)}</span> wk)` : ""}${r.m ? ` · ${r.m.videos} video${r.m.videos > 1 ? "s" : ""}, ${r.m.views.toLocaleString()} views` : ""}</small></div>
    <div class="v"><span class="${r.label === "Rising" ? "up" : r.label === "Cooling" ? "down" : ""}">${r.label}</span></div></li>`).join("");
  bindRows($("#hype-list"));
}
function renderTrends() {
  if (!GT) { $("#gt-chart").parentElement.hidden = true; $("#gt-hint").textContent = "Search interest by set is still collecting; check back tomorrow."; return; }
  const names = Object.keys(GT.series);
  state.gt ||= names.slice(0, 5);
  $("#gt-at").textContent = GT.at ? new Date(GT.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  $("#gt-chips").innerHTML = names.map((n) => `<button data-k="${esc(n)}" class="${state.gt.includes(n) ? "on" : ""}">${esc(n)}</button>`).join("");
  $("#gt-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { const k = b.dataset.k;
    state.gt = state.gt.includes(k) ? state.gt.filter((x) => x !== k) : [...state.gt, k].slice(-6); renderTrends(); });
  const days = GT.days, pal = ["--sv", "--swsh", "--accent", "--up", "--ecard", "--vintage"];
  const top = Math.max(1, ...state.gt.flatMap((n) => GT.series[n] || []).filter((v) => v != null));  // 100 = busiest day among the sets shown
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  draw("gt", $("#gt-chart"), { type: "line", data: { labels: days, datasets: state.gt.map((n, i) => ({ label: n, data: (GT.series[n] || []).map((v) => v == null ? null : +(v / top * 100).toFixed(1)), borderColor: css(pal[i % pal.length]),
    borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true })) }, options: { responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: "index", intersect: false }, plugins: { legend: { labels: { color: ink, boxWidth: 10, font: { size: 11 } } } },
    scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
      y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, font: mono } } } } });
}
function renderMentions() {
  const m = YT.mentions || [];
  $("#yt-mentions").innerHTML = m.map((x) => { const s = S.sets.find((y) => y.pid === x.pid);
    return `<li data-id="${x.pid}"><img loading="lazy" src="${esc(s?.img || "")}" alt=""><div class="t">${esc(x.set)}<small>${esc(x.top)}</small></div>
      <div class="v">${x.views.toLocaleString()}<small>${x.videos} video${x.videos > 1 ? "s" : ""}</small></div></li>`; }).join("") || `<li class="noimg"><div class="t"><small>No sets named in recent titles.</small></div><div></div></li>`;
  bindRows($("#yt-mentions"));
}
function renderYT() {
  renderMentions();
  const g = state.ytGroup;
  $("#yt-group").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.g === g); b.onclick = () => { state.ytGroup = b.dataset.g; renderYT(); }; });
  $("#yt-at").textContent = YT.at ? new Date(YT.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  const isLive = (v) => /\blive\b|🔴|rip ?(n|&|and) ?ship|livestream/i.test(v.title);
  const chans = YT.channels.filter((c) => g === "live" ? c.live?.length : c.group === g);
  const pal = ["--sv", "--swsh", "--accent", "--up", "--ecard", "--vintage", "--dp", "--hgss"];
  const days = [...new Set(chans.flatMap((c) => (g === "live" ? c.live_daily : c.daily || []).map((r) => r[0])))].sort();
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  const box = $("#yt-chart").parentElement;
  box.hidden = days.length < 2;
  if (days.length >= 2) draw("yt", $("#yt-chart"), { type: "line", data: { labels: days, datasets: chans.map((c, i) => {
      const m = Object.fromEntries((g === "live" ? c.live_daily : c.daily).map((r) => [r[0], r[1]]));
      return { label: c.name, data: days.map((d) => m[d] ?? null), borderColor: css(pal[i % pal.length]), borderWidth: 2, pointRadius: 2, tension: 0.25, spanGaps: true }; }) },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: ink, boxWidth: 10, font: { size: 11 } } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, font: mono, callback: (v) => v >= 1000 ? (v / 1000).toFixed(0) + "k" : v } } } } });
  const rows = g === "live" ? chans.flatMap((c) => c.live.map((v) => ({ ...v, ch: c.name }))).sort((a, b) => b.published.localeCompare(a.published)).slice(0, 15)
    : chans.map((c) => ({ ch: c.name, title: (c.recent[0]?.short ? "Short · " : "") + (c.recent[0]?.title ?? ""), video: c.recent[0]?.video, views: c.median_views, published: c.recent[0]?.published, median: 1 }));
  $("#yt-list").innerHTML = (days.length < 2 ? `<li class="noimg" style="cursor:default"><div class="t"><small>Daily views start showing after a second day of logs.</small></div><div></div></li>` : "") +
    rows.map((v) => `<li class="noimg"><a href="https://www.youtube.com/watch?v=${esc(v.video)}" target="_blank" rel="noopener"><div class="t">${esc(v.ch)}<small>${esc(v.title || "")}</small></div>
      <div class="v">${(v.views ?? 0).toLocaleString()}<small>${v.median ? "median views" : fmtDay(v.published)}</small></div></a></li>`).join("");
}

// ---------- Set detail ----------
const sdState = { src: "tcg", days: 30, show: { price: 1, supply: 1, sales: 1, signals: 1 } };
const SD_SIG = { buy: ["rgba(61,214,140,.13)", "#3dd68c", "BUY"], watch: ["rgba(232,185,49,.12)", "#e8b931", "WATCH"], neutral: ["rgba(165,150,191,.06)", "#a596bf", "NEUTRAL"] };
function sdSignals(win, w) {
  const L = Math.ceil(7 / w), sold7 = (i) => win.slice(Math.max(0, i - L + 1), i + 1).reduce((a, x) => a + (x.sold ?? 0), 0);
  return win.map((x, i) => {
    const then = i >= L ? win[i - L].supply : null;
    if (x.supply == null || then == null || i < 2 * L) return null;
    const perDay = sold7(i) / (L * w), n = (sold7(i) > sold7(i - L)) + (x.supply <= then * 0.9) + (perDay > 0 && x.supply / perDay < 25);
    return n === 3 ? "buy" : n === 2 ? "watch" : "neutral";
  });
}
const sdBands = { id: "sdBands", beforeDatasetsDraw(chart) {
  const sig = chart.config.options.sdSig; if (!sig || !sdState.show.signals) return;
  const x = chart.scales.x, a = chart.chartArea, c = chart.ctx, half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2 || 0;
  c.save();
  for (let i = 0; i < sig.length;) { let j = i; while (j + 1 < sig.length && sig[j + 1] === sig[i]) j++;
    if (sig[i]) { const [fill, line, label] = SD_SIG[sig[i]], x0 = Math.max(x.getPixelForValue(i) - half, a.left), x1 = Math.min(x.getPixelForValue(j) + half, a.right);
      c.fillStyle = fill; c.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
      c.strokeStyle = line; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(x0, a.top); c.lineTo(x0, a.bottom); c.stroke();
      if (x1 - x0 > 16) { c.save(); c.translate(x0 + 14, a.top + (a.bottom - a.top) * 0.45); c.rotate(-Math.PI / 2); c.fillStyle = line; c.globalAlpha = 0.75;
        c.font = "600 13px ui-monospace, Menlo, monospace"; c.textAlign = "center"; c.fillText(label, 0, 0); c.restore(); } }
    i = j + 1; }
  c.restore(); } };
function sdWindows(s) {
  // TCGplayer + eBay together: TCGplayer's sales buckets (3-day for 3M, weekly beyond); supply = boxes listed within 20% on both
  // (each one's last daily log in the bucket), sold = TCGplayer + eBay sales in the bucket; price = TCGplayer market, or eBay's
  // median sale when TCGplayer barely trades
  const w = sdState.days && sdState.days <= 90 ? 3 : 7, today = isoDay(Date.now()), cut = sdState.days ? isoDay(Date.now() - sdState.days * 864e5) : "";
  const pcm = Object.fromEntries(s.pc_months || []), pcAt = (d) => pcm[d.slice(0, 7)] ?? null;  // PriceCharting month, where eBay has no sales logged
  const ebayFrom = s.sales_ebay?.[0]?.[0] ?? "9";
  const thin = thinTcg(s), both = (a, b) => a == null && b == null ? null : (a ?? 0) + (b ?? 0);
  const lastIn = (from, to, i) => { const xs = s.supply.filter((x) => x[0] >= from && x[0] < to && x[i] != null); return xs.length ? xs.at(-1)[i] : null; };
  const bk = (s["sales" + w] || []).filter((r) => isoDay(dts(r[0]) + w * 864e5) <= today && r[0] >= cut);
  const win = bk.map((r, i) => { const end = bk[i + 1]?.[0] ?? isoDay(dts(r[0]) + w * 864e5);
    const es = (s.sales_ebay || []).filter((x) => x[0] >= r[0] && x[0] < end), meds = es.map((x) => x[2]).sort((a, b) => a - b);
    // sold = TCGplayer (a full year of it); eBay sold only from the first day our eBay log has, shown as its own stacked bar
    return { label: r[0], supply: both(lastIn(r[0], end, 1), lastIn(r[0], end, 4)), all: lastIn(r[0], end, 3), sold: r[1], esold: end > ebayFrom ? es.reduce((a, x) => a + x[1], 0) : null,
             price: thin ? (meds.length ? meds[Math.floor(meds.length / 2)] : pcAt(r[0])) : r[2] }; });
  // past TCGplayer's year: one entry per week back to the range start (or PriceCharting's first month), price only
  const first = bk[0]?.[0] ?? today, start = cut || (s.pc_months?.[0]?.[0] ? s.pc_months[0][0] + "-01" : first);
  const pre = []; for (let t = dts(first) - 7 * 864e5; isoDay(t) >= start; t -= 7 * 864e5) pre.unshift({ label: isoDay(t), supply: null, all: null, sold: null, esold: null, price: null });
  win.unshift(...pre);
  win.forEach((x) => { x.pc = pcAt(x.label); });
  const lastEnd = bk.length ? isoDay(dts(bk.at(-1)[0]) + w * 864e5) : "", tail = s.supply.filter((x) => x[0] >= lastEnd && (x[1] != null || x[4] != null));
  if (tail.length) win.push({ label: tail.at(-1)[0], supply: both(tail.at(-1)[1], tail.at(-1)[4]), all: tail.at(-1)[3], sold: null, price: thin ? null : tail.at(-1)[5], pc: pcAt(tail.at(-1)[0]) });
  return { win, w };
}
function drawSD(s) {
  $("#sd-range").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", +b.dataset.d === sdState.days); b.onclick = () => { sdState.days = +b.dataset.d; drawSD(s); }; });
  const { win, w } = sdWindows(s), sig = sdSignals(win, w), sh = sdState.show;
  const sold = win.reduce((a, x) => a + (x.sold ?? 0), 0), esold = win.reduce((a, x) => a + (x.esold ?? 0), 0);
  const from = s.sales_ebay?.[0]?.[0];
  $("#sd-sold").innerHTML = `≈ <b>${(sold + esold).toLocaleString()}</b> sold (TCGplayer + eBay${from ? `, eBay logged from ${mdY(from)}` : ""}) · ${win.length} ${w === 7 ? "weeks" : "3-day windows"}`;
  $("#sd-legend").innerHTML = [["price", "Price", "--up"], ["supply", "Supply", "--swsh"], ["sales", "Sales volume", "--accent"], ["signals", "Signals", "--up"]]
    .map(([k, n, c]) => `<label style="--c:${css(c)}"><input type="checkbox" data-k="${k}" ${sh[k] ? "checked" : ""}>${n}</label>`).join("");
  $("#sd-legend").querySelectorAll("input").forEach((x) => x.onchange = () => { sh[x.dataset.k] = x.checked ? 1 : 0; drawSD(s); });
  const grid = css("--line"), ink = css("--muted"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  draw("sd", $("#sd-chart"), { type: "bar", data: { labels: win.map((x) => x.label), datasets: [
      { type: "line", label: "Price", data: win.map((x) => x.price), hidden: !sh.price, borderColor: css("--up"), borderWidth: 2.4, pointRadius: 0, tension: 0.3, spanGaps: true, yAxisID: "y" },
      { type: "line", label: "PriceCharting (eBay, monthly)", data: win.map((x) => x.pc), hidden: !sh.price, borderColor: css("--accent"), borderWidth: 1.6, borderDash: [4, 3], pointRadius: 0, tension: 0.25, spanGaps: true, yAxisID: "y" },
      // all TCGplayer listings at any price, own axis: the 20% band rides up with a rising price and hides a squeeze (2026-12-26)
      { type: "line", label: "All TCGplayer listings", data: win.map((x) => x.all), hidden: !sh.supply, borderColor: "rgba(255,120,90,.95)", borderWidth: 2, borderDash: [2, 2], pointRadius: 2, spanGaps: true, yAxisID: "y2" },
      { label: "Supply", data: win.map((x) => x.supply), hidden: !sh.supply, stack: "supply", backgroundColor: "rgba(91,155,255,.55)", borderColor: "rgba(91,155,255,.9)", borderWidth: 1, yAxisID: "y1", barPercentage: 0.9, categoryPercentage: 0.75 },
      { label: "Sold", data: win.map((x) => x.sold == null && x.esold == null ? null : (x.sold ?? 0) + (x.esold ?? 0)), hidden: !sh.sales, stack: "sold", backgroundColor: "rgba(232,185,49,.6)", borderColor: "rgba(232,185,49,.95)", borderWidth: 1, yAxisID: "y1", barPercentage: 0.9, categoryPercentage: 0.75 }] },
    plugins: [sdBands], options: { sdSig: sig, responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => it.length ? fmtDay(it[0].label) + (sig[it[0].dataIndex] ? " · " + SD_SIG[sig[it[0].dataIndex]][2] : "") : "",
        label: (it) => `${it.dataset.label}${w > 1 && it.dataset.label.startsWith("Sold") ? (w === 7 ? " (week)" : " (3 days)") : ""}: ${it.dataset.yAxisID === "y" ? usd(it.parsed.y) : it.parsed.y}` } } },
      scales: { x: { stacked: true, grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
        y: { position: "left", beginAtZero: true, grid: { color: grid }, ticks: { color: css("--up"), font: mono, maxTicksLimit: 6, callback: (v) => "$" + v } },
        y2: { display: false, beginAtZero: false, grace: "30%" },
        y1: { position: "right", stacked: true, beginAtZero: true, grid: { display: false }, ticks: { color: ink, font: mono, maxTicksLimit: 6, precision: 0 } } } } });
}
function meter(parts, max, color) {
  return `<div class="meter">${parts.map(([n, v, m]) => `<div class="row"><span>${n}</span><div class="bar"><i style="width:${v == null ? 0 : Math.round(v / m * 100)}%;--c:${color}"></i></div><b>${v == null ? "–" : (+v).toFixed(m < 5 ? (Number.isInteger(v) ? 0 : 1) : 1)}/${m}</b></div>`).join("")}</div>`;
}
function renderSet(pid) {
  const s = S.sets.find((x) => String(x.pid) === String(pid)); if (!s) { location.hash = ""; return; }
  const c = s.cards || {}, sp = s.score_parts, gp = s.signal_parts;
  const tcgUrl = `https://www.tcgplayer.com/product/${s.pid}`, ebayUrl = "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(`${short(s)} ${s.kind} sealed`) + "&LH_PrefLoc=1";
  const top = c.top || [], shares = top.map((x) => x.price / (c.set_value || 1));
  $("#view-set").innerHTML = `
    <button class="back" onclick="history.length > 1 ? history.back() : (location.hash = '')">‹ Back</button>
    <div class="set-head"><img src="${esc(s.img)}" alt=""><div><h1>${esc(short(s))}</h1><div class="s">${esc(s.set)} · ${s.kind} · released ${s.published.slice(0, 7)}</div>${badges(s)}</div></div>
    <div class="stats">
      <div><small>Price (${s.price_src === "tcg" ? "TCGplayer, few recent sales" : `eBay sales, ${s.price_src === "ebay14" ? 14 : 30} days`})</small><b>${usd(s.market)} <small>${s.price_src === "tcg" ? "" : `${s.price_n} sales`}${s.last_sale ? ` · last ${usd(s.last_sale[1])} on ${s.last_sale[0].slice(5)}` : ""}</small></b></div>
      <div><small>TCGplayer market (listed)</small><b>${usd(s.tcg_market ?? s.market)}</b></div>
      <div><small>eBay sold, 30 days</small><b>${s.ebay30 ? `${usd(s.ebay30.median)} <small>${s.ebay30.n} sales · ${usd(s.ebay30.lo)}–${usd(s.ebay30.hi)}</small>` : "—"}</b></div>
      <div><small>4 weeks · 12 weeks</small><b><span class="${cls(s.chg4w)}">${pct(s.chg4w, 1)}</span> · <span class="${cls(s.chg12w)}">${pct(s.chg12w, 1)}</span></b></div>
      <div><small>× MSRP</small><b>${s.x_msrp ? s.x_msrp.toFixed(1) + "×" : "—"}</b></div>
      <div><small>1 year</small><b class="${cls(s.chg52w)}">${pct(s.chg52w, 0)}</b></div>
      <div><small>Listed within 20% (TCGplayer + eBay)</small><b>${s.units ?? "—"} <small>${s.units != null ? `${s.units_tcg ?? 0} + ${s.units_ebay ?? 0}` : ""}</small></b></div>
      <div><small>Sold, 4 weeks (TCGplayer + eBay)</small><b>${s.sold4w + (s.ebay_sold4w || 0)} <small>${s.sold4w} + ${s.ebay_sold4w || 0}</small></b></div>
      <div><small>Days of stock</small><b>${s.days_stock ?? "—"}</b></div>
      <div><small>TCGplayer sales trend (4 wks vs 4 before)</small><b class="${cls(s.sold_prev4w ? s.sold4w / s.sold_prev4w - 1 : null)}">${s.sold_prev4w ? pct(s.sold4w / s.sold_prev4w - 1) : "—"}</b></div>
      <div><small>eBay sold, last 14 days</small><b>${s.ebay_sold14 || "—"}</b></div>
      <div><small>eBay median sale vs TCGplayer</small><b>${usd(s.ebay_median14)} <small class="${s.ebay_gap < 0 ? "up" : "down"}">${s.ebay_gap != null ? pct(s.ebay_gap) : ""}</small></b></div>
      <div><small>Per pack</small><b>${usd(s.market / (PACKS[s.kind] || 9))}</b></div>
      <div><small>Set value ÷ box price</small><b>${c.set_value ? (c.set_value / s.market).toFixed(1) + "×" : "—"}</b></div>
    </div>
    <div class="links"><a href="${tcgUrl}" target="_blank" rel="noopener">TCGplayer</a><a href="${ebayUrl}" target="_blank" rel="noopener">eBay (US)</a></div>
    <div class="panel">
      <div class="panel-head"><h2>Price, supply &amp; demand</h2></div>
      <div class="sd-bar">
        <div class="seg-toggle" id="sd-range"><button data-d="30">1M</button><button data-d="90">3M</button><button data-d="180">6M</button><button data-d="365">1Y</button><button data-d="1096">3Y</button><button data-d="0">All</button></div></div>
      <div class="sd-sold" id="sd-sold" style="margin-top:6px"></div>
      <div class="chart-box tall"><canvas id="sd-chart"></canvas></div>
      <div class="sd-legend" id="sd-legend"></div>
      <p class="note">Price = TCGplayer weekly (last year); dashed = PriceCharting monthly from eBay sales (years back). Supply = boxes listed within 20% of market on TCGplayer + eBay, logged daily since Dec 2026; the dotted orange line is every TCGplayer listing at any price (its own scale), which shows a squeeze the 20% band can hide. Sold = TCGplayer, plus eBay from when our eBay log starts.</p>
    </div>
    <div class="panel" id="set-ladder" hidden><div class="panel-head"><h2>Supply wall</h2><span class="hint" id="lad-hint"></span></div>
      <div class="stats" id="lad-stats"></div>
      <div class="chart-box"><canvas id="lad-chart"></canvas></div>
      <p class="note">Every live TCGplayer listing, boxes per 5% price step vs market. What has to sell before the price can climb.</p></div>
    <div class="panel" id="set-gt" hidden><div class="panel-head"><h2>Search interest</h2><span class="hint">Google, US, 90 days · 100 = busiest day</span></div>
      <div class="chart-box short"><canvas id="set-gt-chart"></canvas></div></div>
    <div class="two">
      <div class="panel"><div class="panel-head"><h2>Set quality</h2><span class="badge ${s.tier}">${s.tier}</span></div>
        <div class="big-score"><b class="stars">${stars(s.score)}</b><span>${s.score.toFixed(1)} of 10 · hold value</span></div>
        <div class="meter">${[["Chase", sp.chase], ["Depth", sp.depth], ["Growth", sp.growth], ["Scarcity", sp.scarcity]].map(([n, v]) =>
          v == null ? `<div class="row"><span>${n}</span><span class="note">too new to judge, not counted</span><b>—</b></div>`
            : `<div class="row"><span>${n}</span><span class="stars">${stars(v * 4)}</span><b>${(v * 4).toFixed(1)}/10</b></div>`).join("")}</div></div>
      <div class="panel"><div class="panel-head"><h2>Buy signal</h2><span class="badge ${s.signal_tier}">${s.signal_tier}</span></div>
        <div class="big-score"><b>${s.signal}</b><span>of 10 · timing</span></div>
        ${meter([["Demand", gp.demand, 3], ["Supply", gp.supply, 3], ["Stock", gp.stock, 2], ["Price", gp.price, 2]], 3, css("--buy"))}
        ${gp.supply == null ? `<p class="note">Supply part needs a week of daily logs.</p>` : ""}</div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Chase cards</h2><span class="hint">${c.cards ?? "—"} cards · ${usd(c.set_value)} for one of each</span></div>
      <div class="stats">
        <div><small>Top card</small><b>${usd(c.top1)}</b></div><div><small>10th best card</small><b>${usd(c.tenth)}</b></div>
        <div><small>Top 10 = of set value</small><b>${c.top10_share != null ? Math.round(c.top10_share * 100) + "%" : "—"}</b></div><div><small>Cards $100+ / $20+</small><b>${c.over_100 ?? "—"} / ${c.over_20 ?? "—"}</b></div>
      </div>
      <div class="conc">${shares.map((v, i) => `<i style="width:${(v * 100).toFixed(2)}%;background:hsl(${265 - i * 14} 70% ${72 - i * 3}%)" title="${esc(top[i].name)}"></i>`).join("")}</div>
      ${s.stars?.length ? `<p class="note">Star Pokémon in the top 10: <b style="color:var(--ink)">${s.stars.map(esc).join(", ")}</b></p>` : ""}
      <p class="note">${c.top10_share >= 0.8 ? "Carried by one or two chase cards." : c.top10_share <= 0.55 ? "Value spread across many cards: deep set." : "Some depth past the top chases."}</p>
      <div class="cardgrid">${top.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(x.img.replace("_200w", "_400w"))}" alt=""><div class="t">${esc(x.name)}</div><div class="s">${usd(x.price)} · ${esc(x.number)}</div></a>`).join("")}</div>
    </div>`;
  drawSD(s);
  setTrends(s);
  setLadder(s);
}
async function setLadder(s) {
  if (LAD === null) { try { LAD = await (await fetch("../ladder.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { LAD = false; } }
  const L = LAD && LAD[s.pid]; if (!L) return;
  $("#set-ladder").hidden = false;
  $("#lad-hint").textContent = new Date(L.at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  $("#lad-stats").innerHTML = `<div><small>At or under market</small><b>${L.cum0}</b></div><div><small>Under market +10%</small><b>${L.cum10}</b></div>
    <div><small>Under market +20%</small><b>${L.cum20}</b></div><div><small>All listed (boxes)</small><b>${L.boxes.toLocaleString()}</b></div>`;
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  draw("lad", $("#lad-chart"), { type: "bar", data: { labels: L.steps.map((x) => x[0]), datasets: [{ label: "Boxes", data: L.steps.map((x) => x[1]),
      backgroundColor: L.steps.map((x) => x[0] < 0 ? "rgba(61,214,140,.6)" : x[0] < 0.1 ? "rgba(232,185,49,.6)" : "rgba(91,155,255,.5)"), borderRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: {
        title: (it) => { const v = +it[0].label; return `${usd(L.market * (1 + v))}–${usd(L.market * (1 + v + 0.05))} (${v >= 0 ? "+" : ""}${Math.round(v * 100)}% to ${v + 0.05 >= 0 ? "+" : ""}${Math.round((v + 0.05) * 100)}%)`; },
        label: (it) => `${it.parsed.y} boxes, ${L.steps[it.dataIndex][2]} listings` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 7, callback: function (v) { const x = +this.getLabelForValue(v); return (x > 0 ? "+" : "") + Math.round(x * 100) + "%"; } } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, font: mono, precision: 0 } } } } });
}
async function setTrends(s) {
  if (GT === null) { try { GT = await (await fetch("../set_trends.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { GT = false; } }
  const n = short(s), raw = GT && GT.series[n]; if (!raw) return;
  const peak = Math.max(...raw.filter((v) => v != null)) || 1, ser = raw.map((v) => v == null ? null : v / peak * 100);  // 100 = this set's busiest day
  $("#set-gt").hidden = false;
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  const avg = ser.map((_, i) => { const w = ser.slice(Math.max(0, i - 6), i + 1).filter((v) => v != null); return w.length ? w.reduce((a, v) => a + v, 0) / w.length : null; });
  draw("setgt", $("#set-gt-chart"), { type: "line", data: { labels: GT.days, datasets: [
      { label: "Daily", data: ser, borderColor: "rgba(165,150,191,.45)", borderWidth: 1, pointRadius: 0, tension: 0.2 },
      { label: "7-day avg", data: avg, borderColor: css("--sv"), borderWidth: 2.2, pointRadius: 0, tension: 0.3 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, font: mono, maxTicksLimit: 4 } } } } });
}

// ---------- Compare ----------
const cmp = { ids: [], mode: "price" };
function renderCompare() {
  if (!cmp.ids.length) cmp.ids = S.sets.filter((s) => /Prismatic|Crown Zenith|Ascended|Evolving Skies/.test(s.name)).map((s) => s.pid).slice(0, 4);
  const pick = cmp.ids.map((id) => S.sets.find((s) => s.pid === id)).filter(Boolean);
  $("#cmp-add").innerHTML = `<option value="">+ Add a set</option>` + [...S.sets].sort((a, b) => short(a).localeCompare(short(b)))
    .filter((s) => !cmp.ids.includes(s.pid)).map((s) => `<option value="${s.pid}">${esc(short(s))} (${s.era} ${kindShort(s)})</option>`).join("");
  $("#cmp-add").onchange = (e) => { if (e.target.value) { cmp.ids = [...cmp.ids, +e.target.value].slice(-4); renderCompare(); } };
  const pal = ["--sv", "--swsh", "--accent", "--up"];
  $("#cmp-chips").innerHTML = pick.map((s, i) => `<button data-id="${s.pid}" class="on" style="background:${css(pal[i])};color:#130b1f">${esc(short(s))} ✕</button>`).join("");
  $("#cmp-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { cmp.ids = cmp.ids.filter((x) => x !== +b.dataset.id); renderCompare(); });
  $("#cmp-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === cmp.mode); b.onclick = () => { cmp.mode = b.dataset.m; renderCompare(); }; });
  const weeks = [...new Set(pick.flatMap((s) => s.sales7.map((r) => r[0])))].sort().slice(0, -1);
  const ds = pick.map((s, i) => { const m = Object.fromEntries(s.sales7.map((r) => [r[0], r])), base = s.sales7.find((r) => r[2] > 0)?.[2];
    return { label: short(s), borderColor: css(pal[i]), backgroundColor: css(pal[i]), borderWidth: 2.2, pointRadius: 0, tension: 0.3, spanGaps: true,
      data: weeks.map((w) => { const r = m[w]; if (!r) return null; return cmp.mode === "sold" ? r[1] : cmp.mode === "index" ? (r[2] && base ? (r[2] / base - 1) * 100 : null) : r[2] || null; }) }; });
  const ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  const fmt = (v) => cmp.mode === "price" ? usd(v) : cmp.mode === "index" ? (v > 0 ? "+" : "") + Math.round(v) + "%" : v;
  draw("cmp", $("#cmp-chart"), { type: "line", data: { labels: weeks, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => it.length ? "Week of " + fmtDay(it[0].label) : "", label: (it) => `${it.dataset.label}: ${fmt(it.parsed.y)}` } } },
    scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
      y: { type: "linear", grid: { color: grid }, ticks: { color: ink, font: mono, maxTicksLimit: 7, callback: fmt } } } } });
}

// ---------- Rip ----------
async function renderRip() {
  if (RIP === null) { try { RIP = await (await fetch("../rip.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { RIP = false; } }
  if (!RIP || !RIP.sets.length) { $("#rip-prods").innerHTML = `<li class="noimg"><div class="t"><small>No rip data yet.</small></div><div></div></li>`; return; }
  state.rip ||= RIP.sets[0].set;
  const s = RIP.sets.find((x) => x.set === state.rip) || RIP.sets[0];
  $("#rip-sets").innerHTML = RIP.sets.map((x) => `<button data-k="${esc(x.set)}" class="${x.set === s.set ? "on" : ""}">${esc(x.set)}</button>`).join("");
  $("#rip-sets").querySelectorAll("button").forEach((b) => b.onclick = () => { state.rip = b.dataset.k; renderRip(); });
  $("#rip-at").textContent = new Date(RIP.at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const P = s.products.filter((p) => p.price), best = [...P].sort((a, b) => a.per_pack - b.per_pack)[0];
  const sir = s.tiers.find((t) => /Special Illustration/.test(t.label));
  $("#rip-pulse").innerHTML = [["Avg pack value", usd(s.ev_pack), "hits + guaranteed slot"], ["Cheapest per pack", usd(best.per_pack), best.label],
    ["SIR odds", sir ? "1 in " + sir.odds : "—", "per pack"], ["Pack price", usd(P.find((p) => p.packs === 1)?.price), "loose, TCGplayer"]]
    .map(([k, v, sub]) => `<div><small>${k}</small><b>${v}</b><div class="sub2">${esc(sub)}</div></div>`).join("");
  $("#rip-prods").innerHTML = [...P].sort((a, b) => a.per_pack - b.per_pack).map((p) => `<li><img loading="lazy" src="${esc(p.img)}" alt="">
    <div class="t">${esc(p.label)} · ${usd(p.price)}<small>${p.packs} pack${p.packs > 1 ? "s" : ""}${p.bonus ? " + Classic pack" : ""} · ${Math.round(p.p_sir * 100)}% SIR chance · ${pct(p.chg4w)} 4w</small></div>
    <div class="v">${usd(p.per_pack)}<small>back ~${Math.round(p.ret * 100)}%</small></div></li>`).join("");
  $("#rip-pnote").textContent = "Per pack = (price − bonus pack value) ÷ packs. \"Back\" = average card value you pull ÷ price; promos and accessories not counted.";
  const pal = ["--muted", "--sv", "--accent", "--up", "--swsh"], ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  const days = [...new Set(P.flatMap((p) => p.weeks.map((w) => w[0])))].sort().slice(-20);
  draw("rip", $("#rip-chart"), { type: "line", data: { labels: days, datasets: [
    ...P.map((p, i) => { const m = Object.fromEntries(p.weeks.map((w) => [w[0], (w[2] - (p.bonus || 0)) / p.packs]));
      return { label: p.label, data: days.map((d) => m[d] != null ? +m[d].toFixed(2) : null), borderColor: css(pal[i % pal.length]), borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true }; }),
    { label: "Avg pack value", data: days.map(() => s.ev_pack), borderColor: css("--down"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: ink, boxWidth: 10, font: { size: 11 } } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${usd(c.parsed.y)}` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { return mdY(this.getLabelForValue(v)); } } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, font: mono, callback: (v) => "$" + v } } } } });
  $("#rip-ev").textContent = `avg pack ${usd(s.ev_pack)}`;
  $("#rip-tiers").innerHTML = [`<li class="noimg"><div class="t">${esc(s.base.name)}<small>every pack · avg ${usd(s.base.avg)}</small></div><div class="v">${usd(s.base.avg)}<small>per pack</small></div></li>`,
    ...s.tiers.map((t) => `<li>${t.top ? `<img loading="lazy" src="${esc(t.top.img)}" alt="">` : "<span></span>"}<div class="t">${esc(t.label)} · 1 in ${t.odds.toLocaleString()}
      <small>${t.cards} cards · avg ${usd(t.avg)}${t.top ? " · best " + esc(t.top.name) + " " + usd(t.top.price) : ""}</small></div><div class="v">${usd(t.ev)}<small>per pack</small></div></li>`)].join("");
  $("#rip-src").textContent = `Odds: ${s.source}. ${s.note} Card prices: TCGplayer market.`;
  $("#rip-chase").innerHTML = s.chase.map((c) => `<a><img loading="lazy" src="${esc(c.img)}" alt=""><div class="t">${esc(c.name)}</div><div class="s">${usd(c.price)} · ${esc(c.rarity)}</div></a>`).join("");
}

// ---------- today (the 8 AM brief, pmt.brief) ----------
let BRIEF = null;
async function renderToday() {
  if (BRIEF === null) { try { BRIEF = await (await fetch("../brief.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { BRIEF = false; } }
  const b = BRIEF; if (!b) { $("#today-read").textContent = "No brief yet."; return; }
  $("#today-at").textContent = new Date(b.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  $("#today-read").innerHTML = `<b>${esc(b.read)}</b>${b.pause_days > 0 ? `<small>Your buying pause: ${b.pause_days} days left (Jan 12).</small>` : ""}`;
  const p = b.psa, x = b.sealed;
  $("#today-pulse").innerHTML = [
    ["PSA 10s vs summer", pct(p.vs_summer, 0), cls(p.vs_summer), `peak ${pct(p.peak, 0)}`],
    ["PSA 10 sales, 4 wks", pct(p.volume_4w, 0), cls(p.volume_4w), `${pct(p.volume_from_peak, 0)} from peak week`],
    ["S&V PSA 10s vs summer", pct(p.sv_vs_summer, 0), cls(p.sv_vs_summer), ""],
    ["Modern sealed, 4 wks", pct(x.chg4w, 1), cls(x.chg4w), `1 wk ${pct(x.chg1w, 1)}`],
  ].map(([k, v, c, sub]) => `<div><small>${k}</small><b class="${c}">${v}</b><small>${sub}</small></div>`).join("");
  const row = (f) => `<li data-id="${f.pid}"><img loading="lazy" src="${esc(f.img)}" alt=""><div class="t">${esc(f.name.replace(/ Elite Trainer Box/, " ETB").replace(/ Ultra-Premium Collection/, " UPC"))}
    <small>${f.units ?? "—"} listed${f.units_dd != null ? ` (${f.units_dd > 0 ? "+" : ""}${f.units_dd} today)` : f.market_jump ? " (TCGplayer price jumped, skip today's change)" : ""} · ${f.days_stock ?? "—"} days of stock · ${f.sold4w} sold / 4 wks${f.ebay30 ? ` · eBay ${usd(f.ebay30)}` : ""}</small></div>
    <div class="v">${usd(f.market)}<small><span class="${cls(f.chg4w)}">${pct(f.chg4w, 1)} 4w</span> · <span class="${cls(f.chg1w)}">${pct(f.chg1w, 1)} wk</span></small><small>${f.signal_tier} ${f.signal}</small></div></li>`;
  $("#today-focus").innerHTML = b.focus.map(row).join("");
  $("#today-up").innerHTML = x.up.map(row).join("");
  $("#today-down").innerHTML = x.down.map(row).join("");
  $("#today-buy").textContent = x.buy.length ? `BUY signals: ${x.buy.join(", ")} · ${x.watch} on WATCH` : `No BUY signals · ${x.watch} on WATCH`;
  ["#today-focus", "#today-up", "#today-down"].forEach((id) => bindRows($(id)));
}

// ---------- Magic (Universes Beyond vs Lord of the Rings, pmt.ub_index) ----------
let UB = null;
async function renderMagic() {
  if (UB === null) { try { UB = await (await fetch("../ub.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { UB = false; } }
  if (!UB || !UB.sets.length) { $("#ub-sets").innerHTML = `<li class="noimg"><div class="t"><small>No Magic data yet.</small></div><div></div></li>`; return; }
  state.ub ||= "box"; state.ubPick ||= UB.guide;
  $("#ub-at").textContent = "months since release · " + new Date(UB.at + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  $("#ub-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.k === state.ub); b.onclick = () => { state.ub = b.dataset.k; renderMagic(); }; });
  const key = state.ub, guide = UB.sets.find((s) => s.slug === UB.guide), sets = UB.sets.filter((s) => s[key].length);
  const maxAge = Math.max(...sets.map((s) => s[key].at(-1)[0])), ages = [...Array(maxAge + 1).keys()];
  const pal = ["--sv", "--swsh", "--up", "--mega", "--jp", "--hgss", "--xysm"], ink = css("--muted"), grid = css("--line"), mono = { family: "ui-monospace, Menlo, monospace", size: 11 };
  const fmt = (v) => key === "box" ? usd(v) : Math.round(v);
  let i = 0;
  draw("ub", $("#ub-chart"), { type: "line", data: { labels: ages, datasets: sets.map((s) => {
    const m = Object.fromEntries(s[key]), g = s.slug === UB.guide;
    return { label: s.name, data: ages.map((a) => m[a] ?? null), borderColor: g ? css("--accent") : css(pal[i++ % pal.length]), borderWidth: g ? 3.5 : 1.5,
      pointRadius: 0, tension: 0.25, spanGaps: true, order: g ? 0 : 1 }; }) },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: ink, boxWidth: 10, font: { size: 11 } } }, tooltip: { callbacks: { title: (it) => it.length ? `Month ${it[0].label}` : "", label: (c) => `${c.dataset.label}: ${fmt(c.parsed.y)}` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: mono, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, callback: function (v) { return this.getLabelForValue(v) + "m"; } } },
        y: { type: "logarithmic", grid: { color: grid }, ticks: { color: ink, font: mono, maxTicksLimit: 7, callback: (v) => fmt(v) } } } } });
  $("#ub-note").textContent = key === "box"
    ? "Collector booster box or display, PriceCharting monthly, log scale so a $400 box and a $1,200 box climb at comparable slopes. LOTR's early months are left out: PriceCharting tracked a different product there."
    : "Average monthly change of each set's top chase PSA 10s (sold at least a few times a month), chained; 100 = first month 3+ cards traded. Thin sales, so read the direction, not the exact level.";
  const at = (pts, age) => { let v = null; for (const [a, x] of pts) if (a <= age) v = x; return v; };
  const chg = (pts, age, back) => { const a = at(pts, age), b = at(pts, age - back); return a && b && age - back >= pts[0][0] ? a / b - 1 : null; };
  $("#ub-sets").innerHTML = UB.sets.map((s) => {
    const nowBox = s.box.at(-1)?.[1], low = s.box.length ? Math.min(...s.box.map((p) => p[1])) : null;
    const g6 = chg(guide.box, s.age, 6), s6 = chg(s.box, s.age, 6), p = s.psa.at(-1)?.[1];
    return `<li class="noimg"><div class="t">${esc(s.name)}${s.slug === UB.guide ? " · guide" : ""}<small>${s.age} months old · ${s.box_name ? esc(s.box_name) + " " + usd(nowBox) + (low ? ` · ${pct(nowBox / low - 1)} above its low` : "") : "no collector box tracked"}${p ? ` · PSA 10 index ${Math.round(p)}` : ""}</small></div>
      <div class="v"><span class="${cls(s6)}">${pct(s6)}</span><small>box, 6 mo</small>${s.slug !== UB.guide ? `<small>LOTR then ${g6 == null ? "—" : pct(g6)}</small>` : ""}</div></li>`; }).join("");
  const withCards = UB.sets.filter((s) => s.top.length);
  $("#ub-pick").innerHTML = withCards.map((s) => `<button data-k="${esc(s.slug)}" class="${s.slug === state.ubPick ? "on" : ""}">${esc(s.name)}</button>`).join("");
  $("#ub-pick").querySelectorAll("button").forEach((b) => b.onclick = () => { state.ubPick = b.dataset.k; renderMagic(); });
  const pick = withCards.find((s) => s.slug === state.ubPick) || withCards[0];
  $("#ub-cards").innerHTML = pick.top.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener"><img loading="lazy" src="../${esc(c.img)}" alt="">
    <div class="t">${esc(c.name.replace(/ #\d+.*$/, ""))}</div><div class="s">PSA 10 ${usd(c.psa10)}${c.pop != null ? " · pop " + c.pop : ""}</div>
    <div class="s">${c.chg12 != null ? `<span class="${cls(c.chg12)}">${pct(c.chg12)}</span> 12 mo · ` : ""}${esc(c.volume)}</div></a>`).join("");
}

// ---------- routing ----------
const VIEWS = ["sets", "movers", "signals", "hype", "rip", "compare", "today", "magic"];
function route() {
  const h = location.hash.slice(1), isSet = h.startsWith("set="), view = isSet ? "set" : VIEWS.includes(h) ? h : "sets";
  document.querySelectorAll(".view").forEach((v) => v.hidden = v.id !== "view-" + view);
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  if (view === "sets") renderSets(); else if (view === "movers") renderMovers(); else if (view === "signals") renderSignals();
  else if (view === "hype") renderHype(); else if (view === "set") renderSet(h.slice(4)); else if (view === "compare") renderCompare(); else if (view === "rip") renderRip(); else if (view === "today") renderToday(); else if (view === "magic") renderMagic();
  if (isSet) window.scrollTo(0, 0);
}
document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => { location.hash = b.dataset.view === "sets" ? "" : b.dataset.view; if (b.dataset.view === "sets") route(); });
window.addEventListener("hashchange", route);
(async () => {
  S = await (await fetch("../sets.json?v=" + Date.now(), { cache: "no-store" })).json();
  $("#updated").textContent = "updated " + new Date(S.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  route();
})();
