/* =====================================================================
 * CẢNH BÁO THỜI GIAN THỰC & THÔNG BÁO NHẮC
 * ---------------------------------------------------------------------
 * Theo dõi:
 *  • Danh mục ĐANG ĐẦU TƯ (vị thế trong tài khoản tự giao dịch): chạm/sắp chạm cắt lỗ, đạt MT1/MT2,
 *    Hội đồng hạ khuyến nghị (bán/giảm), tín hiệu bán T+, hàng T+2 đã về; lệnh ảo khớp.
 *  • Danh mục THEO DÕI: khuyến nghị mua/bán đổi trạng thái (decision.js → Notify.send).
 *  • Robot: lệnh đặt, khớp, cắt lỗ.
 *  • Nhắc theo giờ phiên: 8:45 (trước ATO) và 14:20 (trước ATC) tóm tắt việc cần làm.
 * Kênh: trong ứng dụng (danh sách cảnh báo, âm thanh, rung), thông báo hệ thống của trình duyệt,
 * và ĐẨY VỀ ĐIỆN THOẠI qua Telegram hoặc ntfy (server.py gửi đi — vẫn nhận khi đã tắt ứng dụng
 * trên điện thoại, miễn là máy tính đang mở Stock Lab và chạy server.py).
 * ===================================================================== */
