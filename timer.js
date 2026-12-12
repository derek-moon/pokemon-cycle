// 30-day no-buy countdown shown at the top of the sealed views (V1 Sealed tab, Sealed Lab).
(() => {
  const START = new Date("2026-12-11T00:00:00-06:00"), END = new Date("2027-01-10T00:00:00-06:00");
  const draw = () => {
    const now = new Date(), left = END - now, total = END - START;
    const d = Math.floor(left / 864e5), h = Math.floor(left % 864e5 / 36e5), m = Math.floor(left % 36e5 / 6e4);
    const done = left <= 0, frac = Math.min(1, Math.max(0, 1 - left / total));
    document.querySelectorAll(".buy-timer").forEach((el) => {
      el.innerHTML = done
        ? `<small>Sealed buying pause</small><div class="bt-big">Done: buy window open</div><div class="bt-sub">Paused Dec 11 → Jan 10. Check the signals before buying.</div>`
        : `<small>Sealed buying pause: hold off</small><div class="bt-big">${d}<span>d</span> ${h}<span>h</span> ${m}<span>m</span></div>
           <div class="bt-bar"><i style="width:${(frac * 100).toFixed(1)}%"></i></div><div class="bt-sub">Until Jan 10 · started Dec 11 · day ${Math.min(30, Math.floor((now - START) / 864e5) + 1)} of 30</div>`;
    });
  };
  draw(); setInterval(draw, 30000);
})();
