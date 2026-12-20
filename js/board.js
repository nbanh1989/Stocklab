/* =====================================================================
 * BẢNG GIÁ DANH MỤC KIỂU BẢNG ĐIỆN (dùng chung máy tính + điện thoại)
 *   Màu chuẩn sàn VN: tím = trần, xanh lam = sàn, vàng = tham chiếu, xanh lá = tăng, đỏ = giảm.
 *   Ô giá nháy khi giá đổi so với lần vẽ trước.
 * ===================================================================== */
(function () {
  const B = { last: {} };
  // lớp màu theo trần/sàn/tham chiếu
  B.cls = (q) => {
    if (!q || q.close == null) return '';
    if (q.ceil && q.close >= q.ceil) return 'pb-ceil';
    if (q.floor && q.close <= q.floor) return 'pb-floor';
    const r = q.ref != null ? q.ref : q.close - (q.change || 0);
    return q.close > r ? 'up' : q.close < r ? 'down' : 'ref';
  };
  // 'pb-flash-up' | 'pb-flash-down' | '' rồi ghi nhớ giá
  B.flash = (s, q) => {
    if (!q || q.close == null) return '';
    const p = B.last[s]; B.last[s] = q.close;
    return p == null || p === q.close ? '' : q.close > p ? 'pb-flash-up' : 'pb-flash-down';
  };
  B.vol = (v) => (v == null ? '—' : v >= 1e6 ? U.num(v / 1e6, 2) + 'M' : v >= 1e3 ? U.num(v / 1e3, 0) + 'K' : U.num(v, 0));
  // Bảng đầy đủ (máy tính)
  B.html = (list, quotes, opt = {}) => {
    const P = (v, s) => (v == null ? '—' : U.price(v, s));
    const rows = list.map((s) => {
      const q = quotes[s]; const c = B.cls(q); const f = B.flash(s, q);
      return `<tr data-open="${s}"><td><b class="${c}">${s}</b></td>
        <td class="pb-ceil">${P(q && q.ceil, s)}</td><td class="ref">${P(q && q.ref, s)}</td><td class="pb-floor">${P(q && q.floor, s)}</td>
        <td class="pb-px ${c} ${f}"><b>${P(q && q.close, s)}</b></td><td class="${c}">${q && q.change != null ? U.signed(q.change) : '—'}</td><td class="${c}">${q && q.pct != null ? U.pct(q.pct) : '—'}</td>
        <td>${B.vol(q && q.volume)}</td><td class="up">${P(q && q.high, s)}</td><td class="down">${P(q && q.low, s)}</td>
        ${opt.del ? `<td><button class="icon-btn xs" data-act="watch-del" data-sym="${s}" title="Bỏ khỏi danh mục">${U.icon('x', 12)}</button></td>` : ''}</tr>`;
    }).join('');
    return `<div class="scroll"><table class="tbl pboard"><thead><tr><th>Mã</th><th>Trần</th><th>TC</th><th>Sàn</th><th>Giá</th><th>+/−</th><th>%</th><th>KL</th><th>Cao</th><th>Thấp</th>${opt.del ? '<th></th>' : ''}</tr></thead>
      <tbody>${rows || '<tr><td colspan="10">Danh mục trống</td></tr>'}</tbody></table></div>`;
  };
  window.Board = B;
})();
