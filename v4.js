"use strict";
// ---------- v4 tab: one card at a time, as a dark card-detail screen (hero photo, price panel, RAW / GRADED / POP, chart).
// v4.json (pmt.v4) is the card index for the picker; v4cards/<slug>.json has each card's weekly series, recent sales and pop.
// Every price is a median of real sales (no guide values). Uses app.js helpers: $, esc, thumb, store, loadJson, state. ----------
(() => {
  const st = document.createElement("style");
  st.textContent = `
  #view-v4 { --v4-bg: #0b0b0d; --v4-card: #161618; --v4-line: rgba(255,255,255,.09); --v4-ink: #f5f5f7; --v4-ink2: #a1a1a8; --v4-ink3: #6c6c74;
    --v4-teal: #6fc7bd; --v4-up: #34c77b; --v4-down: #ff5d5d; color: var(--v4-ink); }
  #view-v4.view > * + * { margin-top: 0; }
  .v4 { position: relative; margin: -16px -16px 0; padding: 12px 16px 24px; background: var(--v4-bg); overflow: hidden; min-height: 80vh; }
  .v4-glow { position: absolute; left: -20%; right: -20%; top: -60px; height: 560px; background-size: cover; background-position: center 30%;
    filter: blur(70px) saturate(1.5); opacity: .5; pointer-events: none; transform: translateZ(0); }
  .v4-glow::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to bottom, rgba(11,11,13,0) 0%, rgba(11,11,13,.35) 55%, var(--v4-bg) 100%); }
  .v4 > :not(.v4-glow) { position: relative; }
  .v4-search { position: relative; z-index: 3; }
  .v4-search input { width: 100%; height: 40px; border-radius: 20px; border: 1px solid var(--v4-line); background: rgba(22,22,24,.78);
    -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); color: var(--v4-ink); padding: 0 16px 0 38px; font-size: 15px; outline: none; }
  .v4-search input::placeholder { color: var(--v4-ink3); }
  .v4-search input:focus { border-color: rgba(111,199,189,.55); }
  .v4-search svg { position: absolute; left: 13px; top: 12px; width: 16px; height: 16px; stroke: var(--v4-ink3); fill: none; stroke-width: 2; }
  .v4-res { position: absolute; left: 0; right: 0; top: 46px; max-height: 62vh; overflow-y: auto; background: #18181b; border: 1px solid var(--v4-line);
    border-radius: 16px; box-shadow: 0 18px 40px rgba(0,0,0,.6); margin: 0; padding: 4px 0; list-style: none; }
  .v4-res li { display: flex; align-items: center; gap: 10px; padding: 7px 12px; cursor: pointer; }
  .v4-res li.on, .v4-res li:hover { background: rgba(255,255,255,.06); }
  .v4-res img, .v4-res .ph { width: 34px; height: 47px; border-radius: 4px; object-fit: cover; background: #222; flex: none; }
  .v4-res .t { min-width: 0; flex: 1; } .v4-res .t b { display: block; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .v4-res .t span { display: block; font-size: 12px; color: var(--v4-ink2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .v4-res .p { font-size: 13px; font-weight: 600; text-align: right; } .v4-res .p small { display: block; font-size: 10.5px; color: var(--v4-ink3); font-weight: 500; }
  .v4-res .none { color: var(--v4-ink3); cursor: default; font-size: 13px; }
  .v4-hero { display: flex; justify-content: center; align-items: flex-start; padding: 14px 0 18px; }
  .v4-hero img { width: min(64%, 300px); aspect-ratio: 5 / 7; object-fit: cover; border-radius: 14px; box-shadow: 0 20px 50px rgba(0,0,0,.55); background: #1c1c1f; }
  .v4-rb { position: absolute; top: 14px; width: 40px; height: 40px; border-radius: 50%; border: 1px solid rgba(255,255,255,.22);
    background: rgba(18,18,20,.55); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); display: grid; place-items: center; cursor: pointer; padding: 0; color: var(--v4-ink); }
  .v4-rb svg { width: 20px; height: 20px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .v4-rb.back { left: 0; } .v4-rb.more { right: 0; }
  .v4-menu { position: absolute; right: 0; top: 60px; z-index: 4; background: #1c1c1f; border: 1px solid var(--v4-line); border-radius: 14px; padding: 4px; min-width: 190px; box-shadow: 0 14px 30px rgba(0,0,0,.55); }
  .v4-menu a, .v4-menu button { display: block; width: 100%; text-align: left; padding: 10px 12px; border: 0; background: none; color: var(--v4-ink); font-size: 14px; text-decoration: none; border-radius: 10px; cursor: pointer; }
  .v4-menu a:hover, .v4-menu button:hover { background: rgba(255,255,255,.06); }
  .v4-panel { background: rgba(22,22,24,.92); border: 1px solid var(--v4-line); border-radius: 18px; padding: 16px; }
  .v4-info { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; }
  .v4-info h1 { font-size: 21px; line-height: 1.2; font-weight: 700; color: #fff; margin: 0 0 4px; grid-column: 1 / -1; }
  .v4-info .l { font-size: 14px; color: var(--v4-ink2); line-height: 1.5; min-width: 0; }
  .v4-info .l .set { color: var(--v4-teal); }
  .v4-info .r { text-align: right; align-self: end; }
  .v4-info .r small { display: block; font-size: 12px; color: var(--v4-ink2); }
  .v4-info .r .px { display: block; font-size: 24px; font-weight: 700; color: #fff; letter-spacing: -.01em; line-height: 1.2; }
  .v4-chg { font-size: 13px; font-weight: 600; white-space: nowrap; } .v4-chg.up { color: var(--v4-up); } .v4-chg.down { color: var(--v4-down); } .v4-chg.flat { color: var(--v4-ink3); }
  .v4-chg small { display: inline; color: var(--v4-ink3); font-weight: 500; font-size: 11px; }
  .v4-sold { grid-column: 1 / -1; margin-top: 12px; display: block; border-radius: 22px; padding: 1.5px; text-decoration: none;
    background: linear-gradient(90deg, #ff6b6b, #ffb86b, #f7e26b, #6bf0a0, #6bc7ff, #a98bff, #ff6bd5); }
  .v4-sold span { display: block; text-align: center; border-radius: 21px; background: #141416; color: var(--v4-ink); font-size: 14px; font-weight: 600; padding: 10px; }
  .v4-seg { display: flex; margin: 14px 0; background: #1c1c1f; border: 1px solid var(--v4-line); border-radius: 22px; padding: 3px; }
  .v4-seg button { flex: 1; border: 0; background: none; color: var(--v4-ink2); font-size: 13px; font-weight: 650; letter-spacing: .06em; padding: 9px 0; border-radius: 19px; cursor: pointer; }
  .v4-seg button.on { background: #3a3a3f; color: #fff; }
  .v4-chart { position: relative; touch-action: pan-y; }
  .v4-chart svg { display: block; width: 100%; overflow: visible; }
  .v4-chart .lbl { font-size: 11px; fill: var(--v4-ink2); font-weight: 600; }
  .v4-chart .ax { font-size: 11px; fill: var(--v4-ink3); }
  .v4-tip { position: absolute; top: 0; transform: translateX(-50%); background: #2a2a2e; color: #fff; font-size: 12px; font-weight: 600; padding: 4px 8px; border-radius: 8px; white-space: nowrap; pointer-events: none; }
  .v4-tip small { color: var(--v4-ink2); font-weight: 500; margin-left: 4px; }
  .v4-leg { display: inline-flex; align-items: center; gap: 7px; margin-top: 8px; font-size: 12.5px; color: var(--v4-ink); background: #1f1f22; border: 1px solid var(--v4-line); border-radius: 14px; padding: 4px 10px; }
  .v4-leg i { width: 14px; height: 2.5px; background: var(--v4-teal); border-radius: 2px; }
  .v4-leg em { font-style: normal; color: var(--v4-ink3); font-size: 13px; }
  .v4-ranges { display: flex; justify-content: space-between; margin-top: 14px; }
  .v4-ranges button { width: 46px; height: 46px; border-radius: 50%; border: 0; background: none; color: var(--v4-ink2); font-size: 13px; font-weight: 650; cursor: pointer; }
  .v4-ranges button.on { background: #fff; color: #111; }
  .v4-ranges button:disabled { opacity: .3; cursor: default; }
  .v4-asof { margin: 10px 0 0; font-size: 11.5px; color: var(--v4-ink3); }
  .v4-empty { padding: 30px 0; text-align: center; color: var(--v4-ink3); font-size: 13px; }
  .v4-h { font-size: 15px; font-weight: 700; margin: 0 0 10px; color: #fff; }
  .v4-tbl { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 0 -4px; padding: 0 4px 2px; }
  .v4-tbl::-webkit-scrollbar { display: none; }
  .v4-tbl button { flex: 1 0 64px; border: 1px solid var(--v4-line); background: #1c1c1f; border-radius: 12px; padding: 8px 4px; text-align: center; cursor: pointer; color: var(--v4-ink); }
  .v4-tbl button.on { background: rgba(111,199,189,.16); border-color: var(--v4-teal); }
  .v4-tbl button:disabled { opacity: .45; cursor: default; }
  .v4-tbl b { display: block; font-size: 15px; font-weight: 700; } .v4-tbl span { display: block; font-size: 13px; font-weight: 600; margin-top: 3px; white-space: nowrap; }
  .v4-tbl small { display: block; font-size: 10.5px; color: var(--v4-ink3); margin-top: 2px; white-space: nowrap; }
  .v4-gem { margin: 12px 0 0; font-size: 13.5px; color: var(--v4-ink); } .v4-gem b { color: var(--v4-teal); }
  .v4-bars { display: grid; grid-template-columns: 52px minmax(0, 1fr) 62px; gap: 7px 10px; align-items: center; font-size: 13px; }
  .v4-bars span { color: var(--v4-ink2); } .v4-bars em { font-style: normal; text-align: right; font-weight: 600; }
  .v4-bars i { display: block; height: 10px; border-radius: 5px; background: var(--v4-teal); min-width: 2px; }
  .v4-bars i.cgc { background: #8c8cf0; }
  .v4-sales { list-style: none; margin: 0; padding: 0; }
  .v4-sales li { display: flex; justify-content: space-between; gap: 10px; padding: 9px 0; border-top: 1px solid var(--v4-line); font-size: 13.5px; }
  .v4-sales li:first-child { border-top: 0; }
  .v4-sales a { color: var(--v4-ink2); text-decoration: none; } .v4-sales b { font-weight: 650; }
  .v4-note { color: var(--v4-ink3); font-size: 13px; margin: 0; }
  .v4 .v4-panel + .v4-panel { margin-top: 12px; }`;
  document.head.appendChild(st);
})();

