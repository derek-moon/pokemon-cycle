"use strict";
// ---------- Umbreon tab: every Umbreon printing worth tracking, English and Japanese, ranked in the user's taste
// (umbreon.json, pmt.umbreon). Modeled on mimikyu.js. Uses app.js helpers: row, esc, usd, tag, btn, empty, skel, moreLi,
// loadJson, fmtDay, dts, $. ----------
(() => {
  const st = document.createElement("style");
  st.textContent = `
  #view-umbreon .sh { margin: 22px 0 8px; } #view-umbreon .sh:first-child { margin-top: 6px; }
  #view-umbreon .sh-blurb { color: var(--ink-2); font-size: 12.5px; margin: -4px 0 10px; }
  .ub .sum { grid-template-columns: 44px minmax(0, 1fr) auto 10px; align-items: start; }
  .ub .thumb { height: 61px; object-fit: cover; object-position: 50% 0; }
  .ub-rank { flex: none; font-size: 11px; font-weight: 700; color: var(--ink-3); }
  .ub-g { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 7px; }
  .ub-g > div { min-width: 0; background: var(--surface-2); border-radius: 8px; padding: 4px 6px; line-height: 1.25; }
  .ub-g small { display: block; font-size: 10px; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-3); font-weight: 600; }
  .ub-g b { display: block; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ub-g em { display: block; font-style: normal; font-size: 10.5px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ub-g .na b { color: var(--ink-3); font-weight: 500; }
  .ub-note { margin: 0; color: var(--ink-2); font-size: 13px; }
  .ub-why { font-size: 12px; color: var(--ink-3); margin: 0; }
  .ub .det-box .mini-sales li span { white-space: normal; }`;
  document.head.appendChild(st);
})();

const UB_GRADES = [["raw", "Raw"], ["psa9", "PSA 9"], ["psa10", "PSA 10"]];
const UB_PART = { art: "full art / alt art / secret", psa10: "PSA 10 sells", psa9: "PSA 9 sells", raw: "raw price", thin: "no sale medians" };
const ubState = { data: null };

// one grade cell: real-sale median with its count; thin = last sale only (dimmed); raw falls back to TCGplayer market
function ubCell(r, k, label) {
  const g = r.sales[k] || {};
  const flag = g.inverted ? "PSA 10 median under the PSA 9: thin or misfiled sales" : g.over9 ? "Raw sells at or above PSA 9: buy the slab, or check the listings" : "";
  if (g.median != null) return `<div${flag ? ` title="${flag}"` : ""}><small>${label}</small><b>${usd(g.median)}</b><em>${g.n} sold${flag ? " · check" : ""}</em></div>`;
  if (g.total) return `<div class="na" title="Under 3 sales: last sale only"><small>${label}</small><b>${usd(g.last_price)}</b><em>last ${new Date(dts(g.last)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} '${g.last.slice(2, 4)}</em></div>`;
  if (k === "raw" && r.tcg && r.tcg.market != null) return `<div><small>${label}</small><b>${usd(r.tcg.market)}</b><em>TCG market</em></div>`;
  return `<div class="na"><small>${label}</small><b>—</b><em>no sales</em></div>`;
}

