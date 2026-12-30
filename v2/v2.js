// Sealed Lab (V2): every set's booster box (ETB when there's no box), supply & demand, scored daily.
// Data: ../sets.json (pmt.set_supply), ../youtube.json (pmt.youtube), ../set_trends.json (pmt.set_trends, optional).
// Layout (design spec 2026-12-27): every list row is a summary that expands in place; charts and explainers sit in folds.
const $ = (s) => document.querySelector(s);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const usd = (v) => v == null ? "—" : "$" + (v >= 100 ? Math.round(v).toLocaleString() : (+v).toFixed(2));
// a change that rounds to zero prints as "0%" and is neutral, never green/red
const pct = (v, d = 0) => { if (v == null) return "—"; const r = (v * 100).toFixed(d); return +r === 0 ? (0).toFixed(d) + "%" : (v > 0 ? "+" : "") + r + "%"; };
const cls = (v, d = 1) => v == null || +(v * 100).toFixed(d) === 0 ? "flat" : v > 0 ? "up" : "down";
const chg = (v, d = 1, suf = "") => `<span class="${cls(v, d)}">${pct(v, d)}${suf}</span>`;
const dts = (d) => Date.parse(d + "T00:00:00Z");
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const fmtDay = (d) => new Date(dts(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monYr = (d) => new Date(dts(d.length === 7 ? d + "-01" : d)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) + " '" + d.slice(2, 4);
const nfmt = (v) => v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? Math.round(v / 1e3) + "K" : String(v ?? 0);
const ERA_NAME = { all: "All", ME: "Mega", SV: "Scarlet & Violet", SWSH: "Sword & Shield", SM: "Sun & Moon" };
const ERA_COLOR = { ME: "--era-me", SV: "--era-sv", SWSH: "--era-swsh", SM: "--era-sm" };
const PAL = ["--s0", "--s1", "--s2", "--s3", "--s4", "--s5"];  // chart series, V3's fixed order
const short = (s) => s.name.replace(/ Pokemon Center Elite Trainer Box( Plus)?( \(Exclusive\))?/, " PC ETB$1").replace(/ (Booster Box|Elite Trainer Box)$/, "").replace(/ Ultra-Premium Collection \[(\w+)\]$/, " UPC $1");
const kindShort = (s) => ({ "Booster Box": "Box", "Ultra-Premium Collection": "UPC", "Pokemon Center Elite Trainer Box": "PC ETB" })[s.kind] || "ETB";
const PACKS = { "Booster Box": 36, "Elite Trainer Box": 9, "Ultra-Premium Collection": 29, "Pokemon Center Elite Trainer Box": 11 };
let S = null, YT = null, GT = null, LAD = null, RIP = null;
const charts = {};
function draw(key, canvas, config) { charts[key]?.destroy(); charts[key] = new Chart(canvas, config); }
const state = { era: "all", sort: "signal", kind: "all", mvWin: "chg4w", mvEra: "all", sigEra: "all", ytGroup: "market", ytAll: false, gt: null };
// chart chrome: system font (no monospace), recessive grid
const TF = { family: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif", size: 11 };
const chrome = () => ({ ink: css("--ink-3"), grid: css("--line") });
const tickDay = function (v) { return fmtDay(this.getLabelForValue(v)); };
const tickMon = function (v) { return monYr(this.getLabelForValue(v)); };

// ---------- shared pieces: rows, folds, show-all, skeletons, empty states ----------
const CHEV = `<i class="chev">›</i>`;
// one list row: summary (thumb · title · meta/badges · number + change · chevron), optional expand body
function xrow({ id, href, img, card, prod, title, meta, badges, num, sub, body, nav, still }) {
  const attrs = (id != null ? ` data-id="${id}"` : "") + (href ? ` data-href="${esc(href)}"` : "");
  const sumCls = ["sum", img === undefined ? "noimg" : "", prod ? "p40" : "", still ? "static" : ""].filter(Boolean).join(" ");
  return `<li class="${nav ? "nav" : ""}"${attrs}><div class="${sumCls}">${img === undefined ? "" : img ? `<img class="th${card ? " card" : ""}${prod ? " prod" : ""}" loading="lazy" src="${esc(img)}" alt="">` : `<span class="th ph"></span>`}
    <div class="mid"><div class="t">${title}</div>${meta ? `<div class="m">${meta}</div>` : ""}</div>
    <div class="r">${num != null ? `<b>${num}</b>` : ""}${sub ? `<small>${sub}</small>` : ""}</div>${still ? "" : CHEV}${badges ? `<div class="badges row-b">${badges}</div>` : ""}</div>${body ? `<div class="exp"><div class="in"><div class="box">${body}</div></div></div>` : ""}</li>`;
}
const stat = (label, val, sub, wide) => `<div${wide ? ` class="wide"` : ""}><small>${label}</small><b>${val}</b>${sub ? `<span class="sub">${sub}</span>` : ""}</div>`;
const linkRow = (xs) => `<div class="links">${xs.filter(Boolean).map(([t, u, ext]) => `<a href="${esc(u)}"${ext ? ` target="_blank" rel="noopener"` : ""}>${t}</a>`).join("")}</div>`;
const SKEL = `<li class="skel"><div class="sum"><span class="th sk"></span><div class="mid"><span class="sk l1"></span><span class="sk l2"></span></div><div class="r"><span class="sk n1"></span><span class="sk n2"></span></div><span></span></div></li>`;
const skel = (n = 5) => SKEL.repeat(n);
const ICONS = { calm: `<path d="M4 12h16"/><circle cx="12" cy="12" r="9"/>`, box: `<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4"/>`, clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>` };
const empty = (line, meta, icon = "calm") => `<li class="empty-li"><div class="empty"><div class="ic"><svg viewBox="0 0 24 24">${ICONS[icon]}</svg></div><div><div class="l">${line}</div>${meta ? `<div class="meta">${meta}</div>` : ""}</div></div></li>`;
// long lists: show n, then "Show all (N) ›"
function cap(el, n = 5) {
  const items = [...el.children].filter((x) => !x.classList.contains("more-li") && !x.classList.contains("empty-li"));
  if (items.length <= n) return;
  items.slice(n).forEach((x) => x.classList.add("cut"));
  const tag = el.tagName === "UL" ? "li" : "div";
  el.insertAdjacentHTML("beforeend", `<${tag} class="more-li"><button class="more">Show all (${items.length}) ›</button></${tag}>`);
  const m = el.lastElementChild;
  m.querySelector("button").onclick = (ev) => { ev.stopPropagation(); el.querySelectorAll(":scope > .cut").forEach((x) => x.classList.remove("cut")); m.remove(); };
}
const foldN = (name, html) => { const f = document.querySelector(`[data-fold="${name}"]`); if (f) f.querySelector(".fold-n").innerHTML = html; return f; };
document.addEventListener("click", (e) => {
  const sum = e.target.closest(".sum");
  if (sum && !e.target.closest("a, button")) {
    const li = sum.parentElement;
    if (li.classList.contains("skel") || sum.classList.contains("static")) return;
    if (!li.querySelector(":scope > .exp")) {
      if (li.dataset.id) location.hash = "set=" + li.dataset.id; else if (li.dataset.href) window.open(li.dataset.href, "_blank", "noopener");
      return;
    }
    const open = !li.classList.contains("open");
    li.parentElement.querySelectorAll(":scope > li.open").forEach((x) => x.classList.remove("open"));
    li.classList.toggle("open", open);
    return;
  }
  const fh = e.target.closest(".fold-h");
  if (fh) { fh.parentElement.classList.toggle("open"); return; }
  const how = e.target.closest(".how-t");
  if (how) { const el = document.getElementById(how.dataset.how); el.classList.toggle("open"); how.classList.toggle("open", el.classList.contains("open")); }
});
// a photo that fails to load leaves the plain thumbnail tile, not a broken-image icon
document.addEventListener("error", (e) => { const t = e.target; if (t.tagName === "IMG" && !t.dataset.failed) { t.dataset.failed = 1; t.src = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="; } }, true);
document.querySelectorAll(".xlist").forEach((ul) => { if (!ul.children.length && !ul.closest(".fold-b")) ul.innerHTML = skel(ul.id === "setlist" || ul.id === "sig-list" ? 7 : 4); });

function eraChips(el, cur, on) {
  el.innerHTML = Object.entries(ERA_NAME).map(([k, n]) => `<button data-k="${k}" class="${k === cur ? "on" : ""}">${n}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.onclick = () => on(b.dataset.k));
}
const inEra = (era) => (s) => era === "all" || s.era === era;
const stars = (v) => `<span class="st" title="${(+v).toFixed(1)} of 10"><span>☆☆☆☆☆</span><span class="on" style="width:${Math.max(0, Math.min(10, v)) / 10 * 100}%">★★★★★</span></span>`;  // 0-10 (a star is 2), partial fill
// cooking: price sideways 12+ months in a band of 25% or less (pmt.set_supply.cooking)
const cookTitle = (s) => `Sideways ${s.cooking.months} months: $${Math.round(s.cooking.lo)}-$${Math.round(s.cooking.hi)} (${Math.round(s.cooking.band * 100)}% band). Cooking.`;
const cook = (s) => s.cooking ? `<span class="tag" title="${cookTitle(s)}">Sideways ${s.cooking.months} mo</span>` : "";
const sqTitle = (s) => `Since ${fmtDay(s.squeeze.since)}: TCGplayer market $${Math.round(s.squeeze.market_from)} → $${Math.round(s.squeeze.market_to)}, listings ${s.squeeze.listings_from} → ${s.squeeze.listings_to}`;
const squeeze = (s) => s.squeeze ? `<span class="tag squeeze" title="${sqTitle(s)}">Squeeze</span>` : "";
const sigPill = (s, all) => s.signal_tier === "NEUTRAL" && !all ? "" : `<span class="pill ${s.signal_tier}">${s.signal_tier}${s.rating ? ` ${s.rating}/10` : ""}</span>`;
// set strength = quality score (0-10) + tier
const strength = (s) => `<span class="tag str" style="--h:${Math.max(0, Math.min(1, (s.score - 2) / 7)).toFixed(2)}" title="Set strength ${s.score.toFixed(1)}/10 · ${s.tier.toLowerCase()}">${s.score.toFixed(1)}</span>`;
const eraKind = (s) => `<span class="tag" title="${ERA_NAME[s.era] || s.era} · ${esc(s.kind)}">${s.era} · ${kindShort(s)}</span>`;  // one badge, so rows fit on one line
// uniform text badges, one size: signal, strength, squeeze, cooking, era, kind; wraps to a second line, never clipped
const rowBadges = (s, all) => `${sigPill(s, all)}${strength(s)}${squeeze(s)}${cook(s)}${eraKind(s)}`;
const thinTcg = (s) => s.sold4w < 4 && s.ebay30?.n >= 3;  // TCGplayer market barely trades: eBay sales tell the price
const srcNote = (s) => s.price_src === "tcg" ? "TCGplayer list price, few recent sales" : `median of ${s.price_n} eBay sales, ${s.price_src === "ebay14" ? 14 : 30} days`;
// the 4-week change says which market it measures
const chg4 = (s) => chg(s.chg4w, 1) + (s.chg_src?.chg4w === "tcg" && s.price_src !== "tcg" ? ` <span class="src" title="4-week change of the TCGplayer market">TCG</span>` : "");
const priceNum = (s) => `<span title="${srcNote(s)}">${usd(s.market)}${s.price_src === "tcg" ? "*" : ""}</span>`;
const tcgUrl = (s) => `https://www.tcgplayer.com/product/${s.pid}`;
const ebayUrl = (s) => "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(`${short(s)} ${s.kind} sealed`) + "&LH_PrefLoc=1";
function setBody(s, extra = "") {
  const tot = s.sold4w + (s.ebay_sold4w || 0);
  return `<div class="grid2">
      ${stat("Days of stock", s.days_stock ?? "—", s.units != null ? `${s.units} listed · ${s.per_day >= 10 ? Math.round(s.per_day) : (+s.per_day || 0).toFixed(1)}/day` : "")}
      ${stat("Sold, 4 weeks", tot.toLocaleString(), `${s.sold4w} TCGplayer + ${s.ebay_sold4w || 0} eBay`)}
      ${stat("TCGplayer", usd(s.tcg_market ?? s.market), "market (listed)")}
      ${stat("eBay, 30 days", s.ebay30 ? usd(s.ebay30.median) : "—", s.ebay30 ? `median of ${s.ebay30.n} sales` : "no sales logged")}
      ${stat("Quality", `<span class="stars">${stars(s.score)}</span>`, `${s.score.toFixed(1)}/10 · ${s.tier.toLowerCase()}`)}
      ${stat("Signal", `${s.signal}/10`, `${s.signal_tier}${s.rating ? ` · rated ${s.rating}/10` : ""}${s.week_ago ? ` · ${s.week_ago.signal} a week ago` : ""}`)}
      ${stat("Squeeze", s.squeeze ? "On" : "None", s.squeeze ? sqTitle(s) : "price and listings not squeezing", true)}
      ${s.cooking ? stat("Cooking", `${s.cooking.months} months sideways`, cookTitle(s), true) : ""}
    </div>${extra}<p>Price: ${srcNote(s)}.</p>
    ${linkRow([["Full set page ›", "#set=" + s.pid], ["TCGplayer", tcgUrl(s), 1], ["eBay (US)", ebayUrl(s), 1]])}`;
}
// All sets / Signals rows are text-first (V3 position-row style); the product photo sits at the top of the expand.
// (Tried 40px contain-fit thumbs too; the text rows read cleaner, 2026-12-27.)
const exPhoto = (s) => `<div class="ex-photo"><img loading="lazy" src="${esc(s.img)}" alt=""><div><div class="t">${esc(s.name)}</div><div class="meta">${esc(s.set)} · released ${monYr(s.published.slice(0, 7))}</div></div></div>`;
const setRow = (s, body) => xrow({ id: s.pid, title: esc(short(s)), badges: rowBadges(s), num: priceNum(s), sub: chg4(s), body: exPhoto(s) + (body ?? setBody(s)) });

// ---------- Sets ----------
function renderSets() {
  const all = S.sets;
  const med = (a) => { a = a.filter((v) => v != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
  const sold = all.reduce((a, s) => a + s.sold4w, 0), prev = all.reduce((a, s) => a + s.sold_prev4w, 0);
  const buys = all.filter((s) => s.signal_tier === "BUY"), top = [...all].filter((s) => s.chg4w != null).sort((a, b) => b.chg4w - a.chg4w)[0];
  const m4 = med(all.map((s) => s.chg4w));
  $("#pulse").innerHTML = `<div class="caps">Typical box · 4 weeks</div>
    <div class="big"><span class="${cls(m4)}">${pct(m4, 1)}</span></div><div class="meta">median price change of ${all.length} sets</div>
    <div class="grid2">${stat("Boxes sold, 4 wks", sold.toLocaleString(), prev ? chg(sold / prev - 1, 0) + " vs 4 before" : "")}
      ${stat("Buy signals", buys.length, buys.slice(0, 2).map((s) => esc(short(s))).join(", ") || "none today")}
      ${stat("Top mover, 4 wks", top ? `<span class="${cls(top.chg4w)}">${pct(top.chg4w)}</span>` : "—", top ? esc(short(top)) : "")}
      ${stat("Sets up / down", `${all.filter((s) => (s.chg4w ?? 0) > 0.02).length} / ${all.filter((s) => (s.chg4w ?? 0) < -0.02).length}`, "moved 2%+ in 4 weeks")}</div>`;
  // one-line read of the whole market from the same numbers
  const vol = prev ? sold / prev - 1 : 0, px = m4 ?? 0, px12 = med(all.map((s) => s.chg12w)) ?? 0;
  const up = all.filter((s) => (s.chg4w ?? 0) > 0.02).length, down = all.filter((s) => (s.chg4w ?? 0) < -0.02).length;
  const head = vol > 0.15 && px < 0.03 ? "Busy but flat" : vol > 0.1 && px >= 0.03 ? "Heating up" : vol < -0.15 && px < 0 ? "Cooling off" : px <= -0.03 ? "Sliding" : "Steady";
  const why = vol > 0.15 && px < 0.03 ? "Lots of boxes changing hands without prices moving: holiday and store-credit buying, not a breakout. Expect fewer buyers after the holidays."
    : vol > 0.1 && px >= 0.03 ? "More boxes selling and prices rising together: real demand." : vol < -0.15 ? "Fewer boxes selling; sellers will have to cut prices to move stock."
    : "No strong push either way.";
  $("#read").innerHTML = `<div class="caps">Market read</div><h2>${head}</h2><p>Boxes sold ${pct(vol)} vs the 4 weeks before; typical price ${pct(px, 1)} in 4 weeks, ${pct(px12, 1)} in 12. ${up} sets up, ${down} down. ${why}</p>`;
  // Filter & sort: era, product type, sort order and Compare in one panel
  const fp = $("#filter-panel"), fb = $("#filter-btn");
  fb.onclick = () => { const o = !fp.classList.contains("open"); fp.classList.toggle("open", o); fb.setAttribute("aria-expanded", o); };
  eraChips($("#era-chips"), state.era, (k) => { state.era = k; renderSets(); });
  const pickChips = (el, cur, on) => el.querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.k === cur); b.onclick = () => on(b.dataset.k); });
  pickChips($("#sort"), state.sort, (k) => { state.sort = k; renderSets(); });
  pickChips($("#kind-toggle"), state.kind, (k) => { state.kind = k; renderSets(); });
  const key = { score: (s) => -s.score, signal: (s) => -s.signal - s.score / 100, days: (s) => s.days_stock ?? 1e9, chg4w: (s) => -(s.chg4w ?? -9),
                sold: (s) => -s.sold4w, market: (s) => -s.market, new: (s) => -dts(s.published) }[state.sort];
  const rows = all.filter(inEra(state.era)).filter((s) => state.kind === "all" || s.kind === state.kind).sort((a, b) => key(a) - key(b));
  const sortName = $(`#sort button[data-k="${state.sort}"]`).textContent;
  const filt = [state.era !== "all" && ERA_NAME[state.era], state.kind !== "all" && $(`#kind-toggle button[data-k="${state.kind}"]`).textContent].filter(Boolean);
  $("#set-count").textContent = `${rows.length} sets · by ${sortName.toLowerCase()}${filt.length ? " · " + filt.join(", ") : ""}`;
  fb.innerHTML = fb.innerHTML.replace(/Filter &amp; sort.*$/, "Filter &amp; sort" + (filt.length ? ` <span class="n">${filt.length}</span>` : ""));
  $("#setlist").innerHTML = rows.map((s) => setRow(s)).join("") || empty("No sets match", "Try another era or product type", "box");
  renderHolds();
}

// ---------- Top holds (3-5 year picks, ../holds.json from pmt.holds): long-term strength + case value only, no timing ----------
let HOLDS = null, NOTES = null;  // NOTES: ../holds_notes.json from pmt.holds_brain (the analyst's why, vs next, rank moves)
const note = (list, p) => NOTES?.[list]?.[p.set];
const noteHtml = (n) => !n ? "" : [n.why && `<p class="h-note">${esc(n.why)}</p>`, n.vs_next && `<p class="h-note vs"><b>Why above the next:</b> ${esc(n.vs_next)}</p>`,
  n.moved && `<p class="h-note mv"><b>Why it moved:</b> ${esc(n.moved)}</p>`].filter(Boolean).join("");
const moveTag = (n, i) => n?.prev_rank && n.prev_rank !== i ? `<span class="tag ${n.prev_rank > i ? "up" : "down"}" title="Rank yesterday: ${n.prev_rank}">${n.prev_rank > i ? "▲" : "▼"} from ${n.prev_rank}</span>` : "";
const vsS = (v) => v == null ? "" : `<span class="${v < -0.005 ? "up" : "flat"}">${pct(v)} vs singles</span>`;  // cheaper than singles = green; dearer stays neutral
const holdCase = (c) => `<div class="hcase"><div class="hc-t"><b>${esc(c.label)}</b><b>${usd(c.price)}</b></div>
    <div class="hc-m">${esc(c.basis)}</div>
    <div class="hc-m">${esc(c.unit)} ${usd(c.single)} avg × ${c.n} = ${usd(c.single * c.n)} · ${vsS(c.vs_singles)}</div>
    <a class="hc-a" href="${esc(c.url)}" target="_blank" rel="noopener">TCGplayer ↗</a></div>`;
function holdRow(p) {
  const b = p.cases[0] || {}, inS = S?.sets?.some((s) => s.pid === p.pid);
  const badges = strength({ score: p.strength, tier: p.tier }) + (b.label ? `<span class="tag">${esc(b.label)}</span>` : "") + `<span class="tag" title="${ERA_NAME[p.era] || p.era}">${p.era}</span>`
    + (p.chg52w != null ? `<span class="tag" title="Price change, 52 weeks">${pct(p.chg52w)} 1y</span>` : "") + (p.chg52w >= 0.6 ? `<span class="tag mute" title="Up 60%+ in a year: ranked a point lower">ran up</span>` : "") + moveTag(note("cases", p), p._i);
  const n = note("cases", p);
  const body = `${noteHtml(n)}<p class="h-why">${esc(p.why)}.</p><div class="hcases">${p.cases.map(holdCase).join("")}</div>${inS ? linkRow([["Set page ›", "#set=" + p.pid]]) : ""}`;
  return xrow({ img: p.img, prod: 1, title: `${p._i}. ${esc(p.set)}`, badges, num: usd(b.price), sub: vsS(b.vs_singles), body });
}
// single sealed products (holds.json "products"): the best product to hold per set, runners-up in the expand
const xM = (c) => c.x_msrp != null ? `${c.x_msrp.toFixed(1)}× MSRP` : "";
const soldTxt = (c) => [c.sold && !/TCG sales/.test(c.basis) ? `${c.sold} TCGplayer sold/${c.days}d` : "", c.ebay_n ? `${c.ebay_n} eBay/30d` : ""].filter(Boolean).join(" · ");
const holdProd = (c, top) => `<div class="hcase"><div class="hc-t"><b>${top ? "Pick · " : ""}${esc(c.label)}</b><b>${usd(c.price)}</b></div>
    <div class="hc-m">${esc(c.name)}</div>
    <div class="hc-m">${esc(c.basis)}${c.x_msrp != null ? ` · ${xM(c)} ($${Math.round(c.msrp)})` : ""}${c.variants > 1 ? ` · cheapest of ${c.variants} variants` : ""}</div>
    <div class="hc-m">${[soldTxt(c), c.chg52w != null ? `${pct(c.chg52w)} 1y` : ""].filter(Boolean).join(" · ")}</div>
    <a class="hc-a" href="${esc(c.url)}" target="_blank" rel="noopener">TCGplayer ↗</a></div>`;
function prodRow(p) {
  const b = p.best, inS = S?.sets?.some((s) => s.pid === p.set_pid);
  const badges = strength({ score: p.strength, tier: p.tier }) + `<span class="tag">${esc(b.label)}</span><span class="tag" title="${ERA_NAME[p.era] || p.era}">${p.era}</span>`
    + (b.chg52w != null ? `<span class="tag" title="Price change, 52 weeks">${pct(b.chg52w)} 1y</span>` : "") + (b.chg52w >= 0.6 ? `<span class="tag mute" title="Up 60%+ in a year: ranked a point lower">ran up</span>` : "") + moveTag(note("products", p), p._i);
  const n = note("products", p);
  const body = `${noteHtml(n)}<p class="h-why">${esc(p.why)}.</p><div class="hcases">${[b, ...p.alts].map((c, i) => holdProd(c, !i)).join("")}</div>${inS ? linkRow([["Set page ›", "#set=" + p.set_pid]]) : ""}`;
  return xrow({ img: b.img, prod: 1, title: `${p._i}. ${esc(p.set)}`, badges, num: usd(b.price), sub: xM(b) || `${Math.round(b.per30)} sold/30d`, body });
}
async function renderHolds() {
  const ul = $("#holds"), wrap = $("#holds-wrap");
  if (ul.dataset.done) return;
  if (HOLDS === null) { try { HOLDS = await (await fetch("../holds.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { HOLDS = false; } }
  if (NOTES === null) { try { NOTES = await (await fetch("../holds_notes.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { NOTES = false; } }
  if (NOTES?.summary && !$("#holds-sum")) ul.parentElement.insertAdjacentHTML("beforebegin", `<p class="h-sum" id="holds-sum">${esc(NOTES.summary)}</p>`);
  const picks = HOLDS && Array.isArray(HOLDS.picks) ? HOLDS.picks.filter((p) => p.cases?.length) : [];
  const prods = HOLDS && Array.isArray(HOLDS.products) ? HOLDS.products.filter((p) => p.best) : [];
  ul.dataset.done = 1;
  wrap.hidden = !picks.length;
  if (picks.length) { ul.innerHTML = picks.map((p, i) => holdRow({ ...p, _i: i + 1 })).join(""); cap(ul, HOLDS.top || 10); }
  const pu = $("#holds-p"), pw = $("#holds-p-wrap");
  pw.hidden = !prods.length;
  if (prods.length) { pu.innerHTML = prods.map((p, i) => prodRow({ ...p, _i: i + 1 })).join(""); cap(pu, HOLDS.top || 10); }
}

// ---------- Movers ----------
function renderMovers() {
  eraChips($("#mv-era"), state.mvEra, (k) => { state.mvEra = k; renderMovers(); });
  $("#mv-window").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.w === state.mvWin); b.onclick = () => { state.mvWin = b.dataset.w; renderMovers(); }; });
  const w = state.mvWin, pool = S.sets.filter(inEra(state.mvEra));
  const li = (s, v, sub) => xrow({ id: s.pid, img: s.img, prod: 1, title: esc(short(s)), meta: `${usd(s.market)} · ${s.era} ${kindShort(s)}`, num: v, sub, nav: 1 });
  const count = (n) => `${n} mover${n === 1 ? "" : "s"}`;
  const put = (id, rows, none) => { $(id).innerHTML = rows.join("") || none; cap($(id), 5); foldN(id.slice(1), rows.length ? count(rows.length) : "none"); };
  const ranked = pool.filter((s) => s[w] != null).sort((a, b) => b[w] - a[w]);
  const winName = { chg1w: "1 week", chg4w: "4 weeks", chg12w: "12 weeks", chg52w: "1 year" }[w];
  ["mv-up", "mv-down"].forEach((k) => { document.querySelector(`[data-fold="${k}"] .fold-t small`).textContent = "· " + winName; });
  put("#mv-up", ranked.filter((s) => s[w] > 0).map((s) => li(s, chg(s[w], 1))), empty("Nothing up", `${pool.length} sets checked`));
  put("#mv-down", ranked.filter((s) => s[w] < 0).reverse().map((s) => li(s, chg(s[w], 1))), empty("Nothing down", `${pool.length} sets checked`));
  put("#mv-demand", pool.filter((s) => s.sold_prev4w >= 8).sort((a, b) => b.sold4w / b.sold_prev4w - a.sold4w / a.sold_prev4w)
    .map((s) => li(s, chg(s.sold4w / s.sold_prev4w - 1, 0), `${s.sold_prev4w} → ${s.sold4w} sold`)), empty("Not enough sales yet", "needs 8+ sold in the prior 4 weeks"));
  put("#mv-stock", pool.filter((s) => s.days_stock != null).sort((a, b) => a.days_stock - b.days_stock)
    .map((s) => li(s, `${s.days_stock} days`, `${s.units} listed · ${s.per_day >= 10 ? Math.round(s.per_day) : s.per_day.toFixed(1)}/day`)), empty("No stock data", "daily logs started Dec 2026"));
  // week over week: price (TCGplayer weekly), stock (TCGplayer + eBay within 20%, 7 days), sales (last full week vs the one
  // before), and signal changes (daily signal log, newest entry at least a week old); an empty section hides itself
  const top = (xs, f) => xs.filter((x) => f(x) != null && f(x) !== 0).sort((a, b) => Math.abs(f(b)) - Math.abs(f(a)));
  const fill = (id, rows) => { const f = foldN(id.slice(1), count(rows.length)); f.hidden = !rows.length; $(id).innerHTML = rows.join(""); cap($(id), 5); };
  fill("#wk-price", top(pool, (s) => s.chg1w).map((s) => li(s, chg(s.chg1w, 1))));
  // stock falling is good for holders: color by what it means for price
  fill("#wk-supply", top(pool, (s) => s.supply_chg7).map((s) => li(s, `<span class="${cls(-s.supply_chg7, 0)}">${pct(s.supply_chg7, 0)}</span>`, `${s.units} listed`)));
  const sales = (s) => s.sold_prev1w >= 5 ? s.sold_1w / s.sold_prev1w - 1 : null;
  fill("#wk-sales", top(pool, sales).map((s) => li(s, chg(sales(s), 0), `${s.sold_prev1w} → ${s.sold_1w} sold`)));
  const moved = pool.filter((s) => s.week_ago && s.week_ago.signal_tier !== s.signal_tier);
  fill("#wk-signal", moved.map((s) => li(s, `<span class="${s.signal > s.week_ago.signal ? "up" : "down"}">${s.week_ago.signal_tier} → ${s.signal_tier}</span>`, `${s.week_ago.signal} → ${s.signal}`)));
  renderIndex();
  renderSeason();
}
let SEA = null;
async function renderSeason() {
  if (SEA === null) { try { SEA = await (await fetch("../seasonality.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { SEA = false; } }
  if (!SEA) { foldN("sea", "no data yet"); return; }
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], now = new Date().getMonth() + 1;
  const best = [...SEA.months].sort((a, b) => a.median - b.median), hot = [...SEA.months].sort((a, b) => b.median - a.median);
  foldN("sea", `Calmest: ${best.slice(0, 2).map((x) => M[x.m - 1]).join(", ")}`);
  $("#sea-note").innerHTML = `Calmest: <b>${best.slice(0, 3).map((x) => M[x.m - 1]).join(", ")}</b>. Biggest jumps: <b>${hot.slice(0, 3).map((x) => `${M[x.m - 1]} ${pct(x.median, 1)}`).join(", ")}</b>. Smoothed guide prices in a mostly rising market, so the sizes run high; the order is what matters. ${SEA.products} products. Highlighted bar = this month.`;
  const { ink, grid } = chrome();
  draw("sea", $("#sea-chart"), { type: "bar", data: { labels: SEA.months.map((x) => M[x.m - 1]), datasets: [{ data: SEA.months.map((x) => x.median * 100),
      backgroundColor: SEA.months.map((x) => x.m === now ? css("--accent") : x.median >= 0.03 ? "rgba(255,107,129,.55)" : "rgba(61,214,140,.5)"), borderRadius: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: {
        label: (it) => { const x = SEA.months[it.dataIndex]; return [`Median ${pct(x.median, 1)}, up ${Math.round(x.up_share * 100)}% of the time`, ...Object.entries(x.by_year).map(([y, v]) => `${y}: ${pct(v, 1)}`)]; } } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: false } }, y: { grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 5, callback: (v) => v + "%" } } } } });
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
  const soldWk = weeks.map((w) => S.sets.reduce((a, s) => a + (s.sales7.find((x) => x[0] === w)?.[1] ?? 0), 0));
  ds.push({ type: "bar", label: "Boxes sold", data: soldWk, backgroundColor: "rgba(232,185,49,.3)", borderRadius: 2, yAxisID: "y1", order: 2 });
  foldN("idx", `${weeks.length} wks · ${(soldWk.at(-1) ?? 0).toLocaleString()} sold last wk`);
  const { ink, grid } = chrome();
  draw("idx", $("#idx-chart"), { type: "bar", data: { labels: weeks, datasets: ds }, options: {
    responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
    plugins: { legend: { position: "bottom", labels: { color: ink, boxWidth: 10, boxHeight: 3, font: TF } }, tooltip: { callbacks: { title: (it) => it.length ? "Week of " + fmtDay(it[0].label) : "",
      label: (it) => `${it.dataset.label}: ${it.dataset.yAxisID === "y" ? it.parsed.y.toFixed(0) : it.parsed.y.toLocaleString()}` } } },
    scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: tickMon } },
      y: { grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF } }, y1: { position: "right", grid: { display: false }, border: { display: false }, ticks: { color: ink, font: TF, callback: nfmt } } } } });
}

// ---------- Signals ----------
function meter(parts) {
  return `<div class="meter">${parts.map(([n, v, m]) => `<div class="row"><span>${n}</span><div class="bar"><i style="width:${v == null ? 0 : Math.round(v / m * 100)}%"></i></div><b>${v == null ? "–" : (+v).toFixed(Number.isInteger(v) ? 0 : 1)}/${m}</b></div>`).join("")}</div>`;
}
const sigMeter = (s) => meter([["Demand", s.signal_parts.demand, 3], ["Supply", s.signal_parts.supply, 3], ["Stock", s.signal_parts.stock, 2], ["Price", s.signal_parts.price, 2]]);
function renderSignals() {
  eraChips($("#sig-era"), state.sigEra, (k) => { state.sigEra = k; renderSignals(); });
  const rows = S.sets.filter(inEra(state.sigEra)).sort((a, b) => b.signal - a.signal || (a.days_stock ?? 1e9) - (b.days_stock ?? 1e9));
  $("#sig-count").textContent = `${rows.filter((s) => s.signal_tier === "BUY").length} BUY · ${rows.filter((s) => s.signal_tier === "WATCH").length} WATCH · ${rows.length} sets`;
  $("#sig-list").innerHTML = rows.map((s) => setRow(s, `
    <div class="caps" style="margin-bottom:2px">Signal ${s.signal}/10${s.week_ago ? ` · was ${s.week_ago.signal} on ${fmtDay(s.week_ago.date)}` : ""}</div>
    ${sigMeter(s)}${s.signal_parts.supply == null ? `<p>Supply part needs a week of daily logs.</p>` : ""}
    <div class="badges" style="margin:12px 0">${rowBadges(s, 1)}</div>
    ${setBody(s)}`)).join("") || empty("No sets in this era", "", "box");
}

// ---------- Hype ----------
async function renderHype() {
  if (!YT) { try { YT = await (await fetch("../youtube.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { YT = { channels: [] }; } }
  if (GT === null) { try { GT = await (await fetch("../set_trends.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { GT = false; } }
  renderHypeSummary(); renderTrends(); renderYT();
}
function renderHypeSummary() {
  // per set: Google search interest, last 7 days vs the 7 before (GT, every set on one scale), plus YouTube videos naming it
  // (tracked channels' recent uploads); Rising / Cooling is search only, which has the history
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
    (vids.length ? ` On YouTube: ${vids.slice(0, 2).map((m) => `<b>${esc(m.set)}</b> (${m.videos} video${m.videos > 1 ? "s" : ""}, ${nfmt(m.views)} views)`).join(", ")}.` : "");
  // trend arrow from the week-over-week change: ↑ / ↓ past ±5%, → in between (no "Steady" next to +17%)
  const arrow = (c) => c == null ? "" : c >= 0.05 ? "↑ " : c <= -0.05 ? "↓ " : "→ ";
  $("#hype-list").innerHTML = rows.slice(0, 10).map((r) => {
    const n = Math.round(r.now / top * 100);
    return xrow({ img: r.s ? r.s.img : undefined, prod: 1, title: esc(r.name), meta: `search ${n} of 100${r.label === "Rising" || r.label === "Cooling" ? " · " + r.label.toLowerCase() : ""}`, num: n,
      sub: r.chg != null ? `<span class="${cls(r.chg, 0)}">${arrow(r.chg)}${pct(r.chg, 0)}</span> wk` : "new",
      body: `<div class="grid2">${stat("Search, this week", `${n}<small> / 100</small>`, "Google Trends, US")}${stat("vs last week", r.chg != null ? chg(r.chg, 0) : "—", r.label === "Rising" || r.label === "Cooling" ? r.label + " (25%+ move)" : "search, 7 days vs 7 before")}
        ${stat("YouTube videos", r.m ? r.m.videos : 0, "tracked channels, recent")}${stat("Views", r.m ? r.m.views.toLocaleString() : "—", "on those videos")}
        ${r.m?.top ? stat("Top video", `<span style="font-size:14px;font-weight:600">${esc(r.m.top)}</span>`, "", true) : ""}</div>
        ${r.s ? linkRow([["Set page ›", "#set=" + r.s.pid]]) : ""}` });
  }).join("") || empty("Search data still collecting", "check back tomorrow", "clock");
  cap($("#hype-list"), 6);
}
function renderTrends() {
  if (!GT) { $("#gt-chart").parentElement.hidden = true; foldN("gt", "collecting"); $("#gt-hint").textContent = "Search interest by set is still collecting; check back tomorrow."; return; }
  const names = Object.keys(GT.series);
  // fixed slots: a set keeps its color while others come and go
  state.gt ||= names.slice(0, 5);
  const shown = state.gt.map((n, i) => n && { n, c: PAL[i] }).filter(Boolean);
  foldN("gt", GT.at ? new Date(GT.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
  $("#gt-chips").innerHTML = [...names.filter((n) => state.gt.includes(n)), ...names.filter((n) => !state.gt.includes(n))].map((n) => `<button data-k="${esc(n)}" class="${state.gt.includes(n) ? "on" : ""}">${esc(n)}</button>`).join("");
  $("#gt-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { const k = b.dataset.k, i = state.gt.indexOf(k);
    if (i >= 0) state.gt[i] = null; else { const free = state.gt.indexOf(null); if (free >= 0) state.gt[free] = k; else if (state.gt.length < 6) state.gt.push(k); else state.gt[5] = k; }
    renderTrends(); });
  $("#gt-key").innerHTML = shown.map((x) => `<span><i style="--c:var(${x.c})"></i>${esc(x.n)}</span>`).join("");
  const top = Math.max(1, ...shown.flatMap((x) => GT.series[x.n] || []).filter((v) => v != null));  // 100 = busiest day among the sets shown
  const { ink, grid } = chrome();
  draw("gt", $("#gt-chart"), { type: "line", data: { labels: GT.days, datasets: shown.map((x) => ({ label: x.n, data: (GT.series[x.n] || []).map((v) => v == null ? null : +(v / top * 100).toFixed(1)), borderColor: css(x.c),
    borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true })) }, options: { responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
    scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: tickDay } },
      y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 5 } } } } });
}
function renderMentions() {
  const m = YT.mentions || [];
  $("#yt-mentions").innerHTML = m.map((x) => { const s = S.sets.find((y) => y.pid === x.pid);
    return xrow({ id: x.pid, img: s?.img || "", prod: 1, title: esc(x.set), meta: esc(x.top), num: nfmt(x.views), sub: `${x.videos} video${x.videos > 1 ? "s" : ""}`, nav: 1 }); }).join("")
    || empty("No sets named in recent titles", `${YT.channels.length} channels checked`);
  cap($("#yt-mentions"), 6);
}
function renderYT() {
  renderMentions();
  const g = state.ytGroup;
  $("#yt-group").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.g === g); b.onclick = () => { state.ytGroup = b.dataset.g; renderYT(); }; });
  foldN("yt", YT.at ? new Date(YT.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
  const series = (c) => g === "live" ? c.live_daily || [] : c.daily || [];
  // busiest channels first: the top 3 by default, the rest (and a legend) on "show all"
  const chans = YT.channels.filter((c) => g === "live" ? c.live?.length : c.group === g)
    .map((c) => ({ c, tot: series(c).reduce((a, r) => a + (r[1] || 0), 0) })).sort((a, b) => b.tot - a.tot).map((x) => x.c);
  const shown = state.ytAll ? chans : chans.slice(0, 3);
  const color = (i) => i < PAL.length ? css(PAL[i]) : css("--ink-3");
  const days = [...new Set(chans.flatMap((c) => series(c).map((r) => r[0])))].sort();
  const { ink, grid } = chrome();
  const box = $("#yt-chart").parentElement;
  box.hidden = days.length < 2;
  $("#yt-key").innerHTML = days.length < 2 ? "" : shown.map((c, i) => `<span><i style="--c:${color(i)}"></i>${esc(c.name)}</span>`).join("");
  const more = $("#yt-all");
  more.hidden = chans.length <= 3 || days.length < 2;
  more.textContent = state.ytAll ? "Top 3 channels only ‹" : `All ${chans.length} channels ›`;
  more.onclick = () => { state.ytAll = !state.ytAll; renderYT(); };
  if (days.length >= 2) draw("yt", $("#yt-chart"), { type: "line", data: { labels: days, datasets: shown.map((c, i) => {
      const m = Object.fromEntries(series(c).map((r) => [r[0], r[1]]));
      return { label: c.name, data: days.map((d) => m[d] ?? null), borderColor: color(i), borderWidth: i < PAL.length ? 2 : 1.2, pointRadius: 0, tension: 0.25, spanGaps: true }; }) },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: tickDay } },
        y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 5, callback: nfmt } } } } });
  const rows = g === "live" ? chans.flatMap((c) => c.live.map((v) => ({ ...v, ch: c.name }))).sort((a, b) => b.published.localeCompare(a.published)).slice(0, 15)
    : chans.map((c) => ({ ch: c.name, title: (c.recent[0]?.short ? "Short · " : "") + (c.recent[0]?.title ?? ""), video: c.recent[0]?.video, views: c.median_views, published: c.recent[0]?.published, median: 1 }));
  foldN("yt-list", `${rows.length} ${g === "live" ? "live rips" : "channels"}`);
  $("#yt-list").innerHTML = (days.length < 2 ? empty("Daily views start after a second day of logs", "", "clock") : "") +
    rows.map((v) => xrow({ href: `https://www.youtube.com/watch?v=${v.video}`, title: esc(v.ch), meta: esc(v.title || ""), num: nfmt(v.views ?? 0), sub: v.median ? "median views" : v.published ? fmtDay(v.published.slice(0, 10)) : "", nav: 1 })).join("");
  cap($("#yt-list"), 6);
}

