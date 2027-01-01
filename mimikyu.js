"use strict";
// ---------- Mimikyu tab: every Mimikyu card ranked in the user's taste (mimikyu.json, pmt.mimikyu) plus the hunter's best
// live copies (mimikyu_finds.json, keyed by the same card key). Uses app.js helpers: row, esc, usd, pct, cls, tag, btn,
// empty, skel, moreLi, loadJson, fmtDay. ----------
(() => {
  const st = document.createElement("style");
  st.textContent = `
  #view-mimikyu .sh { margin: 22px 0 8px; } #view-mimikyu .sh:first-child { margin-top: 6px; }
  #view-mimikyu .sh-blurb { color: var(--ink-2); font-size: 12.5px; margin: -4px 0 10px; }
  .mk .sum { grid-template-columns: 44px minmax(0, 1fr) auto 10px; align-items: start; }
  .mk .thumb { height: 61px; object-fit: cover; object-position: 50% 0; }
  .mk-rank { flex: none; font-size: 11px; font-weight: 700; color: var(--ink-3); }
  .mk-g { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 7px; }
  .mk-g > div { min-width: 0; background: var(--surface-2); border-radius: 8px; padding: 4px 6px; line-height: 1.25; }
  .mk-g small { display: block; font-size: 10px; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-3); font-weight: 600; }
  .mk-g b { display: block; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mk-g em { display: block; font-style: normal; font-size: 10.5px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mk-g .na b { color: var(--ink-3); font-weight: 500; }
  .mk-finds { display: flex; flex-direction: column; gap: 4px; margin-top: 7px; min-width: 0; }
  .mk-find { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 12.5px; color: var(--ink); text-decoration: none; min-width: 0;
    border: 1px solid color-mix(in srgb, var(--pos) 45%, transparent); border-radius: 8px; padding: 4px 7px; }
  .mk-find b { font-weight: 700; }
  .mk-find .src { color: var(--ink-3); font-size: 11.5px; }
  .tag.ok { color: var(--pos); border-color: color-mix(in srgb, var(--pos) 50%, transparent); }
  .mk-note { margin: 0; color: var(--ink-2); font-size: 13px; }
  .mk-why { font-size: 12px; color: var(--ink-3); margin: 0; }
  .mk .det-box .mini-sales li span { white-space: normal; }`;
  document.head.appendChild(st);
})();

const MK_GRADES = [["raw", "Raw"], ["psa9", "PSA 9"], ["psa10", "PSA 10"]];
const MK_PART = { fav: "you named it", price: "raw price", era: "SM / SWSH era", reverse: "reverse holo", promo: "promo", psa9: "PSA 9 sells", psa10: "PSA 10 sells" };
const mkState = { data: null, finds: null };

// one grade cell: real-sale median with its count; thin = last sale only; the raw cell falls back to TCGplayer market
function mkCell(r, k, label) {
  const g = r.sales[k] || {};
  if (g.median != null) return `<div${g.inverted ? ` title="PSA 10 median under the PSA 9: thin or misfiled sales"` : ""}><small>${label}</small><b>${usd(g.median)}</b><em>${g.n} sold${g.inverted ? " · check" : ""}</em></div>`;
  if (g.total) return `<div class="na" title="Under 3 sales: last sale only"><small>${label}</small><b>${usd(g.last_price)}</b><em>last ${new Date(dts(g.last)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} '${g.last.slice(2, 4)}</em></div>`;
  if (k === "raw" && r.tcg && r.tcg.market != null) return `<div><small>${label}</small><b>${usd(r.tcg.market)}</b><em>TCG market</em></div>`;
  return `<div class="na"><small>${label}</small><b>—</b><em>no sales</em></div>`;
}