function ubDetail(r) {
  const t = r.tcg || {};
  const why = Object.entries(r.score_parts || {}).map(([k, v]) => `${UB_PART[k] || k} ${v > 0 ? "+" : "−"}${Math.abs(v)}`).join(" · ");
  const recent = UB_GRADES.filter(([k]) => r.sales[k]?.recent?.length).map(([k, l]) => `<div><div class="caps">${l} · last sales</div><ul class="mini-sales">${r.sales[k].recent.slice(0, 3).map(([d, p, sid]) => {
    const u = sid.startsWith("ebay-") ? "https://www.ebay.com/itm/" + sid.slice(5) : "";
    return `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">` : ""}<span>${fmtDay(d)}, ${d.slice(0, 4)}${u ? " · listing ›" : ""}</span><b>${usd(p)}</b>${u ? "</a>" : ""}</li>`; }).join("")}</ul></div>`).join("");
  return `<p class="ub-note">${esc(r.note)}</p>
    <div class="kv">${t.market != null ? `<div><small>TCGplayer</small><b>${usd(t.market)}</b><em>market · low ${usd(t.low)}</em></div>` : ""}
      ${r.pop ? `<div><small>PSA pop</small><b>${r.pop.psa10.toLocaleString()} tens</b><em>${r.pop.psa9.toLocaleString()} nines · ${r.pop.total.toLocaleString()} graded</em></div>` : ""}</div>
    ${recent}
    <p class="ub-why">Rank #${r.rank} · score ${r.score}${why ? ": " + why : ""}</p>
    <div class="btns">${t.url ? btn(t.url, "TCGplayer", true) : ""}${btn(r.ebay.raw, "eBay sold raw")}${btn(r.ebay.psa9, "Sold PSA 9")}${btn(r.ebay.psa10, "Sold PSA 10")}${r.pc_url ? btn(r.pc_url, "PriceCharting") : ""}</div>`;
}

function ubRow(r, hide) {
  const badges = r.badges.filter((b) => b !== "Japanese").map(tag).join("");
  const showPrinting = !(r.badges.some((b) => b.toLowerCase() === r.printing.toLowerCase()) || r.printing === "Japanese");
  return row({ key: "ub-" + r.key, img: r.img, rc: "ub", hide,
    title: `${esc(r.name)} <span style="color:var(--ink-3);font-weight:500">${esc(r.number)}</span>`,
    tags: `<span class="ub-rank">#${r.rank}</span>${badges}<span class="m">${esc(r.set)}${showPrinting ? " · " + esc(r.printing) : ""}</span>`,
    meta: `<div class="ub-g">${UB_GRADES.map(([k, l]) => ubCell(r, k, l)).join("")}</div>`,
    det: ubDetail(r) }).replace('<div class="m"><div class="ub-g">', '<div class="ub-meta"><div class="ub-g">');
}

const UB_SHOW = { chase: 99, fullart: 99, vintage: 10, cheap: 99, other: 8, japanese: 12 };
async function renderUmbreon() {
  const body = $("#ub-body"); if (!body) return;
  if (!ubState.data) body.innerHTML = `<ul class="list">${skel(6)}</ul>`;
  const d = await loadJson("umbreon.json");
  if (state.view !== "umbreon") return;
  if (!d) { body.innerHTML = `<ul class="list">${empty("Couldn't load the Umbreon list", "", "err")}</ul>`; return; }
  ubState.data = d;
  const all = Object.values(d.cards).flat();
  const priced = all.filter((r) => UB_GRADES.some(([k]) => r.sales[k]?.median != null)).length;
  $("#ub-count").textContent = `${all.length} cards · ${priced} with sale medians · ${fmtDay(d.today)}`;
  $("#ub-about").innerHTML = `Every Umbreon printing worth tracking, English and Japanese, one row per printing. Prices are medians of real eBay sales from PriceCharting (last 90 days, or 365 when there are under 5), outliers dropped; under 3 sales shows the last sale, dimmed, with no median. "check" marks a PSA 10 median under the PSA 9, or raw selling at or above PSA 9. Raw falls back to the TCGplayer market price; rows with "no sales" have no PriceCharting page cached yet. Rank score: <b>+30</b> alt art / SIR / gold star / e-Card crystal holo (<b>+20</b> full art, secret, gallery, shiny, HR, SAR, CSR), <b>+10</b> a modern (2017+) PSA 10 sale median (+3 older), <b>+3</b> PSA 9 sale median, <b>+15</b> raw under $50 (+5 under $150), <b>−5</b> no sale medians. Tap a card for the note, recent sales and eBay sold searches.`;
  body.innerHTML = d.sections.map((s) => {
    const rows = d.cards[s.id] || [], lim = UB_SHOW[s.id] || 99;
    return `<div class="sh"><h2>${esc(s.title)}</h2><span class="meta">${rows.length}</span></div><p class="sh-blurb">${esc(s.blurb)}</p>
      <ul class="list">${rows.map((r, i) => ubRow(r, i >= lim)).join("")}${rows.length > lim ? moreLi(rows.length) : ""}</ul>`;
  }).join("");
}
