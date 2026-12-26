/* ================= THU NỢ, TRẢ NỢ, ỨNG TRƯỚC, HẠN THANH TOÁN, HẠN MỨC NỢ =================
   Một lần thu (trả) tiền chia được cho nhiều phiếu; phần dư ghi thành tiền ứng trước, sau này trừ vào phiếu khác.
   Máy chủ là nơi tính nợ và chặn sai; ở đây chỉ gợi ý cách chia và hỏi lại trước khi ghi. */
const DT_UI = {
  KH: { ten: 'khách hàng', Ten: 'Khách hàng', nut: 'Thu nợ khách hàng', dong: 'Thu', chungTu: 'phiếu thu', ds: 'khachHangList', ma: 'MaKH', tenCot: 'TenKH', no: 'Khách đang nợ' },
  NCC: { ten: 'nhà cung cấp', Ten: 'Nhà cung cấp', nut: 'Trả nợ nhà cung cấp', dong: 'Trả', chungTu: 'phiếu chi', ds: 'nhaCungCapList', ma: 'MaNCC', tenCot: 'TenNCC', no: 'Mình đang nợ' }
};
const BANG_CUA_LOAI = { 'Bán hàng': 'XuatBan', 'Sửa chữa': 'SuaChua', 'Gia công': 'GiaCong', 'Nhập kho': 'NhapKho', 'Thuê gia công': 'GiaCong' };
const LOAI_PHIEU_CUA_BANG = { XuatBan: 'xuat', NhapKho: 'nhap', SuaChua: 'suachua', GiaCong: 'giacong' };
const LUA_CHON_PT = '<option value="TienMat">Tiền mặt</option><option value="ChuyenKhoan">Chuyển khoản</option><option value="The">Thẻ</option>';
// Mỗi lần mở biểu mẫu sinh 1 khoá: bấm Lưu 2 lần, hoặc mất mạng rồi bấm lại, máy chủ vẫn chỉ ghi 1 lần.
const taoKhoaGui = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const timDoiTac = (loaiDT, ma) => (ma ? (STATE[DT_UI[loaiDT].ds] || []).find(d => d[DT_UI[loaiDT].ma] === ma) : null) || null;
const oJS = s => thoat(String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")); // chữ đặt trong onclick="ham('...')"
const dangMo = tab => document.getElementById('view-' + tab).classList.contains('active');

/* ---------- Hạn thanh toán (cùng quy tắc với máy chủ) ---------- */
function soNgayNoCua(loaiDT, ma) {
  const d = timDoiTac(loaiDT, ma);
  if (d && d.SoNgayNo !== '' && d.SoNgayNo != null) return Number(d.SoNgayNo);
  const c = STATE.cauHinhCongNo && STATE.cauHinhCongNo[loaiDT === 'KH' ? 'SoNgayNoKH' : 'SoNgayNoNCC'];
  return c == null ? 30 : Number(c);
}
const soNgayQuaHan = han => Math.max(0, Math.round((Date.parse(todayISO()) - Date.parse(han)) / 86400000)) || 0;
const nhanHan = (han, qua) => `${fmtDate(han)}${qua > 0 ? ` <span class="tag bad">Quá ${qua} ngày</span>` : ''}`;

/* ---------- Ô chọn có tìm kiếm, dùng chung ---------- */
// o: { timDs(q) -> mảng hoặc Promise, veMuc(x) -> HTML, chon(x), chuDangChon() -> chữ của mục đang chọn, xoaChon() khi xoá trống ô }
function ganCombo(input, list, o) {
  let ds = [], vt = -1, luot = 0;
  input.autocomplete = 'off'; input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false'); list.setAttribute('role', 'listbox');
  const dangMoDs = () => list.style.display === 'block';
  const dong = () => { luot++; list.style.display = 'none'; input.setAttribute('aria-expanded', 'false'); };
  const toMuc = () => { [...list.querySelectorAll('.hhComboItem')].forEach((m, i) => { m.classList.toggle('hhActive', i === vt); if (i === vt) m.scrollIntoView({ block: 'nearest' }); }); };
  const mo = () => {
    const l = ++luot, q = input.value === o.chuDangChon() ? '' : boDau(input.value).trim();
    list.style.display = 'block'; input.setAttribute('aria-expanded', 'true');
    if (!list.innerHTML) list.innerHTML = '<div class="hhComboEmpty">Đang tải…</div>';
    Promise.resolve(o.timDs(q)).then(kq => {
      if (l !== luot || document.activeElement !== input) return;
      ds = kq; vt = q && kq.length ? 0 : -1;
      list.innerHTML = kq.length ? kq.map((x, i) => `<div class="hhComboItem" role="option" data-i="${i}">${o.veMuc(x)}</div>`).join('') : '<div class="hhComboEmpty">Không tìm thấy</div>';
      toMuc();
    });
  };
  const chon = i => { if (!ds[i]) return; const x = ds[i]; dong(); o.chon(x); input.value = o.chuDangChon(); };
  input.addEventListener('focus', () => { input.select(); mo(); });
  input.addEventListener('click', () => { if (!dangMoDs()) mo(); });
  input.addEventListener('input', mo);
  // Rời ô: gõ dở mà không chọn thì trả lại chữ của mục đang chọn; xoá trống thì bỏ chọn.
  input.addEventListener('blur', () => { dong(); if (!input.value.trim() && o.chuDangChon() && o.xoaChon) o.xoaChon(); input.value = o.chuDangChon(); });
  input.addEventListener('keydown', e => {
    if (!dangMoDs()) { if (e.key === 'ArrowDown') { e.preventDefault(); mo(); } return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dong(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (ds.length) { vt = e.key === 'ArrowDown' ? (vt + 1) % ds.length : (vt - 1 + ds.length) % ds.length; toMuc(); } }
    else if (e.key === 'Enter') { e.preventDefault(); chon(vt < 0 ? 0 : vt); }
  });
  list.addEventListener('mousedown', e => e.preventDefault()); // giữ con trỏ ở ô tìm khi bấm vào danh sách hay kéo thanh cuộn
  list.addEventListener('click', e => { const m = e.target.closest('.hhComboItem'); if (m) chon(Number(m.dataset.i)); });
}
const khopTu = (chu, q) => { const h = boDau(chu); return q.split(/\s+/).every(t => h.includes(t)); };

// Mọi ô chọn trong biểu mẫu có hơn 8 mục tự thành ô gõ để tìm. <select> gốc vẫn giữ giá trị nên các hàm lưu phiếu không phải sửa.
const SO_MUC_CAN_TIM = 8;
function nangCapSelect(sel) {
  sel.dataset.oTim = '1';
  const boc = document.createElement('div'); boc.className = 'oCombo';
  const input = document.createElement('input'), list = document.createElement('div');
  input.type = 'text'; list.className = 'hhComboList';
  const nhan = sel.closest('.field') && sel.closest('.field').querySelector('label');
  if (nhan) input.setAttribute('aria-label', nhan.textContent.trim());
  sel.before(boc); boc.append(input, list, sel); sel.classList.add('selAn'); sel.tabIndex = -1;
  const goc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  const chu = () => (goc.get.call(sel) && sel.selectedOptions[0] ? sel.selectedOptions[0].text : '');
  const dongBo = () => { if (document.activeElement !== input || list.style.display !== 'block') input.value = chu(); const dau = sel.options[0]; input.placeholder = dau && !dau.value ? dau.text.replace(/^-+\s*|\s*-+$/g, '') + ', gõ để tìm' : 'Gõ để tìm'; };
  Object.defineProperty(sel, 'value', { configurable: true, get: () => goc.get.call(sel), set: v => { goc.set.call(sel, v); dongBo(); } });
  const dat = v => { sel.value = v; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); };
  ganCombo(input, list, {
    timDs: q => [...sel.options].filter(x => (q ? x.value && khopTu(x.text, q) : true)),
    veMuc: x => `<div class="hhComboItemTen">${thoat(x.text)}</div>`,
    chon: x => dat(x.value), chuDangChon: chu, xoaChon: () => { if ([...sel.options].some(x => !x.value)) dat(''); }
  });
  new MutationObserver(dongBo).observe(sel, { childList: true });
  dongBo();
}
(function theoDoiSelectDai() {
  let hen = null;
  const quet = () => { hen = null; document.querySelectorAll('.formGrid select:not([data-o-tim])').forEach(s => { if (s.options.length > SO_MUC_CAN_TIM) nangCapSelect(s); }); };
  const ob = new MutationObserver(() => { if (!hen) hen = setTimeout(quet, 0); });
  [document.getElementById('modalCard'), document.querySelector('main')].forEach(g => ob.observe(g, { childList: true, subtree: true }));
})();

/* ---------- Tải lại sau khi ghi tiền ---------- */
const VE_LAI_BANG = { XuatBan: () => renderXuatBanTable(), NhapKho: () => renderNhapKhoTable(), SuaChua: () => renderSuaChuaTable(), GiaCong: () => renderGiaCongTable() };
function lamMoiSauTien(cacBang) {
  if (dangMo('congno')) renderCongNo();
  if (dangMo('soquy')) renderSoQuy();
  if (dangMo('baocao') && TN.tuoi) xemTuoiNo();
  return Promise.all([...new Set(cacBang)].map(b => VE_LAI_BANG[b]()));
}
// Lỗi khi ghi tiền. Trả về true nếu coi như đã xong (khoản này máy chủ đã ghi từ lần bấm trước).
function loiGhiTien(err, nut, cacBang) {
  const m = String(err.message || '');
  if (nut) nut.disabled = false;
  if (m.startsWith('DA_GHI_ROI')) { closeModal(); showToast('Đã ghi khoản này từ lần bấm trước, không ghi thêm.'); lamMoiSauTien(cacBang); return; }
  const h = /^(PHIEU_VUA_THAY_DOI|HET_UNG_TRUOC|UNG_TRUOC_DA_DUNG|KHONG_GHI_UNG_TRUOC): ([\s\S]+)$/.exec(m);
  if (h) thongBaoHop('Chưa ghi được', h[2].charAt(0).toUpperCase() + h[2].slice(1)); else showToast('Lỗi: ' + m);
}
// Ngày thu/trả: không để trống, không ở tương lai, không nằm trong kỳ đã khoá.
function loiNgayTien(id) {
  const v = document.getElementById(id).value;
  if (!v) return [{ el: id, msg: 'Chọn ngày' }];
  if (v > todayISO()) return [{ el: id, msg: 'Không ghi ngày sau hôm nay' }];
  if (daKhoaSo(v)) return [{ el: id, msg: 'Ngày này đã khoá sổ' }];
  return [];
}
const hoiUngTruoc = (loaiDT, du, ten) => xacNhan({
  tieuDe: `Còn dư ${vnd(du)}, ghi là tiền ứng trước?`, kieu: 'thuong', nhanDongY: 'Ghi ứng trước', nhanHuy: 'Quay lại sửa',
  noiDung: loaiDT === 'KH' ? `${ten} đưa dư ${vnd(du)}. Số này được giữ lại, lần sau khách mua thì trừ vào phiếu mới, hoặc trả lại cho khách.` : `Mình trả dư cho ${ten} ${vnd(du)}. Số này được giữ lại, lần sau mua hàng thì trừ vào phiếu mới.`
});
const hoiNgaySom = ngayPhieu => xacNhan({ tieuDe: 'Ngày tiền sớm hơn ngày phiếu', kieu: 'canhBao', nhanDongY: 'Đúng ngày này', nhanHuy: 'Quay lại sửa', noiDung: `Phiếu lập ngày ${fmtDate(ngayPhieu)}, ngày tiền đang chọn sớm hơn. Nếu khách đưa tiền trước khi có phiếu thì vẫn ghi được.` });

/* ================= BIỂU MẪU THU NỢ / TRẢ NỢ ================= */
const TN = { mo: null, tuoi: null }; // mo: { loaiDT, dt, no, khoaGui, tuGo, dsDT }
// Gán khoản chuyển khoản chưa khớp: dùng lại biểu mẫu thu nợ, số tiền, ngày, phương thức lấy theo khoản đó.
function moGanKhoan(idKhoan) {
  const r = (STATE.soQuyList || []).find(x => x.IDPhieu === idKhoan);
  if (!r) return;
  moThuNo('KH', '', '', '', r);
}
function moThuNo(loaiDT, khoa, chonPhieu, ptDau, gan) {
  const u = DT_UI[loaiDT];
  TN.mo = { loaiDT, dt: null, no: null, khoaGui: taoKhoaGui(), tuGo: !!gan, dsDT: null, gan: gan || null };
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${gan ? 'Gán khoản chuyển khoản vào phiếu' : u.nut}</h3>
    ${gan ? `<div class="hopGhiChu">${thoat(maCT(gan))}, ${fmtDate(gan.Ngay)}: <b>${vnd(gan.SoTien)}</b><br>${thoat(String(gan.MoTa || '').replace('[Chưa khớp tự động]', '').trim())}</div>` : ''}
    <div class="formGrid">
      <div class="field span2 oCombo"><label for="tnoDT">${u.Ten}</label><input type="text" id="tnoDT" placeholder="Gõ tên hoặc MST"><div class="hhComboList" id="tnoDTList"></div></div>
      <div class="span2" id="tnoTom"></div>
      <div class="field"><label for="tnoNgay">Ngày ${loaiDT === 'KH' ? 'thu' : 'trả'}</label><input type="date" id="tnoNgay" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="field"><label for="tnoPT">Phương thức</label><select id="tnoPT" onchange="doiPTThuNo()">${LUA_CHON_PT}</select></div>
      <div class="field"><label for="tnoSoTien">Số tiền ${loaiDT === 'KH' ? 'khách đưa' : 'trả'}</label><input type="text" inputmode="numeric" class="moneyInput" id="tnoSoTien" placeholder="Gõ số tiền, app tự chia vào phiếu"></div>
      <div class="field"><label for="tnoMoTa">Ghi chú</label><input id="tnoMoTa" placeholder="Không bắt buộc"></div>
    </div>
    <div id="tnoDs"></div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" id="tnoLuu" onclick="luuThuNo()" disabled>${gan ? 'Gán vào phiếu' : 'Lưu ' + u.chungTu}</button></div>
  `);
  const t = TN.mo, input = document.getElementById('tnoDT');
  const nap = () => t.dsDT || (t.dsDT = apiCall('getDoiTuongCongNo', { loaiDT }).then(ds => {
    const co = new Set(ds.map(d => d.khoa)); // khách mới chưa có phiếu nào vẫn đưa tiền cọc được
    return ds.concat((STATE[u.ds] || []).filter(d => !co.has(d[u.ma])).map(d => ({ khoa: d[u.ma], ma: d[u.ma], ten: d[u.tenCot], mst: d.MST || '', conNo: 0, ungTruoc: 0 })));
  }).catch(err => { t.dsDT = null; showToast('Lỗi: ' + err.message); return []; }));
  ganCombo(input, document.getElementById('tnoDTList'), {
    timDs: q => nap().then(ds => (q ? ds.filter(d => khopTu(`${d.ten} ${d.mst} ${d.ma}`, q)) : ds).slice(0, 200)),
    veMuc: d => `<div class="hhComboItemTen">${thoat(d.ten)}</div><div class="hhComboItemSub">${d.mst ? `<span>MST ${thoat(d.mst)}</span>` : ''}<span class="hhComboBadge ${d.conNo > 0 ? 'hhComboTonThap' : ''}">${d.conNo > 0 ? 'Còn nợ ' + vnd(d.conNo) : d.conNo < 0 ? 'Đang dư ' + vnd(-d.conNo) : 'Hết nợ'}</span></div>`,
    chon: d => { t.dt = d; napNoDoiTac(); }, chuDangChon: () => (t.dt ? t.dt.ten : ''), xoaChon: () => { t.dt = null; t.no = null; veThuNo(); }
  });
  document.getElementById('tnoSoTien').addEventListener('input', () => { t.tuGo = true; chiaThuNo(parseSoTien(document.getElementById('tnoSoTien').value)); });
  veThuNo();
  if (gan) { const so = document.getElementById('tnoSoTien'), ngay = document.getElementById('tnoNgay'); so.value = soVN(gan.SoTien); so.readOnly = true; ngay.value = gan.Ngay; }
  if (khoa) { const d = timDoiTac(loaiDT, khoa); t.dt = { khoa, ma: d ? khoa : '', ten: d ? d[u.tenCot] : '' }; input.value = t.dt.ten; return napNoDoiTac(chonPhieu, ptDau); }
  input.focus();
}
function napNoDoiTac(chonPhieu, ptDau) {
  const t = TN.mo, khoa = t.dt.khoa;
  t.no = null; t.tuGo = !!t.gan; document.getElementById('tnoSoTien').value = t.gan ? soVN(t.gan.SoTien) : ''; veThuNo();
  return apiCall('getThongTinNo', { loaiDT: t.loaiDT, khoa }).then(no => {
    if (TN.mo !== t || !t.dt || t.dt.khoa !== khoa || !document.getElementById('tnoDs')) return;
    t.no = no; t.dt.ma = no.ma; t.dt.ten = no.ten; document.getElementById('tnoDT').value = no.ten;
    veThuNo();
    if (t.gan) chiaThuNo(Number(t.gan.SoTien));
    if (ptDau === 'UngTruoc' && no.ungTruoc > 0 && no.phieu.length) { document.getElementById('tnoPT').value = 'UngTruoc'; doiPTThuNo(); }
    else if (chonPhieu) { const i = no.phieu.findIndex(p => p.idPhieu === chonPhieu), o = document.querySelector(`.oThu[data-i="${i}"]`); if (o) { o.value = soVN(no.phieu[i].conNo); suaOThu(); } }
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function veThuNo() {
  const t = TN.mo, u = DT_UI[t.loaiDT], no = t.no, thu = t.loaiDT === 'KH';
  document.getElementById('tnoTom').innerHTML = !t.dt ? '' : !no ? '<p class="muted" style="margin:0;">Đang xem số nợ…</p>' : `<div class="theNo">
      <div><span>${u.no}</span><b>${vnd(Math.max(0, no.phieu.reduce((s, p) => s + p.conNo, 0)))}</b></div>
      <div class="${no.quaHan ? 'qua' : ''}"><span>Quá hạn</span><b>${no.quaHan ? vnd(no.quaHan) : 'Không có'}</b></div>
      <div><span>Tiền ứng trước</span><b>${vnd(no.ungTruoc)}</b></div></div>`;
  const pt = document.getElementById('tnoPT'), cu = pt.value;
  pt.innerHTML = LUA_CHON_PT + (no && no.ungTruoc > 0 && no.phieu.length ? `<option value="UngTruoc">Trừ vào tiền ứng trước (còn ${vnd(no.ungTruoc)})</option>` : '');
  pt.value = t.gan ? t.gan.PhuongThuc : [...pt.options].some(o => o.value === cu) ? cu : 'TienMat';
  pt.disabled = !!t.gan;
  document.getElementById('tnoNgay').disabled = !!t.gan || pt.value === 'UngTruoc';
  document.getElementById('tnoLuu').disabled = !no;
  document.getElementById('tnoDs').innerHTML = !no ? '' : !no.phieu.length
    ? `<div class="hopGhiChu">${thoat(no.ten)} không còn phiếu nợ. ${t.gan ? 'Chọn khách khác.' : 'Số tiền nhập vào sẽ được ghi là tiền ứng trước.'}</div><div class="hangTongTra"><div id="tnoTong"></div></div>`
    : `<div class="hangTongTra" style="margin-bottom:8px;align-items:center;">${no.phieu.length > 8 ? '<input type="text" class="oTimRong" style="max-width:320px;" placeholder="Tìm trong các phiếu còn nợ" data-bang="tnoBang" oninput="locDongBang(this)">' : `<b>${no.phieu.length} phiếu còn nợ</b>`}
        <button type="button" class="btn secondary small" onclick="chiaHetNo()">${u.dong} hết nợ</button></div>
      <div class="tableWrap khungDongTra" id="tnoBang"><table class="itemsTable bangThuNo"><thead><tr><th>Phiếu</th><th>Hạn trả</th><th class="num">Còn nợ</th><th class="num">${u.dong} lần này</th></tr></thead><tbody>
        ${no.phieu.map((p, i) => `<tr><td>${thoat(p.soCT)}<div class="muted">${thoat(p.loai)}, ${fmtDate(p.ngay)}</div></td><td data-label="Hạn trả"><span>${nhanHan(p.han, p.soNgayQua)}</span></td><td class="num" data-label="Còn nợ">${fmtMoney(p.conNo)}</td>
          <td class="num" data-label="${u.dong} lần này"><input type="text" inputmode="numeric" class="moneyInput oThu" data-i="${i}" placeholder="0" aria-label="${u.dong} cho phiếu ${thoat(p.soCT)}" oninput="suaOThu()"></td></tr>`).join('')}
      </tbody></table></div><div class="hangTongTra"><div id="tnoTong"></div></div>`;
  tongThuNo();
}
const dsOThu = () => [...document.querySelectorAll('.oThu')];
const tongOThu = () => dsOThu().reduce((s, o) => s + parseSoTien(o.value), 0);
// Chia tiền vào phiếu đến hạn sớm nhất trước (máy chủ đã xếp sẵn theo hạn).
function chiaThuNo(tien) {
  dsOThu().forEach(o => { const x = Math.min(tien, TN.mo.no.phieu[Number(o.dataset.i)].conNo); o.value = x > 0 ? soVN(x) : ''; tien -= Math.max(0, x); });
  tongThuNo();
}
// Sửa tay từng phiếu: chưa gõ ô Số tiền thì ô đó tự bằng tổng các phiếu.
function suaOThu() {
  if (!TN.mo.tuGo) { const s = tongOThu(); document.getElementById('tnoSoTien').value = s ? soVN(s) : ''; }
  tongThuNo();
}
function chiaHetNo() {
  if (TN.mo.gan) return chiaThuNo(Number(TN.mo.gan.SoTien));
  const t = TN.mo, tong = t.no.phieu.reduce((s, p) => s + p.conNo, 0), so = document.getElementById('tnoPT').value === 'UngTruoc' ? Math.min(tong, t.no.ungTruoc) : tong;
  document.getElementById('tnoSoTien').value = soVN(so); t.tuGo = false; chiaThuNo(so);
}
function doiPTThuNo() {
  const ung = document.getElementById('tnoPT').value === 'UngTruoc';
  document.getElementById('tnoNgay').disabled = ung;
  if (ung) { document.getElementById('tnoNgay').value = todayISO(); chiaHetNo(); } else tongThuNo();
}
function tongThuNo() {
  const o = document.getElementById('tnoTong'); if (!o) return;
  const so = parseSoTien(document.getElementById('tnoSoTien').value), chia = tongOThu(), n = dsOThu().filter(x => parseSoTien(x.value)).length, du = so - chia;
  o.innerHTML = !so && !chia ? '' : `<div class="tongTraSo">Chia cho ${n} phiếu: <b>${fmtMoney(chia)}</b></div>${du > 0 ? `<div class="muted">Còn dư <b>${fmtMoney(du)}</b>${TN.mo.gan ? ', vẫn để là khoản chưa khớp' : document.getElementById('tnoPT').value === 'UngTruoc' ? '' : ', sẽ hỏi ghi ứng trước'}</div>` : du < 0 ? `<div class="muted"><b class="xau">Chia nhiều hơn số tiền ${fmtMoney(-du)}</b></div>` : ''}`;
}
async function luuThuNo() {
  const t = TN.mo, no = t.no; if (!no) return;
  const so = parseSoTien(document.getElementById('tnoSoTien').value), pt = document.getElementById('tnoPT').value, ngay = document.getElementById('tnoNgay').value, ung = pt === 'UngTruoc';
  const loi = ung || t.gan ? [] : loiNgayTien('tnoNgay');
  if (so <= 0) loi.push({ el: 'tnoSoTien', msg: 'Nhập số tiền lớn hơn 0' });
  const phanBo = [], phieu = [];
  dsOThu().forEach(o => {
    const v = parseSoTien(o.value), p = no.phieu[Number(o.dataset.i)]; if (!v) return;
    if (v > p.conNo) loi.push({ el: o, msg: 'Phiếu chỉ còn nợ ' + vnd(p.conNo) });
    phanBo.push({ bang: p.bang, idPhieu: p.idPhieu, soTien: v }); phieu.push(p);
  });
  const du = so - phanBo.reduce((s, x) => s + x.soTien, 0);
  if (so > 0 && du < 0) loi.push({ el: 'tnoSoTien', msg: 'Số chia cho các phiếu đang lớn hơn số tiền này' });
  if (ung && so > no.ungTruoc) loi.push({ el: 'tnoSoTien', msg: 'Tiền ứng trước chỉ còn ' + vnd(no.ungTruoc) });
  else if (ung && du > 0) loi.push({ el: 'tnoSoTien', msg: 'Còn dư ' + vnd(du) + ', chọn thêm phiếu hoặc giảm số tiền' });
  if (t.gan && !phanBo.length) loi.push({ el: 'tnoSoTien', msg: 'Chưa chia cho phiếu nào. Chọn khách còn phiếu nợ.' });
  if (!ung && !t.gan && du > 0 && !no.ma) loi.push({ el: 'tnoSoTien', msg: `Dư ${vnd(du)}. Đối tác này chưa có trong danh mục nên không ghi ứng trước được` });
  if (baoLoiForm(loi)) return;
  const muonNhat = phieu.map(p => p.ngay).sort().pop();
  if (!ung && !t.gan && muonNhat && ngay < muonNhat && !(await hoiNgaySom(muonNhat))) return;
  if (!ung && !t.gan && du > 0 && !(await hoiUngTruoc(t.loaiDT, du, no.ten))) return;
  const nut = document.getElementById('tnoLuu'), cacBang = phanBo.map(x => x.bang); if (!nut || nut.disabled) return; nut.disabled = true;
  apiCall('saveThanhToan', { data: { loaiDT: t.loaiDT, khoa: no.khoa, Ngay: ngay, PhuongThuc: pt, SoTien: so, MoTa: document.getElementById('tnoMoTa').value.trim(), phanBo, choUngTruoc: !t.gan && du > 0, khoaGui: t.khoaGui, ...(t.gan ? { idKhoanGan: t.gan.IDPhieu } : {}) } }).then(r => {
    closeModal();
    if (r.gan) showToast(`Đã gán ${vnd(so - (r.conLai || 0))} vào ${r.soPhieu} phiếu.${r.conLai ? ` Còn ${vnd(r.conLai)} chưa khớp.` : ''}`);
    else if (r.canTru) showToast(`Đã trừ ${vnd(so)} tiền ứng trước vào ${r.soPhieu} phiếu.`);
    else showToast(`Đã ghi ${DT_UI[t.loaiDT].chungTu} ${r.soCT}: ${vnd(so)}.`, { nhan: 'In phiếu', ms: 10000, fn: () => inPhieuVuaGhi(r.idPhieu, ngay) });
    lamMoiSauTien(cacBang);
  }).catch(err => loiGhiTien(err, nut, cacBang));
}
function inPhieuVuaGhi(id, ngay) {
  apiCall('getSoQuyList', { tuNgay: ngay, denNgay: ngay }).then(ds => {
    const co = new Set((STATE.soQuyList || []).map(x => x.IDPhieu)); STATE.soQuyList = (STATE.soQuyList || []).concat(ds.filter(x => !co.has(x.IDPhieu)));
    inPhieuThuChi(id);
  }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ---------- Trả lại tiền ứng trước ---------- */
function moHoanUng(loaiDT, ma) {
  const kh = loaiDT === 'KH';
  apiCall('getThongTinNo', { loaiDT, khoa: ma }).then(no => {
    TN.mo = { loaiDT, no, khoaGui: taoKhoaGui() };
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>${kh ? 'Trả lại tiền ứng trước cho khách' : 'Nhà cung cấp trả lại tiền ứng trước'}</h3>
      <p class="muted">${thoat(no.ten)}. Tiền ứng trước còn <b>${vnd(no.ungTruoc)}</b>.</p>
      <div class="formGrid">
        <div class="field"><label for="hoanNgay">Ngày</label><input type="date" id="hoanNgay" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label for="hoanSoTien">Số tiền</label><input type="text" inputmode="numeric" class="moneyInput" id="hoanSoTien" value="${soVN(no.ungTruoc)}"></div>
        <div class="field"><label for="hoanPT">Phương thức</label><select id="hoanPT">${LUA_CHON_PT}</select></div>
        <div class="field"><label for="hoanMoTa">Ghi chú</label><input id="hoanMoTa" placeholder="Không bắt buộc"></div>
      </div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" id="hoanLuu" onclick="luuHoanUng()">Lưu</button></div>
    `);
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function luuHoanUng() {
  const t = TN.mo, so = parseSoTien(document.getElementById('hoanSoTien').value), loi = loiNgayTien('hoanNgay');
  if (so <= 0) loi.push({ el: 'hoanSoTien', msg: 'Nhập số tiền lớn hơn 0' });
  else if (so > t.no.ungTruoc) loi.push({ el: 'hoanSoTien', msg: 'Chỉ còn ' + vnd(t.no.ungTruoc) });
  if (baoLoiForm(loi)) return;
  const nut = document.getElementById('hoanLuu'); nut.disabled = true;
  apiCall('hoanUngTruoc', { data: { loaiDT: t.loaiDT, khoa: t.no.khoa, SoTien: so, PhuongThuc: document.getElementById('hoanPT').value, Ngay: document.getElementById('hoanNgay').value, MoTa: document.getElementById('hoanMoTa').value.trim(), khoaGui: t.khoaGui } })
    .then(r => { closeModal(); showToast(`Đã ghi ${r.soCT}: trả lại ${vnd(so)} tiền ứng trước.`); lamMoiSauTien([]); }).catch(err => loiGhiTien(err, nut, []));
}

/* ================= KHU THANH TOÁN TRONG CỬA SỔ XEM PHIẾU (bán, nhập, sửa chữa, gia công) ================= */
let _tt = null; // { loai, bang, loaiDT, ma, ten, phieu, conNo, khoaGui, ungTruoc }
const BANG_CUA_PHIEU = { xuat: 'XuatBan', nhap: 'NhapKho', suachua: 'SuaChua', giacong: 'GiaCong' };
function moXemPhieu(loai, idPhieu) {
  if (loai === 'xuat' || loai === 'nhap') viewPhieuNhapXuat(loai, idPhieu); else if (loai === 'suachua') viewPhieuSuaChua(idPhieu); else viewPhieuGiaCong(idPhieu);
}
function veKhuThanhToan(loai, phieu, conNo, nutIn) {
  const gc = loai === 'giacong', loaiDT = loai === 'nhap' || (gc && phieu.Loai !== 'NhanGiaCongChoKhach') ? 'NCC' : 'KH';
  const ma = gc ? phieu.MaDoiTac : loai === 'nhap' ? phieu.MaNCC : phieu.MaKH, thu = loaiDT === 'KH', id = phieu.IDPhieu;
  _tt = { loai, bang: BANG_CUA_PHIEU[loai], loaiDT, ma: timDoiTac(loaiDT, ma) ? ma : '', ten: phieu.TenDoiTac || phieu.TenNCC || phieu.TenKH || '', phieu, conNo: Math.round(conNo), khoaGui: taoKhoaGui(), ungTruoc: 0 };
  const du = -_tt.conNo, no = _tt.conNo > 0, coHoan = du > 0 && (loai === 'xuat' || loai === 'nhap');
  // Thu của khách: bán hàng + kế toán. Trả nhà cung cấp, hoàn tiền, giữ ứng trước: chỉ kế toán (máy chủ cũng chặn).
  _tt.duocXem = thu ? coBanHang() : coTaiChinh();
  const oNgay = `<div class="field"><label for="fNgayTT">Ngày</label><input type="date" id="fNgayTT" value="${todayISO()}" max="${todayISO()}"></div>`;
  const oPT = `<div class="field span2"><label for="fPhuongThucTT">Phương thức</label><select id="fPhuongThucTT" onchange="document.getElementById('fNgayTT').disabled=this.value==='UngTruoc'">${LUA_CHON_PT}</select></div>`;
  const oTien = (nhan, so) => `<div class="field"><label for="fSoTienTT">${nhan}</label><input type="text" inputmode="numeric" class="moneyInput" id="fSoTienTT" placeholder="Số tiền" value="${soVN(so)}"></div>`;
  const chuDu = Number(phieu.TienTraLai) > 0 ? (thu ? 'Phải hoàn cho khách' : 'Nhà cung cấp phải hoàn') : (thu ? 'Đang thu dư của khách' : 'Đang trả dư');
  const dong = '<button class="btn secondary" onclick="closeModal()">Đóng</button>';
  if (!_tt.duocXem) return `<p class="muted">Phần thu, trả tiền của phiếu này do kế toán theo dõi.</p><div class="modalActions">${nutIn}<button class="btn secondary" onclick="closeModal()">Đóng</button></div>`;
  if (du > 0 && !coTaiChinh()) return `<p class="muted dongNo">${chuDu}: <b>${fmtMoney(du)}</b></p><div id="lsTT"></div><div class="hopGhiChu">Phần tiền dư do kế toán hoàn lại hoặc giữ làm ứng trước.</div><div class="modalActions">${nutIn}${dong}</div>`;
  return `<p class="muted dongNo">${du > 0 ? `${chuDu}: <b>${fmtMoney(du)}</b>` : `Còn nợ: <b>${fmtMoney(Math.max(0, _tt.conNo))}</b>`}</p>
    ${no && (loai === 'xuat' || loai === 'nhap') ? `<div id="dongHan" class="dongHan">${veDongHan()}</div>` : ''}
    ${no && thu ? `<div style="text-align:right;margin-bottom:8px;"><button class="btn secondary small" onclick="toggleQR('${id}',${_tt.conNo})">Hiện mã QR chuyển khoản</button></div><div id="qrBox_${id}" style="display:none;text-align:right;"></div>` : ''}
    <div id="lsTT"></div>
    ${no ? `<div class="formGrid">${oTien(thu ? 'Ghi nhận thu tiền từ khách' : 'Ghi nhận trả tiền', _tt.conNo)}${oNgay}${oPT}</div>
      <div class="modalActions">${nutIn}${dong}<button class="btn" id="btnGhiTT" onclick="ghiThanhToanPhieu()">Ghi nhận thanh toán</button></div>`
    : coHoan ? `<div class="formGrid">${oTien(thu ? 'Ghi nhận hoàn tiền cho khách' : 'Ghi nhận nhà cung cấp hoàn tiền', du)}${oNgay}${oPT}</div>
      <div class="modalActions">${nutIn}${dong}${_tt.ma ? '<button class="btn secondary" id="btnGiuUng" onclick="giuLamUngTruoc()">Giữ làm ứng trước</button>' : ''}<button class="btn" id="btnHoanTien" onclick="hoanTienTraUI('${loaiTraCua(loai)}','${id}')">Ghi hoàn tiền</button></div>`
    : `${du > 0 ? `<div class="hopGhiChu">Phiếu này ghi dư ${vnd(du)}. Huỷ lần thanh toán ghi nhầm ở trên rồi ghi lại đúng số, phần dư chọn ghi ứng trước.</div>` : ''}<div class="modalActions">${nutIn}${dong}</div>`}`;
}
// Sau khi cửa sổ hiện: nạp các lần thanh toán và tiền ứng trước của đối tác.
function sauMoKhuThanhToan() {
  if (!_tt.duocXem) return;
  const t = _tt, daThu = Number(t.phieu.DaThu) || Number(t.phieu.DaTra) || Number(t.phieu.TienTraLai);
  if (daThu) apiCall('getLichSuThanhToan', { bang: t.bang, idPhieu: t.phieu.IDPhieu }).then(ds => { if (_tt === t) veLichSuTT(ds); }).catch(() => {});
  if (t.ma && t.conNo > 0) apiCall('getThongTinNo', { loaiDT: t.loaiDT, khoa: t.ma }).then(no => {
    const s = document.getElementById('fPhuongThucTT'); if (_tt !== t || !s || !(no.ungTruoc > 0)) return;
    t.ungTruoc = no.ungTruoc; s.insertAdjacentHTML('beforeend', `<option value="UngTruoc">Trừ vào tiền ứng trước (còn ${vnd(no.ungTruoc)})</option>`);
    s.closest('.field').insertAdjacentHTML('beforeend', `<div class="muted" style="margin-top:4px;">${t.loaiDT === 'KH' ? 'Khách' : 'Mình'} đang ứng trước ${vnd(no.ungTruoc)}, chọn ở đây để trừ.</div>`);
  }).catch(() => {});
}
function veLichSuTT(ds) {
  const o = document.getElementById('lsTT'); if (!o || !ds.length) return;
  const thuan = _tt.loaiDT === 'KH' ? 'Thu' : 'Chi';
  o.innerHTML = `<div class="lsTT"><b>Các lần thanh toán</b><div class="khungLsTT">${ds.map(x => {
    const quy = x.kieu === 'quy', am = quy ? x.loai !== thuan : x.soTien < 0;
    const ten = quy ? `${thoat(x.soCT || x.id)} · ${thoat(phuongThucLabel(x.phuongThuc))}${am ? ' · hoàn tiền' : ''}${x.soDong > 1 ? ' · chung với phiếu khác' : ''}` : am ? 'Giữ làm tiền ứng trước' : 'Trừ vào tiền ứng trước';
    return `<div class="dongLs"><span>${fmtDate(x.ngay)}</span><span>${ten}${x.moTa ? `<small class="muted">${thoat(x.moTa)}</small>` : ''}</span><b>${am ? '−' : ''}${vnd(Math.abs(x.soTien))}</b>${laAdmin() && !(quy && daKhoaSo(x.ngay)) ? `<button type="button" class="iconBtn iconDanger" title="Huỷ lần này" aria-label="Huỷ lần này" onclick="huyLanTT('${x.kieu}','${thoat(x.id)}',${Number(x.soDong) || 1},${Math.abs(x.soTien)})">${ICON_XOA}</button>` : '<span></span>'}</div>`;
  }).join('')}</div></div>`;
}
async function huyLanTT(kieu, id, soDong, soTien) {
  const t = _tt;
  if (!(await xacNhan({ tieuDe: kieu === 'quy' ? 'Huỷ lần thanh toán này?' : 'Huỷ dòng ứng trước này?', kieu: 'nguyHiem', nhanDongY: 'Huỷ lần này', nhanHuy: 'Giữ lại',
    noiDung: kieu === 'canTru' ? `${vnd(soTien)}\n\nTiền ứng trước và số nợ của phiếu trở về như trước khi ghi dòng này.` : soDong > 1 ? `Lần thu trả này chia cho ${soDong} khoản. Huỷ là huỷ cả phiếu thu chi đó, các phiếu còn lại cũng tăng nợ trở lại.` : `${vnd(soTien)}\n\nDòng này bị xoá khỏi Sổ quỹ, số nợ của phiếu tăng lại.` }))) return;
  apiCall(kieu === 'quy' ? 'huyThanhToan' : 'huyCanTru', kieu === 'quy' ? { idPhieu: id } : { id }).then(() => {
    showToast('Đã huỷ.'); closeModal();
    return lamMoiSauTien(soDong > 1 ? (t.loaiDT === 'KH' ? ['XuatBan', 'SuaChua', 'GiaCong'] : ['NhapKho', 'GiaCong']) : [t.bang]).then(() => moXemPhieu(t.loai, t.phieu.IDPhieu));
  }).catch(err => loiGhiTien(err, null, [t.bang]));
}
async function ghiThanhToanPhieu() {
  const t = _tt, so = parseSoTien(document.getElementById('fSoTienTT').value), pt = document.getElementById('fPhuongThucTT').value, ung = pt === 'UngTruoc', ngay = document.getElementById('fNgayTT').value;
  const loi = ung ? [] : loiNgayTien('fNgayTT'), du = so - t.conNo;
  if (so <= 0) loi.push({ el: 'fSoTienTT', msg: 'Nhập số tiền lớn hơn 0' });
  else if (ung && so > Math.min(t.ungTruoc, t.conNo)) loi.push({ el: 'fSoTienTT', msg: 'Tối đa ' + vnd(Math.min(t.ungTruoc, t.conNo)) });
  else if (du > 0 && !t.ma) loi.push({ el: 'fSoTienTT', msg: `Phiếu chỉ còn nợ ${vnd(t.conNo)}. Muốn ghi phần dư là ứng trước thì phiếu phải chọn ${DT_UI[t.loaiDT].ten} trong danh mục` });
  if (baoLoiForm(loi)) return;
  const ngayPhieu = String(t.phieu.Ngay).slice(0, 10);
  if (!ung && ngay < ngayPhieu && !(await hoiNgaySom(ngayPhieu))) return;
  if (du > 0 && !(await hoiUngTruoc(t.loaiDT, du, t.ten))) return;
  const nut = document.getElementById('btnGhiTT'); if (!nut || nut.disabled) return; nut.disabled = true;
  const idPhieu = t.phieu.IDPhieu, chung = { idPhieu, soTien: so, phuongThuc: pt, ngay, khoaGui: t.khoaGui };
  const goi = ung || du > 0 ? apiCall('saveThanhToan', { data: { loaiDT: t.loaiDT, khoa: t.ma, Ngay: ngay, PhuongThuc: pt, SoTien: so, phanBo: [{ bang: t.bang, idPhieu, soTien: Math.min(so, t.conNo) }], choUngTruoc: du > 0, khoaGui: t.khoaGui } })
    : t.loai === 'giacong' ? apiCall('capNhatThanhToanGiaCong', { ...chung, loaiTien: t.loaiDT === 'KH' ? 'DaThu' : 'DaTra' })
    : apiCall({ xuat: 'capNhatDaThuKH', nhap: 'capNhatDaTraNCC', suachua: 'capNhatDaThuSuaChua' }[t.loai], chung);
  goi.then(() => { closeModal(); showToast(ung ? 'Đã trừ vào tiền ứng trước.' : 'Đã ghi nhận thanh toán.'); lamMoiSauTien([t.bang]); }).catch(err => loiGhiTien(err, nut, [t.bang]));
}
function giuLamUngTruoc() {
  const t = _tt, nut = document.getElementById('btnGiuUng'); nut.disabled = true;
  apiCall('chuyenDuVaoUngTruoc', { loai: loaiTraCua(t.loai), idPhieu: t.phieu.IDPhieu, khoaGui: t.khoaGui })
    .then(r => { closeModal(); showToast(`Đã giữ ${vnd(r.soTien)} làm tiền ứng trước của ${t.ten}.`); lamMoiSauTien([t.bang]); }).catch(err => loiGhiTien(err, nut, [t.bang]));
}

/* ---------- Hạn thanh toán của phiếu bán, phiếu nhập ---------- */
function veDongHan() {
  const t = _tt, n = soNgayNoCua(t.loaiDT, t.ma), han = t.phieu.HanThanhToan || congNgay(String(t.phieu.Ngay).slice(0, 10), n);
  return `Hạn thanh toán: <b>${nhanHan(han, soNgayQuaHan(han))}</b> <span class="muted">${t.phieu.HanThanhToan ? 'hạn riêng của phiếu' : `sau ${n} ngày`}</span> <button type="button" class="btn secondary small" onclick="suaHan('${han}')">Đổi hạn</button>`;
}
function suaHan(han) {
  document.getElementById('dongHan').innerHTML = `<div class="field"><label for="fHanMoi">Hạn thanh toán mới</label><input type="date" id="fHanMoi" value="${han}" min="${String(_tt.phieu.Ngay).slice(0, 10)}"></div>
    <button type="button" class="btn small" onclick="luuHan(document.getElementById('fHanMoi').value)">Lưu hạn</button>${_tt.phieu.HanThanhToan ? '<button type="button" class="btn secondary small" onclick="luuHan(\'\')">Về hạn mặc định</button>' : ''}`;
}
function luuHan(han) {
  const t = _tt;
  apiCall('capNhatHanThanhToan', { bang: t.bang, idPhieu: t.phieu.IDPhieu, han }).then(r => {
    const i = (STATE[t.loai === 'xuat' ? 'xuatBanList' : 'nhapKhoList'] || []).findIndex(p => p.IDPhieu === t.phieu.IDPhieu), ds = STATE[t.loai === 'xuat' ? 'xuatBanList' : 'nhapKhoList'];
    if (i >= 0) ds[i] = r.phieu; t.phieu = r.phieu;
    const o = document.getElementById('dongHan'); if (o && _tt === t) o.innerHTML = veDongHan();
    showToast('Đã lưu hạn thanh toán.'); if (dangMo('congno')) renderCongNo();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
// Ô "Hạn thanh toán" trong biểu mẫu phiếu bán / phiếu nhập.
const oHanPhieu = (loaiDT, han, ma) => `<div class="field"><label for="fHanTT">Hạn thanh toán</label><input type="date" id="fHanTT" value="${han || ''}"><div class="muted" id="goiYHan" style="margin-top:4px;">${chuGoiYHan(loaiDT, ma)}</div></div>`;
const chuGoiYHan = (loaiDT, ma) => `Để trống: sau ${soNgayNoCua(loaiDT, ma)} ngày`;
const loiHanPhieu = () => { const h = document.getElementById('fHanTT').value, n = document.getElementById('fNgay').value; return h && n && h < n ? [{ el: 'fHanTT', msg: 'Hạn phải từ ngày phiếu trở đi' }] : []; };

/* ---------- Tình hình nợ của khách khi lập phiếu, cảnh báo vượt hạn mức ---------- */
let _luotNoKhach = 0;
function hienNoKhach(ma) {
  const o = document.getElementById('noKhach'), g = document.getElementById('goiYHan'), luot = ++_luotNoKhach;
  if (g) g.textContent = chuGoiYHan('KH', ma);
  if (!o) return; o.innerHTML = '';
  if (!ma) return;
  apiCall('getThongTinNo', { loaiDT: 'KH', khoa: ma }).then(no => {
    if (luot !== _luotNoKhach || !document.contains(o)) return;
    const phan = [no.dangNo > 0 ? `Đang nợ <b>${vnd(no.dangNo)}</b>` : no.dangNo < 0 ? `Đang dư <b>${vnd(-no.dangNo)}</b>` : 'Không nợ'];
    if (no.quaHan) phan.push(`<b class="xau">quá hạn ${vnd(no.quaHan)}</b> (${no.soPhieuQuaHan} phiếu)`);
    if (no.hanMuc != null) phan.push(`hạn mức ${vnd(no.hanMuc)}`);
    o.innerHTML = phan.join(', ') + '.';
  }).catch(() => {});
}
// Chỉ cảnh báo, không chặn. tang = số nợ tăng thêm nếu lưu. Trả về false khi người dùng muốn quay lại sửa.
async function hoiHanMuc(ma, tang) {
  if (!ma || !(tang > 0)) return true;
  let no; try { no = await apiCall('getThongTinNo', { loaiDT: 'KH', khoa: ma }); } catch (e) { return true; } // không xem được số nợ thì vẫn cho lưu
  const sau = no.dangNo + Math.round(tang);
  if (no.hanMuc == null || sau <= no.hanMuc) return true;
  return xacNhan({ tieuDe: `Vượt hạn mức nợ ${vnd(sau - no.hanMuc)}`, kieu: 'canhBao', nhanDongY: 'Vẫn lưu phiếu', nhanHuy: 'Quay lại sửa',
    noiDung: `${no.ten} có hạn mức nợ ${vnd(no.hanMuc)}.`, danhSach: [no.dangNo < 0 ? `Đang dư: ${vnd(-no.dangNo)}` : `Đang nợ: ${vnd(no.dangNo)}`, `Phiếu này thêm: ${vnd(tang)}`, `Sau khi lưu: ${vnd(sau)}`].concat(no.quaHan ? [`Trong đó đã quá hạn: ${vnd(no.quaHan)} (${no.soPhieuQuaHan} phiếu)`] : []) });
}
const tongDongHang = items => items.reduce((s, it) => { const t = it.SoLuong * it.DonGia; return s + t + tinhTienThueJS(t, it.ThueSuat); }, 0);

/* ================= BÁO CÁO TUỔI NỢ ================= */
const COT_TUOI = [['chuaHan', 'Chưa đến hạn'], ['q30', 'Quá 1–30 ngày'], ['q60', 'Quá 31–60 ngày'], ['q61', 'Quá trên 60 ngày'], ['tong', 'Tổng nợ'], ['ungTruoc', 'Ứng trước']];
const tongTuoi = (ds, k) => ds.reduce((s, x) => s + x[k], 0);
function xemTuoiNo() {
  const loaiDT = document.getElementById('tuoiLoai').value, conHieuLuc = luotMoi('tuoi');
  hienDangTai('tuoiWrap');
  apiCall('getTuoiNo', { loaiDT }).then(d => {
    if (!conHieuLuc()) return;
    TN.tuoi = d; batNutBC(['btnInTuoi', 'btnExcelTuoi'], d.ds.length > 0);
    const qua = tongTuoi(d.ds, 'q30') + tongTuoi(d.ds, 'q60') + tongTuoi(d.ds, 'q61');
    veKpi('tuoiCards', [
      { label: loaiDT === 'KH' ? 'Khách đang nợ' : 'Mình đang nợ', val: fmtMoney(tongTuoi(d.ds, 'tong')), mau: 'blue', phu: d.ds.filter(x => x.tong).length + ' ' + DT_UI[loaiDT].ten },
      { label: 'Chưa đến hạn', val: fmtMoney(tongTuoi(d.ds, 'chuaHan')), mau: 'green' },
      { label: 'Đã quá hạn', val: fmtMoney(qua), mau: 'orange', phu: d.ds.filter(x => x.quaLauNhat > 0).length + ' ' + DT_UI[loaiDT].ten },
      { label: 'Quá trên 60 ngày', val: fmtMoney(tongTuoi(d.ds, 'q61')), mau: 'red' }
    ]);
    const w = document.getElementById('tuoiWrap');
    if (!d.ds.length) { w.innerHTML = trangThaiRong({ bieuTuong: 'tick', tieuDe: 'Không có công nợ', moTa: '' }); return; }
    w.innerHTML = `<table class="bangBC bangTuoi" data-da-lam-dep="1"><thead><tr><th>${DT_UI[loaiDT].Ten}</th>${COT_TUOI.map(([, n]) => `<th class="soCot">${n}</th>`).join('')}<th></th></tr></thead>
      <tbody>${d.ds.map((x, i) => `<tr><td class="dienGiai">${thoat(x.ten)}</td>${COT_TUOI.map(([k]) => `<td class="soCot${x[k] && /^q/.test(k) ? ' xau' : ''}">${tienO(x[k])}</td>`).join('')}<td class="rowActions">${x.phieu.length ? `<button class="btn secondary small" onclick="xemPhieuTuoi(${i})">${x.soPhieu} phiếu</button>` : ''}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Cộng</td>${COT_TUOI.map(([k]) => `<td class="soCot">${soVN(tongTuoi(d.ds, k))}</td>`).join('')}<td></td></tr></tfoot></table>`;
    locDongBang(document.getElementById('tuoiTim'));
  }).catch(err => { if (conHieuLuc()) showToast('Lỗi: ' + err.message); });
}
function xemPhieuTuoi(i) {
  const d = TN.tuoi, x = d.ds[i];
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${thoat(x.ten)}</h3><p class="muted">${x.soPhieu} phiếu còn nợ, tổng ${vnd(x.tong)}${x.ungTruoc ? `, đang ứng trước ${vnd(x.ungTruoc)}` : ''}</p>
    <div class="tableWrap" style="max-height:52vh;"><table class="itemsTable ctPhieu"><thead><tr><th>Phiếu</th><th>Ngày</th><th>Hạn trả</th><th class="num">Còn nợ</th></tr></thead><tbody>
      ${x.phieu.map(p => `<tr><td>${thoat(p.soCT)}<div class="muted">${thoat(p.loai)}</div></td><td data-label="Ngày">${fmtDate(p.ngay)}</td><td data-label="Hạn trả"><span>${nhanHan(p.han, p.soNgayQua)}</span></td><td class="num" data-label="Còn nợ">${fmtMoney(p.conNo)}</td></tr>`).join('')}</tbody></table></div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Đóng</button>${x.khoa ? `<button class="btn" onclick="moThuNo('${d.loai}','${oJS(x.khoa)}')">${DT_UI[d.loai].dong} nợ</button>` : ''}</div>
  `);
}
const tenBaoCaoTuoi = d => `Tuổi nợ ${d.loai === 'KH' ? 'phải thu khách hàng' : 'phải trả nhà cung cấp'}`;
function inTuoiNo() {
  const d = TN.tuoi; if (!d) return;
  chuanBiIn(null, ct => ({
    tieuDe: tenBaoCaoTuoi(d), tenFile: `TuoiNo_${d.loai}_${d.ngay}`, ngang: true,
    ve: () => `${khoiDauCongTy(ct)}
      <div class="tieuDe">Báo cáo ${tenBaoCaoTuoi(d).toLowerCase()}</div>
      <div class="phuDe i">Tính đến ngày ${ngaySo(d.ngay)}</div>
      <table class="bang" style="font-size:11pt"><thead><tr><th style="width:5%">STT</th><th>${DT_UI[d.loai].Ten}</th>${COT_TUOI.map(([, n]) => `<th style="width:12%">${n}</th>`).join('')}</tr></thead>
        <tbody>${d.ds.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${escIn(x.ten)}</td>${COT_TUOI.map(([k]) => `<td class="r">${tienO(x[k])}</td>`).join('')}</tr>`).join('')}
          <tr><td colspan="2" class="r b">Tổng cộng</td>${COT_TUOI.map(([k]) => `<td class="r b">${soVN(tongTuoi(d.ds, k))}</td>`).join('')}</tr></tbody></table>
      <p class="nho i">Đơn vị: đồng. Quá hạn tính từ hạn thanh toán của từng phiếu.</p>
      ${khoiKyTen([{ chuc: 'NGƯỜI LẬP BIỂU' }, { chuc: 'KẾ TOÁN' }, { chuc: 'GIÁM ĐỐC', ghi: '(Ký, họ tên, đóng dấu)', ten: ct.DaiDien }], ngayKyBC(ct))}`
  }));
}
function excelTuoiNo() {
  const d = TN.tuoi; if (!d) return;
  taiExcelBC(`TuoiNo_${d.loai}_${d.ngay}`, 'TuoiNo', [
    [tenBaoCaoTuoi(d)], ['Tính đến ngày ' + ngaySo(d.ngay)], [],
    [DT_UI[d.loai].Ten, 'Phiếu', 'Loại', 'Ngày', 'Hạn trả', 'Số ngày quá hạn', ...COT_TUOI.map(x => x[1])],
    ...d.ds.flatMap(x => [[x.ten, `${x.soPhieu} phiếu`, '', '', '', x.quaLauNhat || '', ...COT_TUOI.map(([k]) => x[k] || '')],
      ...x.phieu.map(p => ['', p.soCT, p.loai, ngaySo(p.ngay), ngaySo(p.han), p.soNgayQua || '', p.soNgayQua ? '' : p.conNo, p.soNgayQua > 0 && p.soNgayQua <= 30 ? p.conNo : '', p.soNgayQua > 30 && p.soNgayQua <= 60 ? p.conNo : '', p.soNgayQua > 60 ? p.conNo : '', p.conNo, ''])]),
    ['Tổng cộng', '', '', '', '', '', ...COT_TUOI.map(([k]) => tongTuoi(d.ds, k))]
  ], [40, 14, 14, 12, 12, 12, 16, 16, 16, 16, 16, 16]);
}

/* ---------- Mức chung ở Cài đặt ---------- */
function dienCauHinhCongNo() {
  apiCall('getCauHinhCongNo').then(c => { STATE.cauHinhCongNo = c; document.getElementById('fNgayNoKH').value = c.SoNgayNoKH; document.getElementById('fNgayNoNCC').value = c.SoNgayNoNCC; }).catch(() => {});
}
function luuCauHinhCongNo() {
  const lay = id => document.getElementById(id).value.trim(), sai = v => !/^\d{1,3}$/.test(v);
  if (baoLoiForm(['fNgayNoKH', 'fNgayNoNCC'].filter(id => sai(lay(id))).map(id => ({ el: id, msg: 'Nhập số ngày từ 0 đến 999' })))) return;
  apiCall('capNhatCauHinhCongNo', { data: { SoNgayNoKH: Number(lay('fNgayNoKH')), SoNgayNoNCC: Number(lay('fNgayNoNCC')) } }).then(c => { STATE.cauHinhCongNo = c; showToast('Đã lưu số ngày nợ mặc định.'); }).catch(err => showToast('Lỗi: ' + err.message));
}

document.getElementById('btnThuNo').addEventListener('click', () => moThuNo('KH'));
document.getElementById('btnTraNo').addEventListener('click', () => moThuNo('NCC'));
document.getElementById('btnXemTuoi').addEventListener('click', xemTuoiNo);
document.getElementById('btnInTuoi').addEventListener('click', inTuoiNo);
document.getElementById('btnExcelTuoi').addEventListener('click', excelTuoiNo);
document.getElementById('tuoiLoai').addEventListener('change', xemTuoiNo);
document.querySelector('.pillTabs[data-nhom="baocao"] [data-pane="tuoino"]').addEventListener('click', () => { if (!TN.tuoi) xemTuoiNo(); });
document.getElementById('btnLuuCongNo').addEventListener('click', luuCauHinhCongNo);