const V4_GRADES = [["psa10", "10"], ["psa9", "9"], ["psa8", "8"], ["psa7", "7"], ["psa6", "6"], ["psa5", "5"]];
const V4_RANGES = [["1M", 1], ["3M", 3], ["6M", 6], ["12M", 12], ["MAX", 0]];
const v4 = { idx: null, byId: {}, card: null, det: null, mode: store.get("v4mode", "raw"), grade: "psa10", range: store.get("v4range", "MAX"),
             hist: [], q: "", sel: 0 };
const v4slug = (id) => id.toLowerCase().replace(/[^a-z0-9]+/g, "_");
const v4usd = (v) => v == null || isNaN(v) ? "—" : "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const v4short = (v) => v == null ? "—" : v >= 1000 ? "$" + Math.round(v).toLocaleString("en-US") : v4usd(v);
const v4day = (s) => new Date(s + "T12:00:00Z");
const v4mon = (d) => d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const v4ebay = (q, g) => "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(g === "raw" ? q + " -psa -cgc -bgs -sgc" : `${q} PSA ${g.slice(3)}`).replace(/%20/g, "+") + "&LH_Sold=1&LH_Complete=1&_sop=13";
const v4label = (g) => g === "raw" ? "Raw" : "PSA " + g.slice(3);