// ---------- Set detail ----------
const sdState = { src: "tcg", days: 30, show: { price: 1, supply: 1, sales: 0, signals: 0 } };
const SD_SIG = { buy: ["rgba(61,214,140,.12)", "BUY"], watch: ["rgba(232,185,49,.1)", "WATCH"], neutral: ["rgba(165,150,191,0)", "NEUTRAL"] };
function sdSignals(win, w) {
  const L = Math.ceil(7 / w), sold7 = (i) => win.slice(Math.max(0, i - L + 1), i + 1).reduce((a, x) => a + (x.sold ?? 0), 0);
  return win.map((x, i) => {
    const then = i >= L ? win[i - L].supply : null;
    if (x.supply == null || then == null || i < 2 * L) return null;
    const perDay = sold7(i) / (L * w), n = (sold7(i) > sold7(i - L)) + (x.supply <= then * 0.9) + (perDay > 0 && x.supply / perDay < 25);
    return n === 3 ? "buy" : n === 2 ? "watch" : "neutral";
  });
}
// signal bands: soft background tint only (BUY green, WATCH gold); the label is in the tooltip, no vertical text
const sdBands = { id: "sdBands", beforeDatasetsDraw(chart) {
  const sig = chart.config.options.sdSig; if (!sig || !sdState.show.signals) return;
  const x = chart.scales.x, a = chart.chartArea, c = chart.ctx, half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2 || 0;
  c.save();
  for (let i = 0; i < sig.length;) { let j = i; while (j + 1 < sig.length && sig[j + 1] === sig[i]) j++;
    if (sig[i]) { const x0 = Math.max(x.getPixelForValue(i) - half, a.left), x1 = Math.min(x.getPixelForValue(j) + half, a.right);
      c.fillStyle = SD_SIG[sig[i]][0]; c.fillRect(x0, a.top, x1 - x0, a.bottom - a.top); }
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
const SD_LAYERS = [["price", "Price", "--pos"], ["supply", "Supply", "--s2"], ["sales", "Sales volume", "--s4"], ["signals", "Signal bands", "--ink-3"]];
function drawSD(s) {
  $("#sd-range").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", +b.dataset.d === sdState.days); b.onclick = () => { sdState.days = +b.dataset.d; drawSD(s); }; });
  const { win, w } = sdWindows(s), sig = sdSignals(win, w), sh = sdState.show;
  const sold = win.reduce((a, x) => a + (x.sold ?? 0), 0), esold = win.reduce((a, x) => a + (x.esold ?? 0), 0);
  const from = s.sales_ebay?.[0]?.[0];
  $("#sd-sold").innerHTML = `≈ <b>${(sold + esold).toLocaleString()}</b> sold in range (TCGplayer + eBay${from ? `, eBay logged from ${fmtDay(from)}` : ""}) · ${win.length} ${w === 7 ? "weeks" : "3-day windows"}`;
  $("#sd-legend").innerHTML = SD_LAYERS.map(([k, n, c]) => `<label class="${sh[k] ? "on" : ""}" style="--c:var(${c})"><input type="checkbox" data-k="${k}" ${sh[k] ? "checked" : ""}><i></i>${n}</label>`).join("");
  $("#sd-legend").querySelectorAll("input").forEach((x) => x.onchange = () => { sh[x.dataset.k] = x.checked ? 1 : 0; drawSD(s); });
  const { ink, grid } = chrome(), span = win.length ? (dts(win.at(-1).label) - dts(win[0].label)) / 864e5 : 0;
  const pos = css("--pos"), c1 = css("--s2"), c3 = css("--s4");
  draw("sd", $("#sd-chart"), { type: "bar", data: { labels: win.map((x) => x.label), datasets: [
      { type: "line", label: "Price", data: win.map((x) => x.price), hidden: !sh.price, borderColor: pos, borderWidth: 2.4, pointRadius: 0, tension: 0.3, spanGaps: true, yAxisID: "y" },
      { type: "line", label: "PriceCharting (eBay, monthly)", data: win.map((x) => x.pc), hidden: !sh.price, borderColor: css("--accent"), borderWidth: 1.6, borderDash: [4, 3], pointRadius: 0, tension: 0.25, spanGaps: true, yAxisID: "y" },
      // all TCGplayer listings at any price, own axis: the 20% band rides up with a rising price and hides a squeeze (2026-12-26)
      { type: "line", label: "All TCGplayer listings", data: win.map((x) => x.all), hidden: !sh.supply, borderColor: css("--s1"), borderWidth: 1.6, borderDash: [2, 3], pointRadius: 0, spanGaps: true, yAxisID: "y2" },
      { label: "Supply", data: win.map((x) => x.supply), hidden: !sh.supply, stack: "supply", backgroundColor: c1 + "80", borderRadius: 3, yAxisID: "y1", barPercentage: 0.9, categoryPercentage: 0.75 },
      { label: "Sold", data: win.map((x) => x.sold == null && x.esold == null ? null : (x.sold ?? 0) + (x.esold ?? 0)), hidden: !sh.sales, stack: "sold", backgroundColor: c3 + "99", borderRadius: 3, yAxisID: "y1", barPercentage: 0.9, categoryPercentage: 0.75 }] },
    plugins: [sdBands], options: { sdSig: sig, responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => it.length ? fmtDay(it[0].label) + (sh.signals && sig[it[0].dataIndex] ? " · " + SD_SIG[sig[it[0].dataIndex]][1] : "") : "",
        label: (it) => `${it.dataset.label}${w > 1 && it.dataset.label.startsWith("Sold") ? (w === 7 ? " (week)" : " (3 days)") : ""}: ${it.dataset.yAxisID === "y" ? usd(it.parsed.y) : it.parsed.y}` } } },
      scales: { x: { stacked: true, grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: span > 120 ? tickMon : tickDay } },
        y: { position: "left", beginAtZero: false, grace: "8%", display: !!sh.price, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 5, callback: (v) => "$" + v } },
        y2: { display: false, beginAtZero: false, grace: "30%" },
        y1: { position: "right", stacked: true, beginAtZero: true, display: !!(sh.supply || sh.sales), grid: { display: !sh.price, color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 5, precision: 0 } } } } });
}
const fold = (name, title, num, inner, open) => `<div class="fold${open ? " open" : ""}" data-fold="${name}"><button class="fold-h"><span class="fold-t">${title}</span><span class="fold-n">${num}</span>${CHEV}</button><div class="fold-b"><div class="in">${inner}</div></div></div>`;
function renderSet(pid) {
  const s = S.sets.find((x) => String(x.pid) === String(pid)); if (!s) { location.hash = ""; return; }
  const c = s.cards || {}, sp = s.score_parts;
  const top = c.top || [], shares = top.map((x) => x.price / (c.set_value || 1));
  const tot = s.sold4w + (s.ebay_sold4w || 0), trend = s.sold_prev4w ? s.sold4w / s.sold_prev4w - 1 : null;
  const supply = `<div class="grid2">
      ${stat("Listed within 20%", s.units ?? "—", s.units != null ? `${s.units_tcg ?? 0} TCGplayer + ${s.units_ebay ?? 0} eBay` : "")}
      ${stat("Days of stock", s.days_stock ?? "—", s.per_day ? `selling ${s.per_day >= 10 ? Math.round(s.per_day) : (+s.per_day).toFixed(1)}/day` : "")}
      ${stat("Stock, 7 days", s.supply_chg7 != null ? `<span class="${cls(-s.supply_chg7, 0)}">${pct(s.supply_chg7, 0)}</span>` : "—", "listings within 20%")}
      ${stat("Squeeze", s.squeeze ? "On" : "None", s.squeeze ? sqTitle(s) : "price and listings not squeezing")}
      ${s.cooking ? stat("Cooking", `${s.cooking.months} months`, cookTitle(s), true) : ""}</div>
    <div id="set-ladder" hidden><div class="caps" style="margin:18px 0 2px">Supply wall <span id="lad-hint"></span></div>
      <div class="grid2" id="lad-stats" style="margin-top:10px"></div>
      <div class="chart-box short"><canvas id="lad-chart"></canvas></div>
      <p class="note">Every live TCGplayer listing, boxes per 5% price step vs market. What has to sell before the price can climb.</p></div>`;
  const sales = `<div class="grid2">
      ${stat("Sold, 4 weeks", tot.toLocaleString(), `${s.sold4w} TCGplayer + ${s.ebay_sold4w || 0} eBay`)}
      ${stat("TCGplayer trend", trend != null ? chg(trend, 0) : "—", "4 wks vs 4 before")}
      ${stat("eBay sold, 14 days", s.ebay_sold14 || "—", s.last_sale ? `last ${usd(s.last_sale[1])} on ${fmtDay(s.last_sale[0])}` : "")}
      ${stat("eBay sold, 30 days", s.ebay30 ? usd(s.ebay30.median) : "—", s.ebay30 ? `${s.ebay30.n} sales · ${usd(s.ebay30.lo)}–${usd(s.ebay30.hi)}` : "")}
      ${stat("eBay median vs TCGplayer", usd(s.ebay_median14), s.ebay_gap != null ? `<span class="${cls(-s.ebay_gap, 0)}">${pct(s.ebay_gap)}</span> vs TCGplayer` : "", true)}</div>`;
  const value = `<div class="grid2">
      ${stat("Price", usd(s.market), s.price_src === "tcg" ? "TCGplayer, few recent sales" : `eBay sales, ${s.price_src === "ebay14" ? 14 : 30} days · ${s.price_n} sales`)}
      ${stat("TCGplayer market", usd(s.tcg_market ?? s.market), "listed")}
      ${stat("12 weeks", chg(s.chg12w, 1))}${stat("1 year", chg(s.chg52w, 0))}
      ${stat("× MSRP", s.x_msrp ? s.x_msrp.toFixed(1) + "×" : "—", s.msrp ? `MSRP ${usd(s.msrp)}` : "")}
      ${stat("Per pack", usd(s.market / (PACKS[s.kind] || 9)), `${PACKS[s.kind] || 9} packs`)}
      ${stat("Set value ÷ box", c.set_value ? (c.set_value / s.market).toFixed(1) + "×" : "—", c.set_value ? `${usd(c.set_value)} for one of each` : "")}</div>
    <div class="caps" style="margin:18px 0 4px">Set quality · ${s.tier.toLowerCase()}</div>
    <div class="big-score"><b class="stars">${stars(s.score)}</b><span>${s.score.toFixed(1)} of 10 · hold value</span></div>
    <div class="meter">${[["Chase", sp.chase], ["Depth", sp.depth], ["Growth", sp.growth], ["Scarcity", sp.scarcity]].map(([n, v]) =>
      v == null ? `<div class="row"><span>${n}</span><span class="note">too new to judge, not counted</span><b>—</b></div>`
        : `<div class="row"><span>${n}</span><span class="stars">${stars(v * 4)}</span><b>${(v * 4).toFixed(1)}/10</b></div>`).join("")}</div>`;
  const signal = `<div class="big-score"><b>${s.signal}</b><span>of 10 · timing${s.week_ago ? ` · ${s.week_ago.signal} on ${fmtDay(s.week_ago.date)}` : ""}</span></div>${sigMeter(s)}
    ${s.signal_parts.supply == null ? `<p class="note">Supply part needs a week of daily logs.</p>` : ""}
    <p class="note">Demand rising + supply falling + few days of stock + price holding. BUY: 9+ of 10 with the price up 5%+ in 4 weeks. WATCH: 6+.</p>`;
  const chase = `<div class="grid2">
      ${stat("Top card", usd(c.top1))}${stat("10th best card", usd(c.tenth))}
      ${stat("Top 10 share", c.top10_share != null ? Math.round(c.top10_share * 100) + "%" : "—", "of set value")}${stat("Cards $100+ / $20+", `${c.over_100 ?? "—"} / ${c.over_20 ?? "—"}`)}</div>
    <div class="conc">${shares.map((v, i) => `<i style="width:${(v * 100).toFixed(2)}%;background:hsl(${265 - i * 14} 62% ${70 - i * 3}%)" title="${esc(top[i].name)}"></i>`).join("")}</div>
    ${s.stars?.length ? `<p class="note">Star Pokémon in the top 10: <b>${s.stars.map(esc).join(", ")}</b></p>` : ""}
    <p class="note" style="margin-bottom:14px">${c.top10_share >= 0.8 ? "Carried by one or two chase cards." : c.top10_share <= 0.55 ? "Value spread across many cards: deep set." : "Some depth past the top chases."}</p>
    <div class="seg-toggle chase-n" id="chase-n">${CHASE_N.map((n) => `<button data-n="${n}">Top ${n}</button>`).join("")}</div>
    <div class="cardgrid" id="set-cards">${cardTiles(top)}</div>`;
  $("#view-set").innerHTML = `
    <button class="back" onclick="history.length > 1 ? history.back() : (location.hash = '')">‹ Back</button>
    <div class="panel">
      <div class="hero"><img src="${esc(s.img)}" alt=""><div style="min-width:0"><h1>${esc(short(s))}</h1><div class="s">${esc(s.set)} · ${s.kind} · released ${monYr(s.published.slice(0, 7))}</div>
        <div class="hero-num"><b>${priceNum(s)}</b><span>${chg4(s)} <small class="muted" style="font-weight:400">4 wks</small></span></div></div></div>
      <div class="hero-row"><span class="badges">${sigPill(s, 1)}<span class="muted" style="font-size:12.5px">signal ${s.signal}/10</span></span>
        <span class="stars" title="${s.score.toFixed(1)} of 10">${stars(s.score)}</span><span class="muted" style="font-size:12.5px">${s.score.toFixed(1)} ${s.tier.toLowerCase()}</span>
        <span class="badges">${squeeze(s)}${cook(s)}${eraKind(s)}</span></div>
      ${linkRow([["TCGplayer", tcgUrl(s), 1], ["eBay (US)", ebayUrl(s), 1], ["Compare", "#compare"]]).replace('class="links"', 'class="links" style="margin-top:16px"')}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Price, supply &amp; demand</h2><button class="how-t" data-how="sd-how">How this works ›</button></div>
      <div class="how" id="sd-how"><div><p>Price = TCGplayer weekly (last year); dashed = PriceCharting monthly from eBay sales (years back). Supply = boxes listed within 20% of market on TCGplayer + eBay, logged daily since Dec 2026; the dotted orange line is every TCGplayer listing at any price (its own scale), which shows a squeeze the 20% band can hide. Sold = TCGplayer, plus eBay from when our eBay log starts. Signal bands tint the weeks that scored BUY (green) or WATCH (gold).</p></div></div>
      <div class="seg-toggle" id="sd-range"><button data-d="30">1M</button><button data-d="90">3M</button><button data-d="180">6M</button><button data-d="365">1Y</button><button data-d="1096">3Y</button><button data-d="0">All</button></div>
      <div class="chart-box tall"><canvas id="sd-chart"></canvas></div>
      <div class="sd-legend" id="sd-legend"></div>
      <div class="sd-sold" id="sd-sold"></div>
    </div>
    ${fold("supply", "Supply", `${s.units ?? "—"} listed · ${s.days_stock ?? "—"} days`, supply)}
    ${fold("sales", "Sales", `${tot.toLocaleString()} sold / 4 wks`, sales)}
    ${fold("value", "Value", s.x_msrp ? `${s.x_msrp.toFixed(1)}× MSRP` : usd(s.market), value)}
    ${fold("signal", "Buy signal", `${s.signal}/10 · ${s.signal_tier.toLowerCase()}`, signal)}
    <div id="set-gt" hidden>${fold("set-gt", "Search interest", "Google, US, 90 days", `<div class="chart-box short"><canvas id="set-gt-chart"></canvas></div><p class="note">100 = this set's busiest day. Gray = daily, line = 7-day average.</p>`)}</div>
    <div class="panel" style="margin-top:24px">
      <div class="panel-head"><h2>Chase cards</h2><span class="hint">${c.cards ?? "—"} cards · ${usd(c.set_value)} for one of each</span></div>
      ${chase}
    </div>`;
  chaseTabs(s, top);
  drawSD(s);
  setTrends(s);
  setLadder(s);
}
// Chase cards: Top 10 / 25 / 50 / 100 tabs. Top 10 ships in sets.json; the top 100 per set load from ../set_cards.json
// (pmt.set_cards, slim rows [name, number, rarity, price, productId]) the first time a set page opens.
const CHASE_N = [10, 25, 50, 100];
let SETCARDS = null;
const cardTiles = (xs) => xs.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener" title="${esc(x.rarity || "")}"><img loading="lazy" decoding="async" src="${esc(x.img.replace("_200w", "_400w"))}" alt=""><div class="t">${esc(x.name)}</div><div class="s">${usd(x.price)} · ${esc(x.number)}</div></a>`).join("");
const chaseGet = () => { try { return +localStorage.getItem("v2.chaseN") || 10; } catch { return 10; } };
const chaseSet = (n) => { try { localStorage.setItem("v2.chaseN", n); } catch {} };
async function chaseTabs(s, top10) {
  const el = $("#chase-n"), grid = $("#set-cards"); if (!el || !grid) return;
  let cards = top10, loaded = false;
  const paint = () => {
    const have = cards.length;
    let n = chaseGet(); if (!CHASE_N.includes(n)) n = 10;
    // once the list is in: tabs past the set's count are disabled, except the first one past it, which reads "All N"
    const ok = (k, i) => !loaded || i === 0 || k <= have || CHASE_N[i - 1] < have;
    const pick = CHASE_N.filter(ok).includes(n) ? n : Math.max(...CHASE_N.filter(ok));
    el.querySelectorAll("button").forEach((b, i) => { const k = +b.dataset.n; b.disabled = !ok(k, i); b.classList.toggle("on", k === pick);
      b.textContent = loaded && k > have && ok(k, i) && i > 0 ? `All ${have}` : `Top ${k}`; });
    grid.innerHTML = cardTiles(cards.slice(0, pick));
  };
  el.querySelectorAll("button").forEach((b) => b.onclick = () => { if (b.disabled) return; chaseSet(+b.dataset.n); paint(); });
  paint();
  if (SETCARDS === null) { try { SETCARDS = await (await fetch("../set_cards.json?v=" + S.at, { cache: "no-store" })).json(); } catch { SETCARDS = false; } }
  if ($("#set-cards") !== grid) return;  // left the page while loading
  if (!SETCARDS) return;  // no file: Top 10 from sets.json stays
  loaded = true;
  // extras (UPC, PC ETB) share their set's cards: fall back to the set's box / ETB
  const main = S.sets.find((x) => x.set === s.set && (x.kind === "Booster Box" || x.kind === "Elite Trainer Box"));
  const rows = SETCARDS[s.pid] || (main && SETCARDS[main.pid]);
  if (!rows || !rows.length) return paint();
  cards = rows.map(([name, number, rarity, price, id]) => ({ name, number, rarity, price, img: `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg`, url: `https://www.tcgplayer.com/product/${id}` }));
  paint();
}
async function setLadder(s) {
  if (LAD === null) { try { LAD = await (await fetch("../ladder.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { LAD = false; } }
  const L = LAD && LAD[s.pid]; if (!L || !$("#set-ladder")) return;
  $("#set-ladder").hidden = false;
  $("#lad-hint").textContent = "· " + new Date(L.at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  $("#lad-stats").innerHTML = stat("At or under market", L.cum0) + stat("Under market +10%", L.cum10) + stat("Under market +20%", L.cum20) + stat("All listed (boxes)", L.boxes.toLocaleString());
  const { ink, grid } = chrome();
  draw("lad", $("#lad-chart"), { type: "bar", data: { labels: L.steps.map((x) => x[0]), datasets: [{ label: "Boxes", data: L.steps.map((x) => x[1]),
      backgroundColor: L.steps.map((x) => x[0] < 0 ? "rgba(61,214,140,.6)" : x[0] < 0.1 ? "rgba(232,185,49,.6)" : "rgba(91,155,255,.5)"), borderRadius: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { callbacks: {
        title: (it) => { const v = +it[0].label; return `${usd(L.market * (1 + v))}–${usd(L.market * (1 + v + 0.05))} (${v >= 0 ? "+" : ""}${Math.round(v * 100)}% to ${v + 0.05 >= 0 ? "+" : ""}${Math.round((v + 0.05) * 100)}%)`; },
        label: (it) => `${it.parsed.y} boxes, ${L.steps[it.dataIndex][2]} listings` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback: function (v) { const x = +this.getLabelForValue(v); return (x > 0 ? "+" : "") + Math.round(x * 100) + "%"; } } },
        y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, precision: 0, maxTicksLimit: 4 } } } } });
}
async function setTrends(s) {
  if (GT === null) { try { GT = await (await fetch("../set_trends.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { GT = false; } }
  const n = short(s), raw = GT && GT.series[n]; if (!raw || !$("#set-gt")) return;
  const peak = Math.max(...raw.filter((v) => v != null)) || 1, ser = raw.map((v) => v == null ? null : v / peak * 100);  // 100 = this set's busiest day
  $("#set-gt").hidden = false;
  const { ink, grid } = chrome();
  const avg = ser.map((_, i) => { const w = ser.slice(Math.max(0, i - 6), i + 1).filter((v) => v != null); return w.length ? w.reduce((a, v) => a + v, 0) / w.length : null; });
  draw("setgt", $("#set-gt-chart"), { type: "line", data: { labels: GT.days, datasets: [
      { label: "Daily", data: ser, borderColor: css("--ink-3"), borderWidth: 1, pointRadius: 0, tension: 0.2 },
      { label: "7-day avg", data: avg, borderColor: css("--s5"), borderWidth: 2.2, pointRadius: 0, tension: 0.3 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: tickDay } },
        y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 4 } } } } });
}

// ---------- Compare ----------
// colors ride with the set (slot), so a chip's dot always matches its line; chips wrap so none hide off-screen
const cmp = { ids: [], mode: "price" };
function renderCompare() {
  if (!cmp.ids.length) cmp.ids = S.sets.filter((s) => /Prismatic|Crown Zenith|Ascended|Evolving Skies/.test(s.name)).map((s) => s.pid).slice(0, 4);
  const pick = cmp.ids.map((id) => S.sets.find((s) => s.pid === id)).filter(Boolean);
  $("#cmp-add").innerHTML = `<option value="">+ Add a set${pick.length >= 4 ? " (replaces the last)" : ""}</option>` + [...S.sets].sort((a, b) => short(a).localeCompare(short(b)))
    .filter((s) => !cmp.ids.includes(s.pid)).map((s) => `<option value="${s.pid}">${esc(short(s))} (${s.era} ${kindShort(s)})</option>`).join("");
  $("#cmp-add").onchange = (e) => { if (e.target.value) { cmp.ids = cmp.ids.length >= 4 ? [...cmp.ids.slice(0, 3), +e.target.value] : [...cmp.ids, +e.target.value]; renderCompare(); } };
  const weeks = [...new Set(pick.flatMap((s) => s.sales7.map((r) => r[0])))].sort().slice(0, -1);
  const hasData = (s) => s.sales7.some((r) => weeks.includes(r[0]) && (cmp.mode === "sold" ? r[1] != null : r[2]));
  $("#cmp-chips").innerHTML = pick.map((s, i) => `<button data-id="${s.pid}" title="Remove"><i style="--c:var(${PAL[i]})"></i><span>${esc(short(s))}</span>${hasData(s) ? "" : "<em>no data</em>"}<em>✕</em></button>`).join("");
  $("#cmp-chips").querySelectorAll("button").forEach((b) => b.onclick = () => { cmp.ids = cmp.ids.filter((x) => x !== +b.dataset.id); renderCompare(); });
  $("#cmp-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.m === cmp.mode); b.onclick = () => { cmp.mode = b.dataset.m; renderCompare(); }; });
  const ds = pick.map((s, i) => { const m = Object.fromEntries(s.sales7.map((r) => [r[0], r])), base = s.sales7.find((r) => r[2] > 0)?.[2];
    return { label: short(s), borderColor: css(PAL[i]), backgroundColor: css(PAL[i]), borderWidth: 2.2, pointRadius: 0, tension: 0.3, spanGaps: true,
      data: weeks.map((w) => { const r = m[w]; if (!r) return null; return cmp.mode === "sold" ? r[1] : cmp.mode === "index" ? (r[2] && base ? (r[2] / base - 1) * 100 : null) : r[2] || null; }) }; });
  const { ink, grid } = chrome();
  const fmt = (v) => cmp.mode === "price" ? usd(v) : cmp.mode === "index" ? (v > 0 ? "+" : "") + Math.round(v) + "%" : v;
  draw("cmp", $("#cmp-chart"), { type: "line", data: { labels: weeks, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: "index", intersect: false }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => it.length ? "Week of " + fmtDay(it[0].label) : "", label: (it) => `${it.dataset.label}: ${fmt(it.parsed.y)}` } } },
    scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: tickMon } },
      y: { type: "linear", grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 6, callback: fmt } } } } });
}