(function () {
  const N = { dec: {}, decAt: 0, cfg: null };
  const day = () => U.todayISO();
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const KINDS = { hold: 'Đang đầu tư', signal: 'Theo dõi', picks: 'Đề xuất', robot: 'Robot', fill: 'Lệnh', remind: 'Nhắc', system: 'Hệ thống' };

  const when = (t) => { const d = new Date(t + 7 * 3600e3); const p = (x) => String(x).padStart(2, '0'); return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
  N.log = () => U.store.get('alertLog', []);
  N.unread = () => N.log().filter((x) => !x.read).length;
  N.device = () => ({ push: !document.body.classList.contains('m'), ...U.store.get('notifyDevice', {}) });
  N.setDevice = (v) => U.store.set('notifyDevice', { ...N.device(), ...v });
  N.badge = () => { const n = N.unread(); U.$$('[data-alert-badge]').forEach((b) => { b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', !n); }); };
  N.markRead = () => { U.store.set('alertLog', N.log().map((x) => ({ ...x, read: true }))); N.badge(); };

  // Gửi 1 cảnh báo. key: khoá chống lặp trong ngày (mặc định = nội dung)
  N.send = (app, { title = '', msg, type = 'info', kind = 'signal', sym = '', key = '', push = true } = {}) => {
    if (!msg) return false;
    const k = key || msg; const sent = U.store.get('notifySent', { day: '', keys: [] });
    if (sent.day !== day()) { sent.day = day(); sent.keys = []; }
    if (sent.keys.includes(k)) return false;
    sent.keys.push(k); sent.keys = sent.keys.slice(-800); U.store.set('notifySent', sent);
    const e = { id: day() + '-' + hash(k), t: Date.now(), title, msg, type, kind, sym, read: false };
    const log = [e, ...N.log().filter((x) => x.id !== e.id)].slice(0, 300); U.store.set('alertLog', log);
    const al = (app && app.state && app.state.alerts) || {};
    const short = `${title ? title + ': ' : ''}${msg}`; U.toast('🔔 ' + (short.length > 150 ? short.slice(0, 147) + '…' : short), type, 9000);
    if (al.sound !== false && window.DecisionUI) DecisionUI.Alerts.beep(type);
    try { if (navigator.vibrate) navigator.vibrate(type === 'err' ? [200, 90, 200, 90, 200] : 140); } catch (er) { /* */ }
    if (al.notify && 'Notification' in window && Notification.permission === 'granted') {
      const opt = { body: msg, tag: e.id, renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
      const plain = () => { try { new Notification(title || window.APP_CONFIG.appName, opt); } catch (er) { /* */ } };
      // iPhone (app đã thêm vào màn hình chính) chỉ hiện thông báo qua service worker
      if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then((r) => r.showNotification(title || window.APP_CONFIG.appName, opt)).catch(plain);
      else plain();
    }
    if (push && N.device().push && window.Sync && Sync.on && (!al.pushKinds || al.pushKinds.includes(kind))) {
      Sync.api('api/notify', { method: 'POST', body: JSON.stringify({ title: title || window.APP_CONFIG.appName, message: msg, priority: type === 'err' ? 'high' : 'default' }) }).catch(() => {});
    }
    N.badge();
    if (app && app.onAlert) app.onAlert(msg, type);
    return true;
  };

  /* ------------- theo dõi danh mục đang đầu tư ------------- */
  N.heldSymbols = () => [...new Set(Paper.accounts().filter((a) => a.type === 'manual').flatMap((a) => a.lots.map((l) => l.sym).concat(a.orders.filter((o) => o.status === 'pending').map((o) => o.sym))))];

  // Làm mới giá các mã đang nắm giữ (gọi mỗi chu kỳ làm mới giá)
  N.refreshHeld = async () => {
    const syms = N.heldSymbols(); if (!syms.length) return;
    await MD.many(syms, (s) => MD.daily(s, { minFresh: 4 }), null, 4);
  };

  // Hội đồng Agent (chế độ nhanh) cho các mã đang nắm giữ — tối đa 1 lần/phút
  N.refreshDecisions = async (app, force) => {
    if (!force && Date.now() - N.decAt < 60e3) return; N.decAt = Date.now();
    if (DataAPI.demo) return;
    const syms = N.heldSymbols(); const idx = MD.peek('VNINDEX') || await MD.daily('VNINDEX');
    for (const s of syms) {
      try {
        const bars = await MD.daily(s); const r = await MD.ratios(s);
        const d = Agents.decide(bars, { index: idx, pe: r.pe, pb: r.pb, light: true, tuned: Optimizer.get(), symbol: s, risk: app.state.risk });
        if (d) try { d.gate = Setups.gate(d, Setups.scan(bars, idx), idx, app, s); } catch (e) { /* */ }
        N.dec[s] = { d, bars };
      } catch (e) { /* bỏ qua */ }
    }
  };

  N.checkHoldings = (app) => {
    const al = app.state.alerts || {}; if (al.on === false || al.hold === false || DataAPI.demo) return;
    for (const acc of Paper.accounts().filter((a) => a.type === 'manual')) {
      for (const p of Paper.positions(acc)) {
        const px = p.price; if (px == null) continue; const P = (v) => U.price(v, p.sym);
        const hz = Paper.HZ[p.hz]; const base = `${acc.id}|${p.sym}|${p.hz}`; const t = `${p.sym} · ${hz.abbr}`;
        const sellTxt = p.sellable >= p.qty ? `bán ${U.num(p.qty, 0)} cp` : p.sellable > 0 ? `bán được ${U.num(p.sellable, 0)}/${U.num(p.qty, 0)} cp (phần còn lại chưa đủ T+2)` : 'chưa bán được (chưa đủ T+2)';
        if (p.stop != null && px <= p.stop) N.send(app, { title: `⛔ ${t} CHẠM CẮT LỖ`, msg: `Giá ${P(px)} ≤ cắt lỗ ${P(p.stop)} (${U.pct(p.pnlPct, 1)}). Xử lý ngay: ${sellTxt}.`, type: 'err', kind: 'hold', sym: p.sym, key: `${base}|stop|${p.stop}` });
        else if (p.stop != null && px <= p.stop * 1.015) N.send(app, { title: `⚠️ ${t} sắp chạm cắt lỗ`, msg: `Giá ${P(px)}, cắt lỗ ${P(p.stop)} (cách ${U.pct((px / p.stop - 1) * 100, 1)}). Chuẩn bị lệnh bán.`, type: 'warn', kind: 'hold', sym: p.sym, key: `${base}|nearstop|${p.stop}` });
        if (p.t2 != null && px >= p.t2) N.send(app, { title: `🎯 ${t} đạt MỤC TIÊU 2`, msg: `Giá ${P(px)} ≥ MT2 ${P(p.t2)} (${U.pct(p.pnlPct, 1)}). Cân nhắc chốt phần lớn, giữ phần còn lại với cắt lỗ dời lên.`, type: 'ok', kind: 'hold', sym: p.sym, key: `${base}|t2` });
        else if (p.t1 != null && px >= p.t1) N.send(app, { title: `🎯 ${t} đạt MỤC TIÊU 1`, msg: `Giá ${P(px)} ≥ MT1 ${P(p.t1)} (${U.pct(p.pnlPct, 1)}). Gợi ý: chốt 1/3–1/2, dời cắt lỗ về giá vốn ${P(p.avg)}.`, type: 'ok', kind: 'hold', sym: p.sym, key: `${base}|t1` });
        const x = N.dec[p.sym];
        if (x && x.d) {
          if (p.hz === 'tplus') {
            if (Signals.tplusLast(x.bars).sell) N.send(app, { title: `🔻 ${t} tín hiệu BÁN T+`, msg: `MACD dưới đường tín hiệu và giá ${P(px)} thủng MA20. ${sellTxt}.`, type: 'err', kind: 'hold', sym: p.sym, key: `${base}|tsell` });
          } else {
            const h = x.d.horizons[p.hz];
            if (h && h.cls === 'down') N.send(app, { title: `🔻 ${t} Hội đồng hạ xuống ${h.action}`, msg: `Điểm ${h.score100}/100 (${p.qty ? U.pct(p.pnlPct, 1) : ''}). Cân nhắc ${h.action === 'BÁN' ? 'bán' : 'giảm tỷ trọng'}: ${sellTxt}.`, type: 'err', kind: 'hold', sym: p.sym, key: `${base}|sig|${h.action}` });
          }
        }
        // mẫu hình bán/phân phối đã kiểm định xuất hiện trên mã đang giữ
        const dw = x && x.d && x.d.gate ? x.d.gate.distWarn.filter((a) => !a.ev || a.ev.edgeOk) : [];
        if (dw.length) {
          const atr = x.d.atr || 0; const tight = atr ? MD.round(px - atr, 'HOSE', 'down') : null;
          N.send(app, { title: `⚠️ ${t} cảnh báo ${dw.some((a) => a.s.side === 'sell') ? 'BÁN' : 'PHÂN PHỐI'}`, msg: `${dw.map((a) => `${a.s.name}${a.ev && a.ev.n ? ` (đúng ${U.num(a.ev.win, 0)}%/${a.ev.n} lần)` : ''}`).join('; ')}. Gợi ý: ${tight && (p.stop == null || tight > p.stop) ? `siết cắt lỗ lên ${P(tight)}` : 'giữ cắt lỗ chặt'}${p.pnl > 0 ? ', cân nhắc chốt 1/2 để bảo vệ lãi' : ''}; ${sellTxt}.`, type: 'warn', kind: 'hold', sym: p.sym, key: `${base}|dist|${dw.map((a) => a.id).join(',')}` });
        }
        if (p.sellable > 0 && p.lots.some((l) => TD.between(l.day, TD.today()) === 2)) N.send(app, { title: `📦 ${t} hàng T+2 đã về`, msg: `${U.num(p.sellable, 0)} cp đã bán được. Lãi/lỗ hiện tại ${U.pct(p.pnlPct, 1)}.`, type: 'info', kind: 'hold', sym: p.sym, key: `${base}|t2arrive`, push: false });
      }
    }
  };

  // Danh mục theo dõi: báo khi đạt "MUA – XÁC SUẤT CAO" hoặc có cảnh báo phân phối/bán đã kiểm định
  N.setupAlerts = (app, sym, d) => {
    const al = app.state.alerts || {}; const g = d && d.gate; if (!g || al.on === false || al.watch === false || DataAPI.demo) return;
    for (const [k, x] of Object.entries(g.horizons)) {
      if (!x.pass) continue; const h = d.horizons[k]; const P = (v) => U.price(v, sym);
      N.send(app, { title: `★ ${sym} · ${h.abbr} MUA – XÁC SUẤT CAO`, msg: `${x.best.s.name} (${x.best.s.who}) · thắng ${U.num(x.p, 0)}% trên ${x.n} lần (ngẫu nhiên ${U.num(x.best.ev.base, 0)}%) · ${h.agree}/${h.voters} agent đồng thuận · vùng mua ${P(h.plan.buyLow)}–${P(h.plan.buyHigh)}, cắt lỗ ${P(h.plan.stop)}, MT1 ${P(h.plan.t1)}.`, type: 'ok', kind: 'signal', sym, key: `hc|${sym}|${k}|${x.best.id}` });
    }
    const dw = g.distWarn.filter((a) => a.ev && a.ev.edgeOk);
    if (dw.length) N.send(app, { title: `⚠️ ${sym} cảnh báo ${dw.some((a) => a.s.side === 'sell') ? 'bán' : 'phân phối'}`, msg: `${dw.map((a) => `${a.s.name} (đúng ${U.num(a.ev.win, 0)}%/${a.ev.n} lần)`).join('; ')} — chưa nên mua mới; nếu đang giữ thì siết cắt lỗ.`, type: 'warn', kind: 'signal', sym, key: `dist|${sym}|${dw.map((a) => a.id).join(',')}` });
  };

  // Báo các sự kiện từ tài khoản ảo (khớp lệnh, Robot)
  N.paperEvents = (app, evs) => {
    // gộp các lệnh Robot đặt cho phiên sau thành 1 thông báo
    const plans = {}; evs = (evs || []).filter((e) => { if (e.kind === 'robot' && /^Đặt (MUA|BÁN)/.test(e.msg)) { (plans[e.acc.id + '|' + e.day] = plans[e.acc.id + '|' + e.day] || { acc: e.acc, day: e.day, l: [] }).l.push(e.msg.replace(/ phiên \d\d\/\d\d/, '').replace(/ — .*$/, '')); return false; } return true; });
    for (const g of Object.values(plans)) N.send(app, { title: `🤖 ${g.acc.name}: ${g.l.length} lệnh cho phiên tới`, msg: g.l.join(' · '), type: 'info', kind: 'robot', key: `robotplan|${g.acc.id}|${g.day}|${g.l.length}` });
    for (const e of evs) {
      if (e.kind === 'fill') { const o = e.ord; N.send(app, { title: `✅ Khớp lệnh ảo (${e.acc.name})`, msg: `${o.side === 'buy' ? 'MUA' : 'BÁN'} ${U.num(o.qty, 0)} ${o.sym} giá ${U.price(o.fillPx)} (${Paper.HZ[o.hz].abbr})`, type: 'ok', kind: 'fill', sym: o.sym, key: 'fill|' + o.id }); }
      if (e.kind === 'robot') N.send(app, { title: `🤖 ${e.acc.name}`, msg: e.msg, type: e.type, kind: 'robot', key: `robot|${e.acc.id}|${e.day}|${e.msg}`, push: e.type !== 'info' });
    }
  };

  // Nhắc theo giờ phiên
  N.reminders = (app) => {
    const v = U.vnNow(); const wd = v.getUTCDay(); if (wd < 1 || wd > 5 || DataAPI.demo) return;
    const hm = v.getUTCHours() * 60 + v.getUTCMinutes();
    const summary = () => {
      const pos = Paper.accounts().filter((a) => a.type === 'manual').flatMap((a) => Paper.positions(a));
      const near = pos.filter((p) => p.stop != null && p.price != null && p.price <= p.stop * 1.03).map((p) => p.sym);
      const pend = Paper.accounts().flatMap((a) => (a.type === 'manual' ? a.orders.filter((o) => o.status === 'pending') : a.pending || []));
      const pk = PicksUI.get(); const picks = pk && !pk.demo ? Object.entries(pk.horizons).map(([k, h]) => `${Screener.hzInfo(k).abbr}: ${h.picks.map((x) => x.sym).join(', ') || '—'}`).join(' · ') : 'chưa lọc';
      return `${pos.length} vị thế đang giữ${near.length ? ` (gần cắt lỗ: ${near.join(', ')})` : ''} · ${pend.length} lệnh chờ · Đề xuất ${picks}`;
    };
    if (hm >= 8 * 60 + 45 && hm < 9 * 60 + 15) N.send(app, { title: '⏰ Chuẩn bị phiên sáng', msg: summary(), type: 'info', kind: 'remind', key: 'remind|am' });
    if (hm >= 14 * 60 + 20 && hm < 14 * 60 + 45) N.send(app, { title: '⏰ Trước phiên ATC (14:30)', msg: summary(), type: 'info', kind: 'remind', key: 'remind|pm' });
  };

  /* ------------- cấu hình kênh đẩy (server.py) ------------- */
  N.loadCfg = async () => { if (!window.Sync || !Sync.on) return null; try { N.cfg = await Sync.api('api/notify/config'); } catch (e) { N.cfg = null; } return N.cfg; };

  /* ------------- giao diện ------------- */
  N.html = (app, compact) => {
    const f = app.alertFilter || 'all'; const log = N.log().filter((x) => f === 'all' || x.kind === f);
    const al = app.state.alerts || {}; const dev = N.device(); const c = N.cfg;
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const items = log.slice(0, compact ? 60 : 120).map((x) => `
      <div class="al-row ${x.type} ${x.read ? '' : 'unread'}" ${x.sym ? `data-open="${x.sym}"` : ''}>
        <div class="al-t">${when(x.t)}<span class="pill">${KINDS[x.kind] || x.kind}</span></div>
        <div class="al-m">${x.title ? `<b>${U.esc(x.title)}</b><br>` : ''}${U.esc(x.msg)}</div></div>`).join('');
    return `
      <div class="toolbar-line"><div class="seg">${[['all', 'Tất cả'], ...Object.entries(KINDS).filter(([k]) => k !== 'system')].map(([k, l]) => `<button data-al-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <button class="btn xs ghost" data-al="read">Đánh dấu đã đọc</button></div>
      <div class="al-list">${items || '<div class="empty">Chưa có cảnh báo nào.</div>'}</div>
      <section class="card"><h4>${U.icon('bell', 14)} Kênh nhận cảnh báo</h4>
        <label class="chk"><input type="checkbox" data-al-set="on" ${al.on !== false ? 'checked' : ''}> Bật cảnh báo</label>
        <label class="chk"><input type="checkbox" data-al-set="hold" ${al.hold !== false ? 'checked' : ''}> Danh mục đang đầu tư (cắt lỗ, mục tiêu, tín hiệu bán)</label>
        <label class="chk"><input type="checkbox" data-al-set="watch" ${al.watch !== false ? 'checked' : ''}> Danh mục theo dõi (đổi khuyến nghị mua/bán)</label>
        <label class="chk"><input type="checkbox" data-al-set="sound" ${al.sound !== false ? 'checked' : ''}> Âm thanh</label>
        <label class="chk"><input type="checkbox" data-al-set="notify" ${al.notify ? 'checked' : ''}> Thông báo hệ thống của trình duyệt ${perm === 'granted' ? '<span class="up small">(đã cho phép)</span>' : perm === 'denied' ? '<span class="down small">(trình duyệt đang chặn)</span>' : perm === 'unsupported' ? '<span class="muted small">(không hỗ trợ ở đây)</span>' : `<button class="btn xs ghost" data-al="perm">Cho phép</button>`}</label>
        <label class="chk"><input type="checkbox" data-al-dev="push" ${dev.push ? 'checked' : ''} ${window.Sync && Sync.on ? '' : 'disabled'}> Thiết bị này gửi thông báo ĐẨY về điện thoại (Telegram/ntfy)</label>
        <div class="note">Nên bật "gửi đẩy" ở <b>một</b> thiết bị (máy tính để mở Stock Lab trong giờ giao dịch) để không nhận trùng. ${window.Sync && Sync.on ? '' : '<b class="ref">Cần mở ứng dụng qua server.py để gửi thông báo đẩy.</b>'}</div>
        <div class="note"><b>Nhận cảnh báo cả khi đã đóng app (không cần máy tính bật):</b> máy chủ lịch GitHub Actions kiểm tra danh sách mã trong <code>canh-bao.json</code> mỗi 15 phút trong giờ giao dịch và gửi qua ứng dụng <b>ntfy</b>: tín hiệu T+ mua/bán, chạm cắt lỗ/mục tiêu, tăng/giảm mạnh, VN-Index giảm mạnh. Cài đặt 1 lần: xem mục "Cảnh báo khi đóng ứng dụng" trong README.</div>
      </section>
      ${window.Sync && Sync.on ? N.pushForm(c) : ''}`;
  };
  N.pushForm = (c) => {
    if (!c) return `<section class="card"><h4>Thông báo đẩy về điện thoại</h4><button class="btn sm ghost" data-al="loadcfg">Tải cấu hình</button></section>`;
    const ro = !c.canEdit;
    return `<section class="card"><h4>${U.icon('phone', 14)} Thông báo đẩy về điện thoại</h4>
      ${ro ? '<div class="note">Cấu hình kênh đẩy chỉ sửa được trên chính máy tính chạy server.py (vì có mã bí mật của bot). Ở đây bạn vẫn bấm <b>Gửi thử</b> được.</div>' : ''}
      <div class="form-grid">
        <label>Telegram — mã bot (token)<input class="input" type="password" data-pf="tgToken" placeholder="${c.telegram.hasToken ? '•••••• (đã lưu, để trống nếu giữ nguyên)' : '123456:ABC…'}" ${ro ? 'disabled' : ''} autocomplete="off"></label>
        <label>Telegram — chat ID<span class="m-row2"><input class="input" data-pf="tgChat" value="${U.esc(c.telegram.chat_id || '')}" ${ro ? 'disabled' : ''}><button class="btn sm ghost" data-al="tgchat" ${ro ? 'disabled' : ''}>Lấy tự động</button></span></label>
        <label>ntfy — tên kênh (topic)<span class="m-row2"><input class="input" data-pf="ntTopic" value="${U.esc(c.ntfy.topic || '')}" ${ro ? 'disabled' : ''}><button class="btn sm ghost" data-al="ntrand" ${ro ? 'disabled' : ''}>Tạo ngẫu nhiên</button></span></label>
        <label>ntfy — máy chủ<input class="input" data-pf="ntServer" value="${U.esc(c.ntfy.server || 'https://ntfy.sh')}" ${ro ? 'disabled' : ''}></label>
      </div>
      <div class="dec-btns">${ro ? '' : '<button class="btn sm primary" data-al="savecfg">Lưu</button>'}<button class="btn sm ghost" data-al="test">Gửi thử</button></div>
      <details class="note"><summary><b>Cách cài (5 phút)</b></summary>
        <b>Telegram:</b> 1) Trong Telegram tìm <b>@BotFather</b> → gõ <code>/newbot</code> → đặt tên → nhận <i>token</i>, dán vào ô trên. 2) Mở bot vừa tạo, bấm <b>Start</b> (hoặc gõ /start). 3) Bấm <b>Lấy tự động</b> để điền chat ID → <b>Lưu</b> → <b>Gửi thử</b>.<br>
        <b>ntfy</b> (không cần tài khoản): cài ứng dụng <b>ntfy</b> trên điện thoại → bấm <b>Tạo ngẫu nhiên</b> ở đây → <b>Lưu</b> → trong ứng dụng ntfy chọn <i>Subscribe to topic</i> và nhập đúng tên kênh. Ai biết tên kênh đều đọc được tin, nên giữ tên dài và ngẫu nhiên.<br>
        Mã bot lưu trong <code>du_lieu/thong_bao.json</code> trên máy tính, không gửi đi đâu ngoài Telegram.</details></section>`;
  };

  N.onClick = async (app, e) => {
    const f = e.target.closest('[data-al-f]'); if (f) { app.alertFilter = f.dataset.alF; app.renderAlerts && app.renderAlerts(); return true; }
    const b = e.target.closest('[data-al]'); if (!b) return false;
    const a = b.dataset.al; const val = (k) => { const el = U.$(`[data-pf="${k}"]`); return el ? el.value.trim() : ''; };
    if (a === 'read') { N.markRead(); app.renderAlerts && app.renderAlerts(); }
    if (a === 'perm') { const p = await Notification.requestPermission(); if (p === 'granted') { app.state.alerts = { ...app.state.alerts, notify: true }; app.saveState(); } app.renderAlerts && app.renderAlerts(); }
    if (a === 'loadcfg') { await N.loadCfg(); app.renderAlerts && app.renderAlerts(); }
    if (a === 'ntrand') { const el = U.$('[data-pf="ntTopic"]'); if (el) el.value = 'stocklab-' + Array.from(crypto.getRandomValues(new Uint8Array(9)), (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 16); }
    if (a === 'tgchat') {
      const j = await Sync.api('api/notify/telegram-chat', { method: 'POST', body: JSON.stringify({ token: val('tgToken') }) }, 20000).catch((er) => ({ ok: false, error: er.message }));
      if (j.ok) { const el = U.$('[data-pf="tgChat"]'); if (el) el.value = j.chat_id; U.toast(`Đã lấy chat ID của ${j.name || 'bạn'}`, 'ok'); } else U.toast(j.error || 'Không lấy được chat ID', 'err', 6000);
    }
    if (a === 'savecfg') {
      const j = await Sync.api('api/notify/config', { method: 'POST', body: JSON.stringify({ telegram: { token: val('tgToken'), chat_id: val('tgChat') }, ntfy: { topic: val('ntTopic'), server: val('ntServer') } }) }).catch((er) => ({ ok: false, error: er.message }));
      U.toast(j.ok ? 'Đã lưu cấu hình thông báo đẩy' : j.error || 'Lỗi lưu', j.ok ? 'ok' : 'err'); await N.loadCfg(); app.renderAlerts && app.renderAlerts();
    }
    if (a === 'test') {
      const j = await Sync.api('api/notify', { method: 'POST', body: JSON.stringify({ title: 'Stock Lab — thử thông báo', message: `Nếu bạn đọc được tin này trên điện thoại thì cảnh báo đẩy đã hoạt động (${new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16)}).` }) }, 20000).catch((er) => ({ ok: false, error: er.message }));
      U.toast(j.ok ? 'Đã gửi thử — kiểm tra điện thoại' : (j.error || Object.entries(j.result || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'Gửi thất bại'), j.ok ? 'ok' : 'err', 7000);
    }
    return true;
  };
  N.onChange = (app, e) => {
    const t = e.target;
    if (t.matches('[data-al-set]')) { app.state.alerts = { ...app.state.alerts, [t.dataset.alSet]: t.checked }; app.saveState(); if (t.dataset.alSet === 'notify' && t.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission(); return true; }
    if (t.matches('[data-al-dev]')) { N.setDevice({ [t.dataset.alDev]: t.checked }); return true; }
    return false;
  };

  window.Notify = N;
})();