async function renderV4(arg) {
  const view = $("#view-v4"); if (!view) return;
  if (!v4.idx) view.innerHTML = `<div class="v4"><div class="v4-empty">Loading…</div></div>`;
  const d = v4.idx || await loadJson("v4.json");
  if (state.view !== "v4") return;
  if (!d || !d.cards) { view.innerHTML = `<div class="v4"><div class="v4-empty">Couldn't load v4.json</div></div>`; return; }
  if (!v4.idx) { v4.idx = d; d.cards.forEach((c) => v4.byId[c.id] = c); }
  const want = arg && v4.byId[arg] ? arg : v4.card && v4.byId[v4.card.id] ? v4.card.id : v4.byId[store.get("v4card", "")] ? store.get("v4card", "") : d.default;
  await v4open(v4.byId[want] ? want : d.cards[0].id, false);
}

async function v4open(id, push = true) {
  const c = v4.byId[id]; if (!c) return;
  if (push && v4.card && v4.card.id !== id) v4.hist.push(v4.card.id);
  v4.card = c; store.set("v4card", id);
  try { history.replaceState(null, "", "#v4=" + encodeURIComponent(id)); } catch {}
  const det = await loadJson("v4cards/" + v4slug(id) + ".json");
  if (state.view !== "v4" || v4.card !== c) return;
  v4.det = det || { grades: {}, pop: null, links: {} };
  const g = v4.det.grades || {};
  if (!g[v4.grade]) v4.grade = V4_GRADES.map(([k]) => k).find((k) => g[k]) || "psa10";
  if (v4.mode === "raw" && !g.raw && Object.keys(g).some((k) => k !== "raw")) v4.mode = "graded";
  v4paint();
  window.scrollTo(0, 0);
}