// ---------- Rip ----------
async function renderRip() {
  if (RIP === null) { try { RIP = await (await fetch("../rip.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { RIP = false; } }
  if (!RIP || !RIP.sets.length) { $("#rip-prods").innerHTML = empty("No rip data yet", "pack odds and prices load once a set is tracked", "box"); return; }
  state.rip ||= RIP.sets[0].set;
  const s = RIP.sets.find((x) => x.set === state.rip) || RIP.sets[0];
  $("#rip-sets").innerHTML = RIP.sets.map((x) => `<button data-k="${esc(x.set)}" class="${x.set === s.set ? "on" : ""}">${esc(x.set)}</button>`).join("");
  $("#rip-sets").querySelectorAll("button").forEach((b) => b.onclick = () => { state.rip = b.dataset.k; renderRip(); });
  const on = $("#rip-sets .on"); if (on) $("#rip-sets").scrollLeft = on.offsetLeft - $("#rip-sets").offsetLeft - 16;  // 21 sets: keep the chosen one in view
  $("#rip-at").textContent = "prices " + new Date(RIP.at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const P = s.products.filter((p) => p.price), best = [...P].sort((a, b) => a.per_pack - b.per_pack)[0], one = P.find((p) => p.packs === 1);
  const ch = s.chase_tier || { name: "SIR", odds: s.tiers.find((t) => /Special Illustration/.test(t.label))?.odds };
  $("#rip-pulse").innerHTML = [["Avg pack value", usd(s.ev_pack), "hits + guaranteed slot"], ["Cheapest per pack", usd(best.per_pack), best.label],
    [ch.name + " odds", ch.odds ? "1 in " + ch.odds : "—", "per pack"], one ? ["Pack price", usd(one.price), "loose, TCGplayer"] : [P[0].label, usd(P[0].price), `${P[0].packs} packs, TCGplayer`]]
    .map(([k, v, sub]) => `<div><small>${k}</small><b>${v}</b><div class="sub2">${esc(sub)}</div></div>`).join("");
  const cheap = (x) => x.products.filter((p) => p.price).sort((a, b) => a.per_pack - b.per_pack)[0];
  const ranked = RIP.sets.filter(cheap).sort((a, b) => cheap(b).ret - cheap(a).ret);
  foldN("rip-all", `${ranked.length} sets`);
  $("#rip-all").innerHTML = ranked.map((x) => { const p = cheap(x);
    return xrow({ img: p.img, prod: 1, title: esc(x.set), meta: `${esc(p.label)} ${usd(p.price)} · pulls ${usd(p.ev)}`, num: Math.round(p.ret * 100) + "%", sub: "back" }); }).join("");
  $("#rip-all").querySelectorAll(":scope > li").forEach((li, i) => li.onclick = () => { state.rip = ranked[i].set; renderRip(); $("#view-rip").scrollIntoView({ block: "start" }); });
  cap($("#rip-all"), 6);
  $("#rip-prods").innerHTML = [...P].sort((a, b) => a.per_pack - b.per_pack).map((p) => xrow({ img: p.img, prod: 1, title: esc(p.label), meta: `${usd(p.price)} · ${p.packs} pack${p.packs > 1 ? "s" : ""}`,
    num: usd(p.per_pack), sub: `back ~${Math.round(p.ret * 100)}%`,
    body: `<div class="grid2">${stat("Packs", p.packs + (p.bonus ? " + Classic" : ""), p.bonus ? `bonus pack worth ${usd(p.bonus)}` : "")}${stat(ch.name + " chance", Math.round((p.p_chase ?? p.p_sir) * 100) + "%", "at least one in the product")}
      ${stat("Price, 4 weeks", chg(p.chg4w, 0), usd(p.price) + " now")}${stat("Pull value", usd(p.ev), `≈ ${Math.round(p.ret * 100)}% of the price back`)}
      ${p.sold4w != null ? stat("Sold, 4 weeks", p.sold4w, "TCGplayer") : ""}</div>${p.pid ? linkRow([["TCGplayer", `https://www.tcgplayer.com/product/${p.pid}`, 1]]) : ""}` })).join("");
  $("#rip-pnote").textContent = "Per pack = (price − bonus pack value) ÷ packs. \"Back\" = average card value you pull ÷ price; promos and accessories not counted.";
  const { ink, grid } = chrome();
  const days = [...new Set(P.flatMap((p) => p.weeks.map((w) => w[0])))].sort().slice(-20);
  const lines = P.map((p, i) => ({ p, c: css(PAL[i % PAL.length]), v: PAL[i % PAL.length] }));
  foldN("rip-chart", `best ${usd(best.per_pack)}`);
  $("#rip-key").innerHTML = lines.map((x) => `<span><i style="--c:var(${x.v})"></i>${esc(x.p.label)}</span>`).join("") + `<span><i style="--c:var(--ink-2);height:0;border-top:2px dashed var(--ink-2);background:none"></i>Avg pack value</span>`;
  draw("rip", $("#rip-chart"), { type: "line", data: { labels: days, datasets: [
    ...lines.map(({ p, c }) => { const m = Object.fromEntries(p.weeks.map((w) => [w[0], (w[2] - (p.bonus || 0)) / p.packs]));
      return { label: p.label, data: days.map((d) => m[d] != null ? +m[d].toFixed(2) : null), borderColor: c, borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true }; }),
    { label: "Avg pack value", data: days.map(() => s.ev_pack), borderColor: css("--ink-2"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${usd(c.parsed.y)}` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, callback: tickDay } },
        y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 5, callback: (v) => "$" + v } } } } });
  foldN("rip-tiers", `avg pack ${usd(s.ev_pack)}`);
  $("#rip-tiers").innerHTML = [xrow({ title: esc(s.base.name), meta: `every pack · avg ${usd(s.base.avg)}`, num: usd(s.base.avg), sub: "per pack", still: 1 }),
    ...s.tiers.map((t) => xrow({ img: t.top ? t.top.img : "", card: 1, title: `${esc(t.label)} · 1 in ${t.odds.toLocaleString()}`,
      meta: `${t.cards} cards · avg ${usd(t.avg)}${t.top ? " · best " + esc(t.top.name) + " " + usd(t.top.price) : ""}`, num: usd(t.ev), sub: "per pack", still: 1 }))].join("");
  $("#rip-src").textContent = `Odds: ${s.source}. ${s.note} Card prices: TCGplayer market.`;
  $("#rip-chase").innerHTML = s.chase.map((c) => `<a><img loading="lazy" src="${esc(c.img)}" alt=""><div class="t">${esc(c.name)}</div><div class="s">${usd(c.price)} · ${esc(c.rarity)}</div></a>`).join("");
  cap($("#rip-chase"), 6);
}

// ---------- today (the 8 AM brief, pmt.brief) ----------
let BRIEF = null;
async function renderToday() {
  if (BRIEF === null) { try { BRIEF = await (await fetch("../brief.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { BRIEF = false; } }
  const b = BRIEF; if (!b) { $("#today-read").textContent = "No brief yet."; ["#today-focus", "#today-up", "#today-down"].forEach((id) => $(id).innerHTML = empty("No brief yet", "it lands at 8 AM", "clock")); return; }
  $("#today-at").textContent = "This morning · " + new Date(b.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  // pause end = brief day + days left (pmt.brief PAUSE_END), never a hard-coded date
  const pauseEnd = b.pause_days > 0 ? fmtDay(isoDay(dts(b.at.slice(0, 10)) + b.pause_days * 864e5)) : "";
  $("#today-read").innerHTML = esc(b.read);
  $("#today-pause").innerHTML = b.pause_days > 0 ? `<div class="pause"><i></i>Your buying pause: ${b.pause_days} day${b.pause_days > 1 ? "s" : ""} left (ends ${pauseEnd})</div>` : "";
  const p = b.psa, x = b.sealed;
  $("#today-pulse").innerHTML = [
    ["PSA 10s vs summer", pct(p.vs_summer, 0), cls(p.vs_summer, 0), `peak ${pct(p.peak, 0)}`],
    ["PSA 10 sales, 4 wks", pct(p.volume_4w, 0), cls(p.volume_4w, 0), `${pct(p.volume_from_peak, 0)} from peak week`],
    ["S&V PSA 10s", pct(p.sv_vs_summer, 0), cls(p.sv_vs_summer, 0), "vs summer"],
    ["Sealed, 4 wks", pct(x.chg4w, 1), cls(x.chg4w), `modern · 1 wk ${pct(x.chg1w, 1)}`],
  ].map(([k, v, c, sub]) => `<div><small>${k}</small><b class="${c}">${v}</b><div class="sub2">${sub}</div></div>`).join("");
  const nm = (n) => n.replace(/ Elite Trainer Box/, " ETB").replace(/ Ultra-Premium Collection/, " UPC").replace(/ Booster Box$/, " Box");
  const row = (f) => { const inS = S.sets.some((s) => s.pid === f.pid);
    return xrow({ img: f.img, prod: 1, title: esc(nm(f.name)), badges: `${sigPill(f)}<span class="tag">${f.days_stock ?? "—"} days of stock</span>`,
      num: usd(f.market), sub: chg(f.chg4w, 1) + " 4w",
      body: `<div class="grid2">${stat("Listed", f.units ?? "—", f.units_dd != null ? `${f.units_dd > 0 ? "+" : ""}${f.units_dd} today` : f.market_jump ? "TCGplayer price jumped, skip today's change" : "")}
        ${stat("Days of stock", f.days_stock ?? "—", "TCGplayer + eBay")}${stat("Sold, 4 weeks", f.sold4w)}${stat("eBay, 30 days", f.ebay30 ? usd(f.ebay30) : "—", f.ebay_n ? `${f.ebay_n} sales` : "")}
        ${stat("1 week", chg(f.chg1w, 1))}${stat("Signal", `${f.signal}/10`, f.signal_tier)}</div>
        ${linkRow([inS && ["Set page ›", "#set=" + f.pid], ["TCGplayer", `https://www.tcgplayer.com/product/${f.pid}`, 1]])}` }); };
  $("#today-focus").innerHTML = b.focus.map(row).join("") || empty("No products tracked", "");
  $("#today-up").innerHTML = x.up.map(row).join("") || empty("Nothing up", "");
  $("#today-down").innerHTML = x.down.map(row).join("") || empty("Nothing down", "");
  foldN("today-up", `${x.up.length} products`); foldN("today-down", `${x.down.length} products`);
  // BUY list: three names, then "+N more"
  $("#today-watch").textContent = `${x.watch} on WATCH`;
  const pill = (n) => `<span class="tag">${esc(nm(n))}</span>`;
  $("#today-buy").innerHTML = x.buy.length ? x.buy.slice(0, 3).map(pill).join("") + (x.buy.length > 3 ? `<button class="tag" id="buy-more">+${x.buy.length - 3} more</button>` : "")
    : `<span class="muted">No BUY signals today</span>`;
  $("#buy-more")?.addEventListener("click", (e) => { e.target.outerHTML = x.buy.slice(3).map(pill).join(""); });
  $("#brief-sub").textContent = `${x.buy.length} BUY · ${x.watch} WATCH · ${new Date(b.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

// ---------- Magic (Universes Beyond vs Lord of the Rings, pmt.ub_index) ----------
let UB = null;
async function renderMagic() {
  if (UB === null) { try { UB = await (await fetch("../ub.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { UB = false; } }
  if (!UB || !UB.sets.length) { $("#ub-sets").innerHTML = empty("No Magic data yet", "", "box"); return; }
  state.ub ||= "box"; state.ubPick ||= UB.guide;
  $("#ub-at").textContent = "months since release · " + new Date(UB.at + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  $("#ub-mode").querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.k === state.ub); b.onclick = () => { state.ub = b.dataset.k; renderMagic(); }; });
  const key = state.ub, guide = UB.sets.find((s) => s.slug === UB.guide), sets = UB.sets.filter((s) => s[key].length);
  const maxAge = Math.max(...sets.map((s) => s[key].at(-1)[0])), ages = [...Array(maxAge + 1).keys()];
  const { ink, grid } = chrome();
  const fmt = (v) => key === "box" ? usd(v) : Math.round(v);
  // colors follow the set (its place in the full list), LOTR the thick ink line; past six sets, gray
  const others = UB.sets.filter((s) => s.slug !== UB.guide), colorOf = (s) => s.slug === UB.guide ? "--ink" : PAL[others.indexOf(s)] || "--ink-3";
  $("#ub-key").innerHTML = sets.map((s) => `<span><i style="--c:var(${colorOf(s)})${s.slug === UB.guide ? ";height:4px" : ""}"></i>${esc(s.name)}</span>`).join("");
  draw("ub", $("#ub-chart"), { type: "line", data: { labels: ages, datasets: sets.map((s) => {
    const m = Object.fromEntries(s[key]), g = s.slug === UB.guide;
    return { label: s.name, data: ages.map((a) => m[a] ?? null), borderColor: css(colorOf(s)), borderWidth: g ? 3.5 : 1.6,
      pointRadius: 0, tension: 0.25, spanGaps: true, order: g ? 0 : 1 }; }) },
    options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => it.length ? `Month ${it[0].label}` : "", label: (c) => `${c.dataset.label}: ${fmt(c.parsed.y)}` } } },
      scales: { x: { grid: { display: false }, ticks: { color: ink, font: TF, maxRotation: 0, autoSkip: true, maxTicksLimit: 8, callback: function (v) { return this.getLabelForValue(v) + "m"; } } },
        y: { type: "logarithmic", grid: { color: grid }, border: { display: false }, ticks: { color: ink, font: TF, maxTicksLimit: 6, callback: (v) => fmt(v) } } } } });
  $("#ub-note").textContent = key === "box"
    ? "Collector booster box or display, PriceCharting monthly, log scale so a $400 box and a $1,200 box climb at comparable slopes. LOTR's early months are left out: PriceCharting tracked a different product there. Each set's pill compares its box's last 6 months with LOTR's 6 months at the same age."
    : "Average monthly change of each set's top chase PSA 10s (sold at least a few times a month), chained; 100 = first month 3+ cards traded. Thin sales, so read the direction, not the exact level.";
  const at = (pts, age) => { let v = null; for (const [a, x] of pts) if (a <= age) v = x; return v; };
  const chgAt = (pts, age, back) => { const a = at(pts, age), b = at(pts, age - back); return a && b && age - back >= pts[0][0] ? a / b - 1 : null; };
  $("#ub-sets").innerHTML = UB.sets.map((s) => {
    const nowBox = s.box.at(-1)?.[1], low = s.box.length ? Math.min(...s.box.map((p) => p[1])) : null;
    const g6 = chgAt(guide.box, s.age, 6), s6 = chgAt(s.box, s.age, 6), p = s.psa.at(-1)?.[1], isG = s.slug === UB.guide;
    const vs = !isG && s6 != null && g6 != null ? (1 + s6) / (1 + g6) - 1 : null;
    const pill = isG ? `<span class="pill vs">guide</span>` : vs != null ? `<span class="pill vs"><span class="${cls(vs, 0)}">${pct(vs)}</span> vs LOTR</span>` : `<span class="pill vs">too new</span>`;
    return xrow({ img: s.top[0] ? "../" + s.top[0].img : "", card: 1, title: esc(s.name), meta: `${s.age} mo old${s.box_name ? " · " + usd(nowBox) : ""}`, num: pill,
      body: `<div class="grid2">${stat("Collector box", s.box_name ? usd(nowBox) : "—", s.box_name ? esc(s.box_name) : "no collector box tracked", !!s.box_name && s.box_name.length > 24)}
        ${stat("Box, last 6 months", chg(s6, 0), low ? `${pct(nowBox / low - 1)} above its low` : "")}
        ${isG ? "" : stat("LOTR at the same age", g6 == null ? "—" : chg(g6, 0), `6 months to month ${s.age}`)}
        ${stat("PSA 10 index", p ? Math.round(p) : "—", "100 = first traded month")}${s.release ? stat("Released", monYr(s.release.slice(0, 7))) : ""}</div>` });
  }).join("");
  const withCards = UB.sets.filter((s) => s.top.length);
  $("#ub-pick").innerHTML = withCards.map((s) => `<button data-k="${esc(s.slug)}" class="${s.slug === state.ubPick ? "on" : ""}">${esc(s.name)}</button>`).join("");
  $("#ub-pick").querySelectorAll("button").forEach((b) => b.onclick = () => { state.ubPick = b.dataset.k; renderMagic(); });
  const pick = withCards.find((s) => s.slug === state.ubPick) || withCards[0];
  const cname = (c) => c.name.replace(/ #\d+.*$/, "");
  $("#ub-cards").innerHTML = pick.top.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener"><img loading="lazy" src="../${esc(c.img)}" alt="">
    <div class="t">${esc(cname(c))}</div><div class="s">PSA 10 ${usd(c.psa10)}</div><div class="s">${c.chg12 != null ? `<span class="${cls(c.chg12, 0)}">${pct(c.chg12)}</span> 12m` : "— 12m"}</div></a>`).join("");
  cap($("#ub-cards"), 6);
  foldN("ub-detail", `${pick.top.length} cards`);
  $("#ub-detail").innerHTML = pick.top.map((c) => xrow({ href: c.url, img: "../" + c.img, card: 1, title: esc(c.name), meta: `${c.pop != null ? "pop " + c.pop + " · " : ""}${esc(c.volume)}`,
    num: usd(c.psa10), sub: c.raw ? `raw ${usd(c.raw)}` : "PSA 10", nav: 1 })).join("");
}

// ---------- routing ----------
const VIEWS = ["sets", "movers", "signals", "hype", "rip", "compare", "today", "magic"];
function route() {
  const h = location.hash.slice(1), isSet = h.startsWith("set="), view = isSet ? "set" : VIEWS.includes(h) ? h : "sets";
  document.querySelectorAll(".view").forEach((v) => v.hidden = v.id !== "view-" + view);
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  if (view === "sets") renderSets(); else if (view === "movers") renderMovers(); else if (view === "signals") renderSignals();
  else if (view === "hype") renderHype(); else if (view === "set") renderSet(h.slice(4)); else if (view === "compare") renderCompare(); else if (view === "rip") renderRip(); else if (view === "today") renderToday(); else if (view === "magic") renderMagic();
  if (isSet || view === "today" || view === "compare") window.scrollTo(0, 0);
}
document.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => { location.hash = b.dataset.view === "sets" ? "" : b.dataset.view; if (b.dataset.view === "sets") route(); window.scrollTo(0, 0); });
window.addEventListener("hashchange", route);
(async () => {
  S = await (await fetch("../sets.json?v=" + Date.now(), { cache: "no-store" })).json();
  const at = new Date(S.at), today = at.toDateString() === new Date().toDateString();
  $("#updated").textContent = "Every set's booster box, scored daily · updated " + (today ? at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : at.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }));
  route();
  // the Sets page's brief card shows today's BUY count once the brief loads
  if (BRIEF === null) { try { BRIEF = await (await fetch("../brief.json?v=" + Date.now(), { cache: "no-store" })).json(); } catch { BRIEF = false; } }
  if (BRIEF) $("#brief-sub").textContent = `${BRIEF.sealed.buy.length} BUY · ${BRIEF.sealed.watch} WATCH · ${new Date(BRIEF.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
})();
