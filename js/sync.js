/* =====================================================================
 * ĐỒNG BỘ MÁY TÍNH ↔ ĐIỆN THOẠI (qua server.py)
 * ---------------------------------------------------------------------
 * Mỗi trình duyệt lưu dữ liệu riêng. Khi mở ứng dụng qua server.py (máy tính:
 * http://localhost:8000, điện thoại: http://<IP>:8000/mobile.html), các khoá dưới đây
 * được đồng bộ qua file du_lieu/dong_bo.json trên máy tính:
 *   tài khoản ảo, sổ khuyến nghị, thông số tối ưu, danh mục đề xuất, nhật ký cảnh báo,
 *   cài đặt chung (danh mục theo dõi, vốn & rủi ro, cảnh báo).
 * Cách làm: mỗi khoá có số phiên bản; gửi lên chỉ được nhận khi đúng phiên bản mới nhất,
 * nếu không sẽ trộn (gộp) với bản trên máy chủ rồi gửi lại — không phụ thuộc đồng hồ máy.
 * Mở bằng file:// (không chạy server.py) thì bỏ qua đồng bộ.
 * ===================================================================== */
(function () {
  const KEYS = ['state', 'paper', 'journal', 'tuned', 'picks', 'alertLog', 'reviewResults', 'setupStats'];
  const S = { on: false, info: null, ver: U.store.get('syncVer', {}), dirty: U.store.get('syncDirty', {}), timers: {}, busy: {}, onChange: null };
  const raw = { get: (k) => U.store.get(k, null), set: U.store.set.bind(U.store) };

  // ----- cách gộp khi hai máy cùng sửa -----
  const rank = { pending: 0, open: 1, nofill: 2, expired: 2, win: 2, loss: 2 };
  const MERGE = {
    journal(a, b) {
      const m = new Map(); for (const e of (b || [])) m.set(e.id, e);
      for (const e of (a || [])) { const o = m.get(e.id); if (!o || (rank[e.status] || 0) > (rank[o.status] || 0) || ((rank[e.status] || 0) === (rank[o.status] || 0) && (e.upd || 0) >= (o.upd || 0))) m.set(e.id, e); }
      return [...m.values()].sort((x, y) => x.t - y.t).slice(-3000);
    },
    paper(a, b) {
      if (!a) return b; if (!b) return a;
      const m = new Map(); for (const x of (b.accounts || [])) m.set(x.id, x);
      for (const x of (a.accounts || [])) { const o = m.get(x.id); if (!o || (x.rev || 0) >= (o.rev || 0)) m.set(x.id, x); }
      const deleted = new Set([...(a.deleted || []), ...(b.deleted || [])]);
      return { ...b, ...a, accounts: [...m.values()].filter((x) => !deleted.has(x.id)), deleted: [...deleted] };
    },
    alertLog(a, b) {
      const m = new Map(); for (const e of [...(b || []), ...(a || [])]) m.set(e.id, { ...(m.get(e.id) || {}), ...e, read: !!((m.get(e.id) || {}).read || e.read) });
      return [...m.values()].sort((x, y) => y.t - x.t).slice(0, 300);
    },
  };

  async function api(path, opt = {}, ms = 6000) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(path, { ...opt, signal: ctl.signal, cache: 'no-store', headers: { 'Content-Type': 'application/json' } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && r.status !== 409) throw new Error(j.error || 'HTTP ' + r.status);
      j._status = r.status; return j;
    } finally { clearTimeout(tm); }
  }
  S.api = api;
  const saveMeta = () => { raw.set('syncVer', S.ver); raw.set('syncDirty', S.dirty); };
  const local = (k, v) => { S._mute = true; raw.set(k, v); S._mute = false; };

  async function push(k) {
    if (!S.on || S.busy[k]) { if (S.on) setTimeout(() => push(k), 1500); return; }
    S.busy[k] = true;
    try {
      for (let tries = 0; tries < 3 && S.dirty[k]; tries++) {
        const v = raw.get(k);
        const j = await api('api/sync', { method: 'POST', body: JSON.stringify({ key: k, base: S.ver[k] || 0, v }) });
        if (j.ok) { S.ver[k] = j.ver; if (raw.get(k) === v || JSON.stringify(raw.get(k)) === JSON.stringify(v)) S.dirty[k] = false; break; }
        if (j.conflict) { // máy khác vừa sửa: gộp rồi gửi lại
          const merged = MERGE[k] ? MERGE[k](raw.get(k), j.v) : raw.get(k);
          local(k, merged); S.ver[k] = j.ver; if (S.onChange) S.onChange([k]);
        }
      }
    } catch (e) { S.lastErr = e.message; } finally { S.busy[k] = false; saveMeta(); }
  }
  S.push = push;

  S.pull = async () => {
    if (!S.on) return [];
    let j; try { j = await api('api/sync?keys=' + KEYS.join(',')); } catch (e) { S.lastErr = e.message; return []; }
    const changed = [];
    for (const k of KEYS) {
      const r = j[k];
      if (!r) { if (raw.get(k) != null && !S.ver[k]) { S.dirty[k] = true; push(k); } continue; }
      if (r.ver > (S.ver[k] || 0)) {
        const v = S.dirty[k] && MERGE[k] ? MERGE[k](raw.get(k), r.v) : S.dirty[k] ? raw.get(k) : r.v;
        local(k, v); S.ver[k] = r.ver; changed.push(k);
        if (S.dirty[k]) push(k);
      } else if (S.dirty[k]) push(k);
    }
    saveMeta(); S.lastPull = Date.now();
    if (changed.length && S.onChange) S.onChange(changed);
    return changed;
  };

  // Gọi trước khi ứng dụng khởi động (đợi tối đa ~1,5 giây)
  S.init = async () => {
    if (!/^https?:$/.test(location.protocol)) return false;
    try { const p = await api('api/ping', {}, 1500); S.on = !!p.ok; S.info = p; } catch (e) { S.on = false; return false; }
    // mọi lần lưu các khoá đồng bộ -> đánh dấu & gửi lên (gom 1 giây)
    const orig = U.store.set.bind(U.store);
    U.store.set = (k, v) => {
      orig(k, v);
      if (!S.on || S._mute || !KEYS.includes(k)) return;
      S.dirty[k] = true; saveMeta();
      clearTimeout(S.timers[k]); S.timers[k] = setTimeout(() => push(k), 1000);
    };
    await S.pull();
    setInterval(() => { if (!document.hidden) S.pull(); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) S.pull(); });
    return true;
  };
  S.status = () => (!/^https?:$/.test(location.protocol) ? 'Mở bằng file — không đồng bộ' : S.on ? `Đang đồng bộ qua server.py${S.lastPull ? ' · ' + new Date(S.lastPull + 7 * 3600e3).toISOString().slice(11, 19) : ''}` : 'Không thấy server.py — không đồng bộ');
  window.Sync = S;
})();
