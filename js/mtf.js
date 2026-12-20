/* =====================================================================
 * ĐA KHUNG THỜI GIAN (tuần · ngày · 60 phút) + TIN TỨC & SỰ KIỆN THEO MÃ
 *   Khung lớn xác nhận xu hướng cho khung nhỏ: chỉ nên mua khi tuần và ngày cùng tăng,
 *   60 phút dùng để chọn điểm vào.
 * ===================================================================== */
(function () {
  const M = { cache: {} };
  const at = (a) => a[a.length - 1];
  // xu hướng 1 khung: giá so với EMA20 và SMA50, MACD histogram, RSI14
  M.trend = (bars) => {
    if (!bars || bars.length < 35) return null;
    const c = bars.map((b) => b.close); const L = at(c);
    const e20 = at(TA.ema(c, 20)), s50 = bars.length >= 50 ? at(TA.sma(c, 50)) : null;
    const m = TA.macd ? TA.macd(c, 12, 26, 9) : null; const hist = m && m.hist ? at(m.hist) : null;
    const rsi = TA.rsi ? at(TA.rsi(c, 14)) : null;
    let s = 0; const why = [];
    if (e20 != null) { s += L > e20 ? 1 : -1; why.push(L > e20 ? 'trên EMA20' : 'dưới EMA20'); }
    if (s50 != null) { s += L > s50 ? 1 : -1; why.push(L > s50 ? 'trên MA50' : 'dưới MA50'); if (e20 != null) s += e20 > s50 ? 1 : -1; }
    if (hist != null) { s += hist > 0 ? 1 : -1; why.push(hist > 0 ? 'MACD dương' : 'MACD âm'); }
    if (rsi != null) why.push('RSI ' + U.num(rsi, 0));
    const k = s >= 2 ? 'up' : s <= -2 ? 'down' : 'ref';
    return { k, label: k === 'up' ? 'Tăng' : k === 'down' ? 'Giảm' : 'Đi ngang', why: why.join(', '), s };
  };
  M.compute = (daily, h60) => {
    const w = daily && daily.length > 60 ? DataAPI.aggregate(daily, 'W') : null;
    const T = { W: M.trend(w), D: M.trend(daily), H: M.trend(h60) };
    let verdict;
    if (T.W && T.D) {
      if (T.W.k === 'up' && T.D.k === 'up') verdict = ['up', T.H && T.H.k === 'down' ? 'Tuần và ngày cùng tăng; 60 phút đang chỉnh — chờ 60 phút quay lên để vào.' : 'Tuần và ngày cùng tăng: khung lớn ủng hộ lệnh mua.'];
      else if (T.W.k === 'down' && T.D.k === 'down') verdict = ['down', 'Tuần và ngày cùng giảm: không bắt đáy, nhịp hồi 60 phút chỉ là hồi kỹ thuật.'];
      else if (T.W.k === 'down') verdict = ['ref', 'Khung tuần còn giảm: tín hiệu mua khung ngày dễ thất bại, giảm tỷ trọng.'];
      else verdict = ['ref', 'Hai khung lệch nhau: chờ khung ngày xác nhận lại xu hướng tuần.'];
    }
    return { T, verdict };
  };
  M.load = async (sym, daily) => {
    const c = M.cache[sym];
    if (c && Date.now() - c.at < 5 * 60e3) return c.r;
    let h60 = []; try { h60 = await DataAPI.candles(sym, '60', { ttl: 300 }); } catch (e) { /* bỏ qua */ }
    const r = M.compute(daily, h60); M.cache[sym] = { at: Date.now(), r }; return r;
  };
  M.html = (r) => {
    if (!r) return '<div class="muted small">Đang tính đa khung thời gian…</div>';
    const cell = (lbl, t) => `<div class="mtf-c ${t ? t.k : ''}"><span>${lbl}</span><b>${t ? t.label : '—'}</b><small>${t ? U.esc(t.why) : 'chưa đủ dữ liệu'}</small></div>`;
    return `<div class="mtf">${cell('Tuần', r.T.W)}${cell('Ngày', r.T.D)}${cell('60 phút', r.T.H)}</div>${r.verdict ? `<div class="small ${r.verdict[0]}">${U.esc(r.verdict[1])}</div>` : ''}`;
  };

  /* ---------- Tin tức & sự kiện ---------- */
  M.news = {};
  M.loadNews = async (sym) => {
    const c = M.news[sym]; if (c && Date.now() - c.at < 15 * 60e3) return c;
    const [news, ev] = await Promise.all([DataAPI.news(sym).catch(() => []), DataAPI.events(sym).catch(() => [])]);
    return (M.news[sym] = { at: Date.now(), news, ev });
  };
  M.newsHtml = (x) => {
    if (!x) return '<div class="muted small">Đang tải tin…</div>';
    const today = U.todayISO(); const dd = (d) => U.esc(String(d || '').split('-').reverse().join('/'));
    const ev = (x.ev || []).filter((e) => (e.effectiveDate || e.disclosureDate || '') >= new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10)).slice(0, 4);
    const nw = (x.news || []).slice(0, 5);
    if (!ev.length && !nw.length) return '<div class="muted small">Chưa có tin hay sự kiện quyền mới cho mã này.</div>';
    return `${ev.map((e) => { const d = e.effectiveDate || e.disclosureDate || ''; return `<div class="nw ${d >= today ? 'future' : ''}"><span>${dd(d)}</span><b>${U.esc(e.typeDesc || e.type || 'Sự kiện')}</b>${e.note ? `<small class="muted">${U.esc(e.note).slice(0, 140)}</small>` : ''}</div>`; }).join('')}
      ${nw.map((n) => `<div class="nw"><span>${dd(n.date)}</span>${n.url ? `<a href="${U.esc(n.url)}" target="_blank" rel="noopener noreferrer">${U.esc(n.title)}</a>` : `<b>${U.esc(n.title)}</b>`}${n.src ? `<small class="muted">${U.esc(n.src)}</small>` : ''}</div>`).join('')}`;
  };
  window.MTF = M;
})();
