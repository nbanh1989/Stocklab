/* =====================================================================
 * TIỆN ÍCH CHUNG: định dạng số, lưu trữ, DOM, biểu tượng, hộp thoại
 * ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;
  const U = {};

  /* ---------- Định dạng số kiểu Việt Nam (dấu chấm ngăn nghìn) ---------- */
  const nfCache = {};
  function nf(dec) {
    if (!nfCache[dec]) nfCache[dec] = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return nfCache[dec];
  }
  U.num = (v, dec = 0) => (v == null || !isFinite(v) ? '—' : nf(dec).format(v));
  U.isIndex = (sym) => CFG.indexSymbols.includes(String(sym || '').toUpperCase());
  // Giá cổ phiếu hiển thị theo đồng (19.950), chỉ số giữ 2 số lẻ (1.670,69)
  U.price = (v, sym) => (v == null || !isFinite(v) ? '—' : U.isIndex(sym) ? U.num(v, 2) : U.num(Math.round(v), 0));
  U.vol = (v) => {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a >= 1e9) return U.num(v / 1e9, 2) + 'B';
    if (a >= 1e6) return U.num(v / 1e6, 2) + 'M';
    if (a >= 1e3) return U.num(v / 1e3, 1) + 'K';
    return U.num(v, 0);
  };
  U.bil = (v, dec = 1) => (v == null || !isFinite(v) ? '—' : U.num(v / 1e9, dec) + ' tỷ');
  U.pct = (v, dec = 2, sign = true) => (v == null || !isFinite(v) ? '—' : (sign && v > 0 ? '+' : '') + U.num(v, dec) + '%');
  U.signed = (v, dec = 0) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + U.num(v, dec));
  U.cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'ref');

  /* ---------- Thời gian (mọi mốc giờ đã được dời sang giờ VN, đọc bằng UTC) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  U.date = (t) => { const d = new Date(t * 1000); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
  U.dateShort = (t) => { const d = new Date(t * 1000); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`; };
  U.dateTime = (t) => { const d = new Date(t * 1000); return `${U.date(t)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  U.hhmm = (t) => { const d = new Date(t * 1000); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  // Giờ Việt Nam hiện tại (đối tượng Date đọc bằng getUTC*)
  U.vnNow = () => new Date(Date.now() + 7 * 3600 * 1000);
  U.isTradingTime = () => {
    const d = U.vnNow(); const day = d.getUTCDay(); const m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return day >= 1 && day <= 5 && m >= 8 * 60 + 55 && m <= 15 * 60 + 5;
  };
  U.todayISO = () => { const d = U.vnNow(); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

  /* ---------- Lưu trữ cục bộ (localStorage), bọc try/catch ---------- */
  const PREFIX = 'stocklab.';
  U.store = {
    get(key, def) {
      try { const v = localStorage.getItem(PREFIX + key); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
    },
    set(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) { /* bỏ qua */ } },
    del(key) { try { localStorage.removeItem(PREFIX + key); } catch (e) { /* bỏ qua */ } },
    all() {
      const out = {};
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PREFIX)) out[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k)); } } catch (e) { /* bỏ qua */ }
      return out;
    },
  };

  /* ---------- DOM ---------- */
  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.rafThrottle = (fn) => { let q = false; return (...a) => { if (q) return; q = true; requestAnimationFrame(() => { q = false; fn(...a); }); }; };
  U.uid = () => Math.random().toString(36).slice(2, 10);
  U.clone = (o) => JSON.parse(JSON.stringify(o));
  U.cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  /* ---------- Biểu tượng SVG (nét vẽ, đổi màu theo chữ) ---------- */
  const P = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    cursor: '<path d="M12 3v6M12 15v6M3 12h6M15 12h6"/><circle cx="12" cy="12" r="1.5"/>',
    trend: '<path d="M5 19L19 5"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',
    hline: '<path d="M3 12h18"/><circle cx="12" cy="12" r="2"/>',
    rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    fib: '<path d="M3 5h18M3 10h18M3 14h18M3 19h18" stroke-dasharray="2 2"/><path d="M6 19L18 5"/>',
    ruler: '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
    text: '<path d="M5 5h14M12 5v14M9 19h6"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    maximize: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    bars: '<path d="M4 6h10M4 10h16M4 14h12M4 18h7"/>',
    note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    chevUp: '<path d="M6 15l6-6 6 6"/>',
    chevDown: '<path d="M6 9l6 6 6-6"/>',
    chevRight: '<path d="M9 6l6 6-6 6"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    candle: '<path d="M8 4v4M8 16v4M16 3v3M16 14v7"/><rect x="6" y="8" width="4" height="8"/><rect x="14" y="6" width="4" height="8"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>',
    compare: '<path d="M4 7h13M14 4l3 3-3 3M20 17H7M10 14l-3 3 3 3"/>',
    zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    wave: '<path d="M2 15l4-6 4 4 4-8 4 6 4-3"/>',
    phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    file: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><circle cx="16" cy="14" r="1.5"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 17h6"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  };
  U.icon = (name, size = 16, extra = '') =>
    `<svg class="ico ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

  /* ---------- Thông báo nhỏ góc màn hình ---------- */
  U.toast = (msg, type = 'ok', ms = 3200) => {
    let box = U.$('#toasts');
    if (!box) { box = U.h('<div id="toasts"></div>'); document.body.appendChild(box); }
    const t = U.h(`<div class="toast ${type}">${U.esc(msg)}</div>`);
    box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
  };

  /* ---------- Hộp thoại (modal) ---------- */
  U.modal = ({ title = '', subtitle = '', badge = '', body = '', footer = '', wide = false, onClose } = {}) => {
    const el = U.h(`
      <div class="modal-bg" role="dialog" aria-modal="true">
        <div class="modal ${wide ? 'wide' : ''}">
          <div class="modal-head">
            <div><div class="modal-title">${title}${badge ? ` <span class="badge">${badge}</span>` : ''}</div>
            ${subtitle ? `<div class="modal-sub">${subtitle}</div>` : ''}</div>
            <button class="icon-btn modal-x" title="Đóng (Esc)">${U.icon('x', 18)}</button>
          </div>
          <div class="modal-body"></div>
          ${footer !== null ? '<div class="modal-foot"></div>' : ''}
        </div>
      </div>`);
    const bodyEl = U.$('.modal-body', el);
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
    const footEl = U.$('.modal-foot', el);
    if (footEl) { if (typeof footer === 'string') footEl.innerHTML = footer; else if (footer) footEl.appendChild(footer); }
    const close = () => { el.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
    U.$('.modal-x', el).onclick = close;
    document.body.appendChild(el);
    return { el, body: bodyEl, foot: footEl, close };
  };

  U.confirm = (msg, okText = 'Đồng ý', danger = false) => new Promise((resolve) => {
    let done = false;
    const m = U.modal({
      title: 'Xác nhận', body: `<p class="confirm-msg">${U.esc(msg)}</p>`,
      footer: `<button class="btn ghost" data-a="no">Hủy</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${U.esc(okText)}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    m.foot.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; done = true; resolve(a.dataset.a === 'yes'); m.close(); };
  });

  U.promptText = (title, def = '', placeholder = '') => new Promise((resolve) => {
    let done = false;
    const m = U.modal({
      title, body: `<textarea class="input" rows="3" placeholder="${U.esc(placeholder)}">${U.esc(def)}</textarea>`,
      footer: '<button class="btn ghost" data-a="no">Hủy</button><button class="btn primary" data-a="yes">Lưu</button>',
      onClose: () => { if (!done) resolve(null); },
    });
    const ta = U.$('textarea', m.body); setTimeout(() => ta.focus(), 30);
    const finish = (ok) => { done = true; resolve(ok ? ta.value.trim() : null); m.close(); };
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } });
    m.foot.onclick = (e) => { const a = e.target.closest('[data-a]'); if (a) finish(a.dataset.a === 'yes'); };
  });

  /* ---------- Tải file xuống máy ---------- */
  U.download = (filename, content, mime = 'text/plain;charset=utf-8') => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  /* ---------- Biểu đồ nhỏ dạng SVG (sparkline / cột) ---------- */
  U.sparkline = (values, { w = 240, h = 48, color = 'var(--accent)', fill = true, zero = false } = {}) => {
    const v = values.filter((x) => x != null && isFinite(x));
    if (v.length < 2) return '';
    let mn = Math.min(...v), mx = Math.max(...v); if (zero) { mn = Math.min(mn, 0); mx = Math.max(mx, 0); }
    const rg = mx - mn || 1;
    const pts = values.map((x, i) => [(i / (values.length - 1)) * w, h - ((x - mn) / rg) * (h - 4) - 2]).filter((p, i) => values[i] != null);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
    const z = zero ? `<line x1="0" x2="${w}" y1="${(h - ((0 - mn) / rg) * (h - 4) - 2).toFixed(1)}" y2="${(h - ((0 - mn) / rg) * (h - 4) - 2).toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 3"/>` : '';
    const f = fill ? `<path d="${d}L${w} ${h}L0 ${h}Z" fill="${color}" opacity=".12"/>` : '';
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="100%" height="${h}">${z}${f}<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6"/></svg>`;
  };
  U.miniBars = (values, { h = 46 } = {}) => {
    const mx = Math.max(...values.map((x) => Math.abs(x || 0)), 1);
    return `<div class="minibars" style="height:${h}px">${values.map((x) => {
      const p = (Math.abs(x || 0) / mx) * 50;
      return `<span><i class="${x >= 0 ? 'pos' : 'neg'}" style="height:${p.toFixed(1)}%"></i></span>`;
    }).join('')}</div>`;
  };

  window.U = U;
})();