// the hunter's listings for one card, flattened: [{grade, url, price, market, src, title, tags}], cheapest vs market first.
// Accepts {key: {raw: [...], psa9: [...], psa10: [...]}} or {key: [{grade, ...}]}, optionally under a top-level "cards".
function mkFinds(r) {
  const F = mkState.finds; if (!F) return [];
  const all = (F.cards || F.finds || F)[r.key]; if (!all) return [];
  const flat = Array.isArray(all) ? all.map((l) => [l.grade || "", l]) : Object.entries(all).flatMap(([g, ls]) => Array.isArray(ls) ? ls.map((l) => [g, l]) : ls && typeof ls === "object" && (ls.url || ls.link) ? [[g, ls]] : []);
  return flat.map(([g, l]) => {
    const grade = String(l.grade || g).toLowerCase().replace(/\s+/g, "").replace(/^(9|10)$/, "psa$1").replace(/^ungraded$/, "raw");
    const price = l.total ?? l.price ?? l.ask;
    const market = l.market ?? l.median ?? r.sales[grade]?.median ?? (grade === "raw" ? r.raw_ref : null);
    const tags = [...(l.tags || [])];
    if (l.ai_clean || l.ai_photos_clean) tags.push("AI photos clean");
    if (l.corners_clean || l.zoomed_corners_clean) tags.push("zoomed corners clean");
    const src = l.source || l.src || (/tcgplayer/i.test(l.url || l.link || "") ? "TCGplayer" : "eBay");
    return { grade, url: l.url || l.link, price, market, vs: l.vs_market ?? (price && market ? price / market - 1 : null), src, title: l.title || "", tags, why: l.why || l.note || "" };
  }).filter((x) => x.url && x.price != null)
    .sort((a, b) => (a.vs ?? 9) - (b.vs ?? 9));
}
const mkGradeName = (g) => ({ raw: "Raw", psa9: "PSA 9", psa10: "PSA 10" })[g] || g.toUpperCase();
const mkTag = (t) => /clean/i.test(t) ? `<span class="tag ok">${esc(t)}</span>` : tag(t);
const mkFindLine = (f) => `<a class="mk-find" href="${esc(f.url)}" target="_blank" rel="noopener"><span class="src">${esc(f.src)} ${mkGradeName(f.grade)}</span><b>${usd(f.price)}</b>${f.vs != null ? `<span class="${f.vs < -0.005 ? "up" : f.vs > 0.005 ? "down" : "zero"}">${pct(f.vs)} vs ${usd(f.market)}</span>` : ""}${f.tags.map(mkTag).join("")}</a>`;