function v4cur() { return v4.mode === "raw" ? "raw" : v4.grade; }

function v4paint() {
  const c = v4.card, det = v4.det, gk = v4cur(), g = (det.grades || {})[gk], pr = c.printing || "";
  const label = v4.mode === "raw" ? (pr || "Raw") : `${v4label(gk)}`;
  let chg = `<span class="v4-chg flat">no 30-day change</span>`;
  if (g && g.chg != null) {
    const dir = g.chg > 0 ? "up" : g.chg < 0 ? "down" : "flat";
    chg = `<span class="v4-chg ${dir}">${g.chg > 0 ? "▲" : g.chg < 0 ? "▼" : ""} ${v4usd(Math.abs(g.chg))} (${Math.abs(g.chg_pct * 100).toFixed(2)}%) <small>30d</small></span>`;
  }
  const line3 = [c.rarity, c.number].filter(Boolean).map(esc).join(" • ");
  $("#view-v4").innerHTML = `<div class="v4">
    <div class="v4-glow" style="background-image:url('${esc(c.img)}')"></div>
    <div class="v4-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input id="v4-q" type="search" autocomplete="off" placeholder="Search ${v4.idx.cards.length} tracked cards" value="${esc(v4.q)}" aria-label="Search cards">
      <ul class="v4-res" id="v4-res" hidden></ul></div>
    <div class="v4-hero">
      <button class="v4-rb back" id="v4-back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      ${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.name)}" referrerpolicy="no-referrer">` : `<img alt="">`}
      <button class="v4-rb more" id="v4-more" aria-label="More"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/></svg></button>
      <div class="v4-menu" id="v4-menu" hidden>
        <a href="https://www.pricecharting.com/game/${esc(c.id)}" target="_blank" rel="noopener">PriceCharting page ›</a>
        ${det.links && det.links.tcg ? `<a href="${esc(det.links.tcg)}" target="_blank" rel="noopener">TCGplayer ›</a>` : ""}
        <a href="${esc(v4ebay(c.q, gk))}" target="_blank" rel="noopener">eBay sold · ${v4label(gk)} ›</a>
        <button id="v4-copy">Copy link to this card</button>
      </div>
    </div>
    <div class="v4-panel v4-info">
      <h1>${esc(c.name)}</h1>
      <div class="l">${esc(c.game)} • <span class="set">${esc(c.set)}</span><br>${line3 || "&nbsp;"}</div>
      <div class="r"><small>${esc(label)}</small><span class="px">${g ? v4usd(g.now) : "—"}</span>${g ? chg : `<span class="v4-chg flat">no sales cached</span>`}</div>
      <a class="v4-sold" href="${esc(v4ebay(c.q, gk))}" target="_blank" rel="noopener"><span>View Sold Listings</span></a>
    </div>
    <div class="v4-seg" id="v4-seg">${["raw", "graded", "pop"].map((m) => `<button data-m="${m}" class="${v4.mode === m ? "on" : ""}">${m.toUpperCase()}</button>`).join("")}</div>
    <div id="v4-main">${v4.mode === "pop" ? v4pop() : v4chartPanel()}</div>
  </div>`;
  v4wire();
  if (v4.mode !== "pop") v4draw();
}

function v4chartPanel() {
  const gk = v4cur(), g = (v4.det.grades || {})[gk];
  let out = "";
  if (v4.mode === "graded") {
    const pop = v4.det.pop || {}, psa = pop.psa;
    const popOf = (k) => psa ? psa[+k.slice(3) - 1] : k === "psa10" ? pop.psa10 : k === "psa9" ? pop.psa9 : null;
    out += `<div class="v4-panel"><h2 class="v4-h">PSA - ${esc(v4.card.printing || "Card")}</h2><div class="v4-tbl">${V4_GRADES.map(([k, l]) => {
      const x = (v4.det.grades || {})[k], p = popOf(k);
      return `<button data-g="${k}" class="${k === v4.grade ? "on" : ""}"${x ? "" : " disabled"}><b>${l}</b><span>${x ? v4short(x.now) : "—"}</span><small>${p != null ? "Pop " + p.toLocaleString() : "&nbsp;"}</small></button>`;
    }).join("")}</div>${pop.gem != null && pop.total ? `<p class="v4-gem">💎 Gem Rate: <b>(${(pop.gem * 100).toFixed(1)}%)</b> <span style="color:var(--v4-ink3)">of ${pop.total.toLocaleString()} PSA graded</span></p>` : ""}</div>`;
  }
  out += `<div class="v4-panel" style="margin-top:12px">`;
  if (!g || !g.v || !g.v.some((v) => v != null)) {
    out += `<div class="v4-empty">No ${v4label(gk)} sales cached for this card</div></div>`;
    return out;
  }
  out += `<div class="v4-chart" id="v4-chart"></div>
    <span class="v4-leg"><i></i>${esc(v4.card.printing || "")} ${v4label(gk)} <em>ⓧ</em></span>
    <div class="v4-ranges" id="v4-ranges">${V4_RANGES.map(([l]) => `<button data-r="${l}" class="${l === v4.range ? "on" : ""}">${l}</button>`).join("")}</div>
    <p class="v4-asof">Weekly median of real eBay sales · ${g.n} sales through ${v4day(g.last).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })} · price now = median of the last ${g.n_now} sales</p></div>`;
  if (g.recent && g.recent.length) out += `<div class="v4-panel"><h2 class="v4-h">Recent ${v4label(gk)} sales</h2><ul class="v4-sales">${g.recent.map(([d, p, it]) =>
    `<li>${it ? `<a href="https://www.ebay.com/itm/${esc(it)}" target="_blank" rel="noopener">${esc(d)} · listing ›</a>` : `<span style="color:var(--v4-ink2)">${esc(d)}</span>`}<b>${v4usd(p)}</b></li>`).join("")}</ul></div>`;
  return out;
}

function v4pop() {
  const pop = v4.det.pop;
  if (!pop || (!pop.psa && pop.psa10 == null && !pop.cgc)) return `<div class="v4-panel"><p class="v4-note">No pop data cached for this card.</p></div>`;
  const bars = (arr, cls) => { const mx = Math.max(...arr, 1);
    return `<div class="v4-bars">${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((gr) => { const n = arr[gr - 1];
      return `<span>${cls ? "CGC" : "PSA"} ${gr}</span><i class="${cls}" style="width:${(n / mx * 100).toFixed(1)}%"></i><em>${n.toLocaleString()}</em>`; }).join("")}</div>`; };
  let out = "";
  if (pop.psa) out += `<div class="v4-panel"><h2 class="v4-h">PSA population · ${pop.total.toLocaleString()} graded</h2>${bars(pop.psa, "")}
    ${pop.gem != null ? `<p class="v4-gem">💎 Gem Rate: <b>(${(pop.gem * 100).toFixed(1)}%)</b></p>` : ""}</div>`;
  else if (pop.psa10 != null) out += `<div class="v4-panel"><h2 class="v4-h">PSA population · ${pop.total.toLocaleString()} graded</h2>
    <div class="v4-bars">${[["PSA 10", pop.psa10], ["PSA 9", pop.psa9], ["Other", pop.total - pop.psa10 - pop.psa9]].map(([l, n]) =>
      `<span>${l}</span><i style="width:${(n / Math.max(pop.total, 1) * 100).toFixed(1)}%"></i><em>${n.toLocaleString()}</em>`).join("")}</div>
    ${pop.gem != null ? `<p class="v4-gem">💎 Gem Rate: <b>(${(pop.gem * 100).toFixed(1)}%)</b></p>` : ""}${pop.at ? `<p class="v4-asof">Census as of ${esc(pop.at)}</p>` : ""}</div>`;
  else out += `<div class="v4-panel"><p class="v4-note">No PSA pop data cached for this card.</p></div>`;
  if (pop.cgc) out += `<div class="v4-panel"><h2 class="v4-h">CGC population · ${pop.cgc.reduce((a, b) => a + b, 0).toLocaleString()} graded</h2>${bars(pop.cgc, "cgc")}</div>`;
  return out + `<p class="v4-asof" style="padding:0 4px">From the cached PriceCharting census (updated monthly by the graders).</p>`;
}

function v4points(g) {
  const t0 = v4day(g.w0).getTime(), wk = 7 * 864e5;
  const pts = g.v.map((v, i) => [t0 + i * wk, v]).filter((p) => p[1] != null);
  const r = V4_RANGES.find(([l]) => l === v4.range) || ["MAX", 0];
  if (!r[1] || !pts.length) return pts;
  const end = new Date(pts[pts.length - 1][0]); end.setUTCMonth(end.getUTCMonth() - r[1]);
  const cut = pts.filter((p) => p[0] >= end.getTime());
  return cut.length ? cut : pts.slice(-1);
}

function v4draw() {
  const el = $("#v4-chart"); if (!el) return;
  const g = v4.det.grades[v4cur()], pts = v4points(g);
  const W = Math.max(280, el.clientWidth || 340), H = 218, top = 24, bot = 36, pad = 6;
  const ys = pts.map((p) => p[1]), hi = Math.max(...ys), lo = Math.min(...ys), span = hi - lo || hi * 0.1 || 1;
  const x0 = pts[0][0], x1 = pts[pts.length - 1][0];
  const X = (t) => x1 === x0 ? W / 2 : pad + (t - x0) / (x1 - x0) * (W - 2 * pad);
  const Y = (v) => top + (hi - v) / span * (H - top - bot - 14) + 7;
  const line = pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
  const area = pts.length > 1 ? `${line}L${X(x1).toFixed(1)},${H - bot}L${X(x0).toFixed(1)},${H - bot}Z` : "";
  const ticks = x1 === x0 ? [x0] : [x0, x0 + (x1 - x0) / 2, x1];
  const fmtX = x1 - x0 < 100 * 864e5 ? (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : v4mon;
  const anchor = (i, n) => n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle";
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(v4label(v4cur()))} price chart">
    <defs><linearGradient id="v4f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fc7bd" stop-opacity=".38"/><stop offset="1" stop-color="#6fc7bd" stop-opacity="0"/></linearGradient></defs>
    <line x1="0" x2="${W}" y1="${Y(hi).toFixed(1)}" y2="${Y(hi).toFixed(1)}" stroke="rgba(255,255,255,.28)" stroke-dasharray="4 4"/>
    <line x1="0" x2="${W}" y1="${Y(lo).toFixed(1)}" y2="${Y(lo).toFixed(1)}" stroke="rgba(255,255,255,.28)" stroke-dasharray="4 4"/>
    <text class="lbl" x="${W - 2}" y="${(Y(hi) - 6).toFixed(1)}" text-anchor="end">${v4usd(hi)}</text>
    ${hi !== lo ? `<text class="lbl" x="${W - 2}" y="${(Y(lo) + 15).toFixed(1)}" text-anchor="end">${v4usd(lo)}</text>` : ""}
    ${area ? `<path d="${area}" fill="url(#v4f)"/>` : ""}
    <path d="${line}" fill="none" stroke="#6fc7bd" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.length === 1 ? `<circle cx="${X(x0)}" cy="${Y(pts[0][1])}" r="4" fill="#6fc7bd"/>` : ""}
    ${ticks.map((t, i) => `<text class="ax" x="${X(t).toFixed(1)}" y="${H - 6}" text-anchor="${anchor(i, ticks.length)}">${fmtX(new Date(t))}</text>`).join("")}
    <g id="v4-cur" visibility="hidden"><line y1="${top - 6}" y2="${H - bot}" stroke="rgba(255,255,255,.35)"/><circle r="4.5" fill="#6fc7bd" stroke="#0b0b0d" stroke-width="2"/></g>
  </svg><div class="v4-tip" id="v4-tip" hidden></div>`;
  // scrub: tap or drag to read a week's median
  const svg = el.querySelector("svg"), cur = el.querySelector("#v4-cur"), tip = el.querySelector("#v4-tip");
  const show = (e) => {
    const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * W;
    let best = pts[0]; for (const p of pts) if (Math.abs(X(p[0]) - mx) < Math.abs(X(best[0]) - mx)) best = p;
    const cx = X(best[0]), cy = Y(best[1]);
    cur.setAttribute("visibility", "visible"); cur.querySelector("line").setAttribute("x1", cx); cur.querySelector("line").setAttribute("x2", cx);
    cur.querySelector("circle").setAttribute("cx", cx); cur.querySelector("circle").setAttribute("cy", cy);
    tip.hidden = false; tip.style.left = Math.min(Math.max(cx / W * r.width, 60), r.width - 60) + "px"; tip.style.top = "-6px";
    tip.innerHTML = `${v4usd(best[1])}<small>wk of ${new Date(best[0] - 6 * 864e5).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</small>`;
  };
  const hide = () => { cur.setAttribute("visibility", "hidden"); tip.hidden = true; };
  svg.addEventListener("pointerdown", show); svg.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) show(e); });
  svg.addEventListener("pointerleave", hide); svg.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") setTimeout(hide, 1600); });
}

function v4results() {
  const ul = $("#v4-res"); if (!ul) return;
  const q = v4.q.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const c of v4.idx.cards) {
    const hay = (c.name + " " + c.set + " " + c.number + " " + c.id + " " + (c.rarity || "")).toLowerCase();
    if (words.every((w) => hay.includes(w))) { hits.push(c); if (hits.length >= 50) break; }
  }
  v4.hits = hits; v4.sel = Math.min(v4.sel, Math.max(hits.length - 1, 0));
  ul.innerHTML = hits.length ? hits.map((c, i) => { const p = c.p || {}, k = p.psa10 != null ? "psa10" : p.raw != null ? "raw" : Object.keys(p)[0];
    return `<li data-id="${esc(c.id)}" class="${i === v4.sel ? "on" : ""}">${c.img ? `<img loading="lazy" src="${esc(thumb(c.img))}" alt="">` : `<span class="ph"></span>`}
      <div class="t"><b>${esc(c.name)}</b><span>${esc(c.set)}${c.number ? " · " + esc(c.number) : ""}</span></div>
      <div class="p">${k ? v4short(p[k]) : "—"}<small>${k ? v4label(k) : "no sales"}</small></div></li>`; }).join("")
    : `<li class="none">No tracked card matches “${esc(v4.q)}”</li>`;
  ul.hidden = false;
}