function mkDetail(r, finds) {
  const t = r.tcg || {};
  const why = Object.entries(r.score_parts || {}).map(([k, v]) => `${MK_PART[k] || k} ${v > 0 ? "+" : "−"}${Math.abs(v)}`).join(" · ");
  const recent = MK_GRADES.filter(([k]) => r.sales[k]?.recent?.length).map(([k, l]) => `<div><div class="caps">${l} · last sales</div><ul class="mini-sales">${r.sales[k].recent.slice(0, 3).map(([d, p, sid]) => {
    const u = sid.startsWith("ebay-") ? "https://www.ebay.com/itm/" + sid.slice(5) : "";
    return `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">` : ""}<span>${fmtDay(d)}, ${d.slice(0, 4)}${u ? " · listing ›" : ""}</span><b>${usd(p)}</b>${u ? "</a>" : ""}</li>`; }).join("")}</ul></div>`).join("");
  return `<p class="mk-note">${esc(r.note)}</p>
    ${finds.length ? `<div><div class="caps">Best live copies</div><div class="mk-finds">${finds.map((f) => mkFindLine(f) + (f.why ? `<div class="mk-why">${esc(f.why)}</div>` : "")).join("")}</div></div>` : ""}
    <div class="kv">${t.market != null ? `<div><small>TCGplayer</small><b>${usd(t.market)}</b><em>market · low ${usd(t.low)}</em></div>` : ""}
      ${r.pop ? `<div><small>PSA pop</small><b>${r.pop.psa10.toLocaleString()} tens</b><em>${r.pop.psa9.toLocaleString()} nines · ${r.pop.total.toLocaleString()} graded</em></div>` : ""}</div>
    ${recent}
    <p class="mk-why">Rank #${r.rank} · score ${r.score}${why ? ": " + why : ""}</p>
    <div class="btns">${t.url ? btn(t.url, "TCGplayer", true) : ""}${btn(r.ebay.raw, "eBay sold raw")}${btn(r.ebay.psa9, "Sold PSA 9")}${btn(r.ebay.psa10, "Sold PSA 10")}${r.pc_url ? btn(r.pc_url, "PriceCharting") : ""}</div>`;
}

function mkRow(r, hide) {
  const finds = mkFinds(r);
  const badges = r.badges.filter((b) => b !== "Japanese").map(tag).join("");
  const top = finds[0];
  return row({ key: r.key, img: r.img, rc: "mk", hide,
    title: `${esc(r.name)} <span style="color:var(--ink-3);font-weight:500">${esc(r.number)}</span>`,
    tags: `<span class="mk-rank">#${r.rank}</span>${badges}<span class="m">${esc(r.set)}${r.badges.some((b) => b.toLowerCase() === r.printing.toLowerCase()) || r.printing === "Japanese" ? "" : " · " + esc(r.printing)}</span>`,
    meta: `<div class="mk-g">${MK_GRADES.map(([k, l]) => mkCell(r, k, l)).join("")}</div>${top ? `<div class="mk-finds">${mkFindLine(top)}${finds.length > 1 ? `<span class="mk-why">+${finds.length - 1} more found</span>` : ""}</div>` : ""}`,
    det: mkDetail(r, finds) }).replace('<div class="m"><div class="mk-g">', '<div class="mk-meta"><div class="mk-g">');
}

const MK_SHOW = { mid: 99, fullart: 99, completist: 4, japanese: 8 };
async function renderMimikyu() {
  const body = $("#mk-body"); if (!body) return;
  if (!mkState.data) body.innerHTML = `<ul class="list">${skel(6)}</ul>`;
  const [d, f, rv] = await Promise.all([loadJson("mimikyu.json"), loadJson("mimikyu_finds.json"), loadJson("mimikyu_review.json")]);
  if (state.view !== "mimikyu") return;
  if (!d) { body.innerHTML = `<ul class="list">${empty("Couldn't load the Mimikyu list", "", "err")}</ul>`; return; }
  mkState.data = d; mkState.finds = f;
  const n = Object.values(d.cards).reduce((a, v) => a + v.length, 0);
  const nf = Object.values(d.cards).flat().filter((r) => mkFinds(r).length).length;
  $("#mk-count").textContent = `${n} cards${nf ? ` · ${nf} with live finds` : ""} · ${fmtDay(d.today)}`;
  $("#mk-about").innerHTML = `Every English Mimikyu, one row per printing, plus the Japanese ones we have sales for. Prices are medians of real eBay sales from PriceCharting (last 90 days, or 365 when there are under 5), outliers dropped; under 3 sales shows the last sale, dimmed ("last Mar '26"), with no median. Raw falls back to the TCGplayer market price. Rank score: <b>+30–42</b> the cards you named, <b>+20</b> raw under $20 (+8 under $50, −10 over $100), <b>+10</b> Sun &amp; Moon / Sword &amp; Shield era, <b>+4</b> reverse holo, <b>+3</b> promo, <b>+3</b> each when PSA 9 / PSA 10 have a sale median. Tap a card for the note, recent sales and eBay sold searches.${f ? "" : " Live finds appear once the hunt has run."}`;
  body.innerHTML = mkReview(rv, d) + d.sections.map((s) => {
    const rows = d.cards[s.id] || [], lim = MK_SHOW[s.id] || 99;
    return `<div class="sh"><h2>${esc(s.title)}</h2><span class="meta">${rows.length}</span></div><p class="sh-blurb">${esc(s.blurb)}</p>
      <ul class="list">${rows.map((r, i) => mkRow(r, i >= lim)).join("")}${rows.length > lim ? moreLi(rows.length) : ""}</ul>`;
  }).join("");
}

// the analyst's write-up (mimikyu_review.json, docs/research/mimikyu_review_<date>.md): top buys, a grail, avoid, missing cards
function mkReview(rv, d) {
  if (!rv) return "";
  const byKey = Object.fromEntries(Object.values(d.cards).flat().map((r) => [r.key, r]));
  const img = (k) => byKey[k]?.img ? thumb(byKey[k].img) : "";
  const buy = (b, i) => row({ key: "rv-" + b.key, img: img(b.key), title: `${i + 1}. ${esc(b.title)}`, tags: tag(b.grade), meta: esc(b.why),
    val: esc(b.target), sub: "target", det: `<p class="why">${esc(b.why)}</p><p><b>Risk:</b> ${esc(b.risk || b.note || "")}</p>` });
  const av = (a) => row({ key: "rv-x-" + a.key, img: img(a.key), title: esc(a.title), tags: `<span class="tag">Avoid</span>`, meta: esc(a.why), det: `<p>${esc(a.why)}</p>` });
  const g = rv.grail;
  return `<div class="sh"><h2>Analyst's top buys</h2><span class="meta">${fmtDay(rv.date)}</span></div><p class="sh-blurb">${esc(rv.summary)} ${esc(rv.by)}.</p>
    <ul class="list">${rv.buys.map(buy).join("")}${g ? row({ key: "rv-g", img: img(g.key), title: `Grail: ${esc(g.title)}`, tags: tag(g.grade), meta: esc(g.note), val: esc(g.target), sub: "target", det: `<p>${esc(g.note)}</p>` }) : ""}</ul>
    <div class="sh"><h2>Avoid</h2><span class="meta">${rv.avoid.length}</span></div><ul class="list">${rv.avoid.map(av).join("")}</ul>
    <details class="fold sub"><summary><span style="flex:1">Missing from the list (${rv.missing.length}) and data caveats</span>${CHEV}</summary><div class="fold-in">
      <p>${esc(rv.missing_note)}</p><ul>${rv.missing.map(([n, id]) => `<li><a href="https://www.tcgplayer.com/product/${id}" target="_blank" rel="noopener">${esc(n)}</a></li>`).join("")}</ul>
      <p><b>Where the data is thin:</b></p><ul>${rv.thin.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></details>`;
}