function v4wire() {
  const q = $("#v4-q"), ul = $("#v4-res");
  q.addEventListener("focus", () => v4results());
  q.addEventListener("input", () => { v4.q = q.value; v4.sel = 0; v4results(); });
  q.addEventListener("keydown", (e) => {
    if (!v4.hits) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); v4.sel = Math.max(0, Math.min(v4.hits.length - 1, v4.sel + (e.key === "ArrowDown" ? 1 : -1))); v4results(); }
    if (e.key === "Enter" && v4.hits[v4.sel]) { e.preventDefault(); v4.q = ""; v4open(v4.hits[v4.sel].id); }
    if (e.key === "Escape") { ul.hidden = true; q.blur(); }
  });
  ul.addEventListener("click", (e) => { const li = e.target.closest("li[data-id]"); if (li) { v4.q = ""; v4open(li.dataset.id); } });
  $("#v4-back").addEventListener("click", () => { const prev = v4.hist.pop(); if (prev) v4open(prev, false); else { q.focus(); } });
  $("#v4-more").addEventListener("click", (e) => { e.stopPropagation(); $("#v4-menu").hidden = !$("#v4-menu").hidden; });
  $("#v4-copy").addEventListener("click", () => {
    const u = location.href.split("#")[0] + "#v4=" + encodeURIComponent(v4.card.id);
    try { navigator.clipboard.writeText(u); $("#v4-copy").textContent = "Link copied"; } catch { $("#v4-copy").textContent = u; }
  });
  $("#v4-seg").addEventListener("click", (e) => { const b = e.target.closest("button[data-m]"); if (!b) return; v4.mode = b.dataset.m; store.set("v4mode", v4.mode); v4paint(); });
  const main = $("#v4-main");
  main.addEventListener("click", (e) => {
    const r = e.target.closest("button[data-r]");
    if (r) { v4.range = r.dataset.r; store.set("v4range", v4.range); main.querySelectorAll("button[data-r]").forEach((b) => b.classList.toggle("on", b === r)); v4draw(); return; }
    const gb = e.target.closest("button[data-g]");
    if (gb && !gb.disabled) { v4.grade = gb.dataset.g; v4paint(); }
  });
}

document.addEventListener("click", (e) => {
  if (state.view !== "v4") return;
  if (!e.target.closest(".v4-search")) { const ul = $("#v4-res"); if (ul) ul.hidden = true; }
  if (!e.target.closest("#v4-menu") && !e.target.closest("#v4-more")) { const m = $("#v4-menu"); if (m) m.hidden = true; }
});
let v4rz;
window.addEventListener("resize", () => { clearTimeout(v4rz); v4rz = setTimeout(() => { if (state.view === "v4" && v4.mode !== "pop") v4draw(); }, 150); });
