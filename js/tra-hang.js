/* ================= TRẢ HÀNG (khách trả lại / trả lại nhà cung cấp) =================
   Luôn lập từ phiếu gốc, chỉ nhập số lượng trả. Máy chủ lấy giá, thuế, giá vốn theo dòng gốc, tính lại tồn kho và công nợ. */
const LOAI_TRA_UI = {
  TraBan: { nhan: 'Khách trả', tag: 'warn', nut: 'Khách trả hàng', loaiPhieu: 'xuat', doiTac: 'Khách hàng', dvGoc: 'Đã bán', cot: 'DaThu', ds: 'xuatBanList',
    goiYHD: 'Thường công ty mình lập hoá đơn điều chỉnh giảm cho phần hàng trả. Khách chỉ tự lập hoá đơn trả hàng khi hai bên có thoả thuận.' },
  TraMua: { nhan: 'Trả nhà cung cấp', tag: 'info', nut: 'Trả nhà cung cấp', loaiPhieu: 'nhap', doiTac: 'Nhà cung cấp', dvGoc: 'Đã nhập', cot: 'DaTra', ds: 'nhapKhoList',
    goiYHD: 'Thường nhà cung cấp lập hoá đơn điều chỉnh giảm cho phần hàng trả. Mình chỉ tự lập hoá đơn trả hàng khi hai bên có thoả thuận.' }
};
const loaiTraCua = loaiPhieu => (loaiPhieu === 'nhap' ? 'TraMua' : 'TraBan');
const thieuHDTra = t => !t.SoHD && (t.Loai === 'TraMua' || t.TrangThaiHDGoc === 'DaXuat');
const nhanPhieuGoc = t => t.SoHDGoc ? 'HĐ ' + t.SoHDGoc : (t.SoCTGoc || t.IDPhieuGoc);

function renderTraHangTable() {
  hienDangTai('traHangTableWrap');
  apiCall('getTraHangList').then(list => { STATE.traHangList = list; drawTraHangTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}
function drawTraHangTable() {
  const list = STATE.traHangList || [], nam = todayISO().slice(0, 4), wrap = document.getElementById('traHangTableWrap');
  const namNay = loai => list.filter(t => t.Loai === loai && String(t.Ngay).startsWith(nam));
  const kb = namNay('TraBan'), km = namNay('TraMua'), thieu = list.filter(thieuHDTra);
  veKpi('kpiTraHang', [
    { label: `Khách trả lại năm ${nam} (sau thuế)`, val: fmtMoney(tongTien(kb, t => t.TongTien)), mau: 'orange', phu: kb.length + ' phiếu' },
    { label: `Trả nhà cung cấp năm ${nam} (sau thuế)`, val: fmtMoney(tongTien(km, t => t.TongTien)), mau: 'blue', phu: km.length + ' phiếu' },
    { label: 'Chưa có số hoá đơn', val: thieu.length + ' phiếu', mau: 'gray' }
  ]);
  veChipLoc('locTraHang', list, { TraBan: t => t.Loai === 'TraBan', TraMua: t => t.Loai === 'TraMua', chuaHD: thieuHDTra });
  if (!list.length) { wrap.innerHTML = trangThaiRong({ bieuTuong: 'hop', tieuDe: 'Chưa có phiếu trả hàng nào', moTa: 'Khách trả lại hàng đã mua, hoặc mình trả lại hàng cho nhà cung cấp thì lập ở đây.', nhan: '+ Khách trả hàng', hanhDong: "openChonPhieuTra('TraBan')" }); return; }
  const hien = locDanhSach(list, 'timTraHang', 'locTraHang', t => [t.TenDoiTac || 'Khách lẻ', t.SoCT, t.SoCTGoc, t.IDPhieu, t.IDPhieuGoc, t.SoHD, t.SoHDGoc, t.LyDo].join(' '), (t, loc) => loc === 'chuaHD' ? thieuHDTra(t) : t.Loai === loc);
  if (!hien.length) { wrap.innerHTML = trangThaiKhongKhop('timTraHang', 'locTraHang'); return; }
  wrap.innerHTML = `<table><thead><tr><th>Ngày</th><th>Đối tác</th><th>Loại</th><th>Phiếu gốc</th><th>Tiền hàng trả</th><th>Số hoá đơn</th><th>Lý do</th><th></th></tr></thead><tbody>
    ${hien.map(t => `<tr><td>${oNgayCT(t)}</td><td>${thoat(t.TenDoiTac || 'Khách lẻ')}</td><td><span class="tag ${LOAI_TRA_UI[t.Loai].tag}">${LOAI_TRA_UI[t.Loai].nhan}</span></td>
      <td>${thoat(nhanPhieuGoc(t))}<div class="muted">${fmtDate(t.NgayGoc)}</div></td><td>${fmtMoney(t.TongTien)}</td>
      <td>${t.SoHD ? thoat(t.SoHD) : (thieuHDTra(t) ? '<span class="tag bad">Chưa có</span>' : '—')}</td><td class="muted">${thoat(t.LyDo)}</td>
      <td class="rowActions"><button class="iconBtn iconPrimary" title="Cập nhật hoá đơn" onclick="openHoaDonTra('${t.IDPhieu}')">${ICON_HD}</button><button class="iconBtn" title="In biên bản trả hàng" onclick="inBienBanTraHang('${t.IDPhieu}')">${ICON_IN}</button><button class="iconBtn" title="Xem" onclick="xemTraHang('${t.IDPhieu}')">${ICON_XEM}</button>${daKhoaSo(t.Ngay) ? oKhoaSo() : `<button class="iconBtn iconDanger" title="Xoá" onclick="xoaTraHangUI('${t.IDPhieu}')">${ICON_XOA}</button>`}</td></tr>`).join('')}
  </tbody></table>`;
}

/* ---------- Bước 1: chọn phiếu gốc ---------- */
let _tra = null; // { loai, phieu, items } của form đang mở
let _luotTimTra = 0, _henTimTra = null;
function openChonPhieuTra(loai) {
  const u = LOAI_TRA_UI[loai];
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${u.nut}: chọn phiếu ${loai === 'TraBan' ? 'bán' : 'nhập'} gốc</h3>
    <input type="text" id="timPhieuGoc" class="oTim oTimRong" autocomplete="off" placeholder="Gõ tên ${loai === 'TraBan' ? 'khách' : 'nhà cung cấp'}, số hoá đơn, mã phiếu hoặc ngày..." oninput="timPhieuGocTre('${loai}')">
    <div class="dsChon" id="dsPhieuGoc" role="listbox" aria-label="Phiếu gốc">${khungXam(5)}</div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Đóng</button></div>
  `);
  document.getElementById('timPhieuGoc').focus();
  timPhieuGoc(loai);
}
function timPhieuGocTre(loai) { clearTimeout(_henTimTra); _henTimTra = setTimeout(() => timPhieuGoc(loai), 250); }
function timPhieuGoc(loai) {
  const o = document.getElementById('timPhieuGoc'); if (!o) return;
  const luot = ++_luotTimTra;
  apiCall('timPhieuDeTra', { loai, tuKhoa: o.value }).then(ds => {
    const box = document.getElementById('dsPhieuGoc'); if (!box || luot !== _luotTimTra) return;
    box.innerHTML = ds.length ? ds.map(p => `<button type="button" class="dsMuc" role="option" onclick="openTraHangForm('${loai}','${thoat(p.IDPhieu)}')">
        <b>${thoat(p.ten || (loai === 'TraBan' ? 'Khách lẻ' : 'Chưa ghi nhà cung cấp'))}</b><span>${fmtMoney(p.TongTien)}</span>
        <small>${fmtDate(p.Ngay)} · ${thoat(maCT(p))}${p.soHD ? ' · HĐ ' + thoat(p.soHD) : ''}${Number(p.TienTraLai) ? ' · đã trả một phần' : ''}</small></button>`).join('') + (ds.length === 40 ? '<p class="muted" style="padding:8px 12px;margin:0;">Đang hiện 40 phiếu gần nhất, gõ thêm để tìm phiếu cũ hơn.</p>' : '')
      : '<div class="empty">Không tìm thấy phiếu phù hợp.</div>';
  }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ---------- Bước 2: nhập số lượng trả ---------- */
function openTraHangForm(loai, idPhieu) {
  apiCall('getPhieuDeTra', { loai, idPhieu }).then(res => {
    const u = LOAI_TRA_UI[loai], p = res.phieu;
    _tra = { loai, phieu: p, items: res.items };
    const ten = loai === 'TraBan' ? (p.TenKH || 'Khách lẻ') : (p.TenNCC || 'Chưa ghi nhà cung cấp'), soHD = loai === 'TraBan' ? p.SoHDDT : p.SoHDMuaVao;
    const chuaHD = loai === 'TraBan' && p.TrangThaiHD !== 'DaXuat' && !daKhoaSo(p.Ngay);
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>${u.nut}</h3>
      <p class="muted">${thoat(ten)} · phiếu ${thoat(maCT(p))} ngày ${fmtDate(p.Ngay)}${soHD ? ' · HĐ ' + thoat(soHD) : ''}</p>
      ${chuaHD ? '<div class="hopGhiChu" style="margin:0 0 12px;">Phiếu này chưa xuất hoá đơn. Nếu chỉ lập sai số lượng thì sửa thẳng phiếu bán; khách trả hàng thật mới lập phiếu trả.</div>' : ''}
      <div class="tableWrap khungDongTra"><table class="itemsTable bangTra"><thead><tr><th>Hàng hoá, dịch vụ</th><th class="num">${u.dvGoc}</th><th class="num">Còn trả được</th><th class="num">Số lượng trả</th><th class="num">Thành tiền</th></tr></thead><tbody>
        ${res.items.map((it, i) => `<tr><td>${thoat(it.TenHH)}</td><td class="num" data-label="${u.dvGoc}">${fmtSoLuong(it.SoLuong)} ${thoat(it.DVT)}</td><td class="num" data-label="Còn trả được">${fmtSoLuong(it.ConTraDuoc)}</td>
          <td class="num" data-label="Số lượng trả">${it.ConTraDuoc > 0 ? `<input type="number" inputmode="decimal" class="oSLTra" data-i="${i}" min="0" max="${it.ConTraDuoc}" step="any" value="" placeholder="0" aria-label="Số lượng trả ${thoat(it.TenHH)}" oninput="tinhTienTra()">` : '<span class="muted">Đã trả hết</span>'}</td>
          <td class="num" data-label="Thành tiền" id="tienTra${i}">0 đ</td></tr>`).join('')}
      </tbody></table></div>
      <div class="hangTongTra"><button type="button" class="btn secondary small" onclick="traToanBo()">Trả toàn bộ</button><div id="tongTra"></div></div>
      <div class="formGrid">
        <div class="field"><label for="fNgayTra">Ngày trả</label><input type="date" id="fNgayTra" value="${todayISO()}" min="${thoat(String(p.Ngay).slice(0, 10))}"></div>
        <div class="field"><label for="fLyDoTra">Lý do</label><input id="fLyDoTra" placeholder="VD: Hàng lỗi, giao sai mẫu"></div>
        <div class="field"><label for="fSoHDTra">Số hoá đơn của lần trả này</label><input id="fSoHDTra" placeholder="Chưa có thì để trống, bổ sung sau"></div>
        <div class="field"><label for="fKyHieuTra">Ký hiệu hoá đơn</label><input id="fKyHieuTra" placeholder="VD: 1C26TAB"></div>
      </div>
      <p class="muted">${u.goiYHD} Có số hoá đơn ở đây thì lúc nhập bảng kê app không tính hoá đơn đó thêm lần nữa.</p>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" id="btnLuuTra" onclick="luuTraHang()">Lưu phiếu trả hàng</button></div>
    `);
    tinhTienTra();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
// Cùng công thức với máy chủ: trả nốt phần còn lại thì lấy đúng phần tiền còn lại của dòng.
function tienDongTra(it, sl) {
  const t = it._tra || {}, goc = Number(it.SoLuong) || 0;
  if (!(sl > 0) || !goc) return 0;
  if (Math.abs(sl - it.ConTraDuoc) < 1e-9) return (Number(it.ThanhTien) || 0) - (Number(t.tt) || 0) + (Number(it.TienThue) || 0) - (Number(t.thue) || 0);
  return (Number(it.ThanhTien) || 0) * sl / goc + Math.round((Number(it.TienThue) || 0) * sl / goc);
}
const conNoPhieu = (loai, p) => (Number(p.TongTien) || 0) - (Number(p.TienTraLai) || 0) - (Number(p[LOAI_TRA_UI[loai].cot]) || 0);
function tinhTienTra() {
  let tong = 0;
  document.querySelectorAll('.oSLTra').forEach(o => { const i = Number(o.dataset.i), t = tienDongTra(_tra.items[i], Number(o.value) || 0); tong += t; document.getElementById('tienTra' + i).innerHTML = fmtMoney(Math.round(t)); });
  const sau = Math.round(conNoPhieu(_tra.loai, _tra.phieu) - tong), khach = _tra.loai === 'TraBan';
  const ketQua = !tong ? '' : sau > 0 ? `${khach ? 'Khách còn nợ' : 'Mình còn nợ'} phiếu này: <b>${fmtMoney(sau)}</b>` : sau < 0 ? `${khach ? 'Phải hoàn cho khách' : 'Nhà cung cấp phải hoàn'}: <b>${fmtMoney(-sau)}</b>` : 'Phiếu gốc hết nợ.';
  document.getElementById('tongTra').innerHTML = `<div class="tongTraSo">Tiền hàng trả (cả thuế): <b>${fmtMoney(Math.round(tong))}</b></div><div class="muted">${ketQua}</div>`;
}
function traToanBo() { document.querySelectorAll('.oSLTra').forEach(o => { o.value = _tra.items[Number(o.dataset.i)].ConTraDuoc; }); tinhTienTra(); }
function luuTraHang() {
  const loi = [], items = [];
  document.querySelectorAll('.oSLTra').forEach(o => {
    const it = _tra.items[Number(o.dataset.i)], sl = Number(o.value) || 0;
    if (sl < 0 || o.validity.badInput) loi.push({ el: o, msg: 'Số lượng không hợp lệ' });
    else if (sl > it.ConTraDuoc + 1e-9) loi.push({ el: o, msg: `Chỉ còn trả được ${fmtSoLuong(it.ConTraDuoc)}` });
    else if (sl) items.push({ IDCT: it.ID, SoLuong: sl });
  });
  const ngay = document.getElementById('fNgayTra').value;
  if (!ngay) loi.push({ el: 'fNgayTra', msg: 'Chọn ngày trả' });
  else if (ngay < String(_tra.phieu.Ngay).slice(0, 10)) loi.push({ el: 'fNgayTra', msg: 'Ngày trả phải từ ngày của phiếu gốc trở đi' });
  if (!items.length && !loi.length) { const o = document.querySelector('.oSLTra'); if (o) loi.push({ el: o, msg: 'Nhập số lượng trả' }); else { showToast('Phiếu này đã trả hết hàng.'); return; } }
  if (baoLoiForm(loi)) return;
  const nut = document.getElementById('btnLuuTra'), loai = _tra.loai; nut.disabled = true;
  apiCall('saveTraHang', { data: { Loai: loai, IDPhieuGoc: _tra.phieu.IDPhieu, Ngay: ngay, LyDo: document.getElementById('fLyDoTra').value, SoHD: document.getElementById('fSoHDTra').value, KyHieuHD: document.getElementById('fKyHieuTra').value, items } }).then(res => {
    closeModal();
    capNhatPhieuGoc(loai, res.phieuGoc); mergeTonKhoVaoState(res.tonKhoCapNhat);
    const du = conNoPhieu(loai, res.phieuGoc) < -0.5;
    showToast('Đã lưu phiếu trả hàng.' + (du ? (loai === 'TraBan' ? ' Còn phải hoàn tiền cho khách.' : ' Nhà cung cấp còn phải hoàn tiền.') : ''),
      du ? { nhan: 'Ghi hoàn tiền', ms: 12000, fn: () => viewPhieuNhapXuat(LOAI_TRA_UI[loai].loaiPhieu, res.phieuGoc.IDPhieu) } : undefined);
    if (document.getElementById('view-trahang').classList.contains('active')) { renderTraHangTable(); setTimeout(() => nhayDong(res.idPhieu), 500); } else veLaiDanhSachGoc(loai);
  }).catch(err => { nut.disabled = false; showToast('Lỗi: ' + err.message); });
}
function capNhatPhieuGoc(loai, phieu) {
  const ds = STATE[LOAI_TRA_UI[loai].ds]; if (!ds || !phieu || !phieu.IDPhieu) return;
  const i = ds.findIndex(p => p.IDPhieu === phieu.IDPhieu);
  if (i >= 0) ds[i] = phieu; else ds.push(phieu);
}
function veLaiDanhSachGoc(loai) { if (loai === 'TraBan') drawXuatBanTable(); else drawNhapKhoTable(); }

/* ---------- Xem, xoá, số hoá đơn, hoàn tiền ---------- */
const timTraHang = id => (STATE.traHangList || []).find(t => t.IDPhieu === id);
function xemTraHang(id) {
  const t = timTraHang(id); if (!t) return;
  apiCall('getTraHangDetail', { idPhieu: id }).then(res => {
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Phiếu trả hàng ${thoat(maCT(t))}</h3>
      <p class="muted">${LOAI_TRA_UI[t.Loai].nhan} · ${thoat(t.TenDoiTac || 'Khách lẻ')} · ngày ${fmtDate(t.Ngay)} · phiếu gốc ${thoat(t.SoCTGoc || t.IDPhieuGoc)}${t.SoHDGoc ? ' (HĐ ' + thoat(t.SoHDGoc) + ')' : ''}</p>
      ${t.LyDo ? `<p>Lý do: ${thoat(t.LyDo)}</p>` : ''}
      <div class="tableWrap"><table class="itemsTable ctPhieu"><thead><tr><th>Hàng hoá/dịch vụ</th><th class="num">SL trả</th><th>ĐVT</th><th class="num">Đơn giá</th><th class="num">Thuế</th><th class="num">Thành tiền</th></tr></thead>
      <tbody>${res.items.map(it => `<tr><td>${thoat(it.TenHH)}</td><td class="num" data-label="SL trả">${fmtSoLuong(it.SoLuong)}</td><td data-label="ĐVT">${thoat(it.DVT)}</td><td class="num" data-label="Đơn giá">${fmtMoney(it.DonGia)}</td><td class="num" data-label="Thuế">${thueSuatLabel(it.ThueSuat || '0')}</td><td class="num" data-label="Thành tiền">${fmtMoney(it.ThanhTienSauThue)}</td></tr>`).join('')}</tbody></table></div>
      <div class="grandTotal" style="text-align:right;">Tổng tiền hàng trả: ${fmtMoney(t.TongTien)}</div>
      <div class="modalActions"><button class="btn secondary" onclick="inBienBanTraHang('${thoat(id)}')">${ICON_IN} In biên bản</button><button class="btn secondary" onclick="closeModal()">Đóng</button></div>
    `);
  }).catch(err => showToast('Lỗi: ' + err.message));
}
async function xoaTraHangUI(id) {
  const t = timTraHang(id); if (!t) return;
  if (!(await xacNhan({ tieuDe: 'Xoá phiếu trả hàng?', kieu: 'nguyHiem', nhanDongY: 'Xoá phiếu',
    noiDung: `${fmtDate(t.Ngay)} — ${t.TenDoiTac || 'Khách lẻ'} — ${vnd(t.TongTien)}\n\nTồn kho và công nợ của phiếu gốc trở về như trước khi trả hàng. Phiếu đã xoá không khôi phục được.` }))) return;
  apiCall('xoaTraHang', { idPhieu: id }).then(res => { capNhatPhieuGoc(res.loai, res.phieuGoc); mergeTonKhoVaoState(res.tonKhoCapNhat); showToast('Đã xoá phiếu trả hàng.'); renderTraHangTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}
function openHoaDonTra(id) {
  const t = timTraHang(id); if (!t) return;
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Số hoá đơn của phiếu trả hàng</h3>
    <p class="muted">${LOAI_TRA_UI[t.Loai].goiYHD}</p>
    <div class="formGrid"><div class="field"><label for="fSoHDTra">Số hoá đơn</label><input id="fSoHDTra" value="${thoat(t.SoHD)}"></div><div class="field"><label for="fKyHieuTra">Ký hiệu hoá đơn</label><input id="fKyHieuTra" value="${thoat(t.KyHieuHD)}" placeholder="VD: 1C26TAB"></div></div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuHoaDonTra('${thoat(id)}')">Lưu</button></div>
  `);
}
function luuHoaDonTra(id) {
  apiCall('capNhatHoaDonTraHang', { idPhieu: id, soHD: document.getElementById('fSoHDTra').value, kyHieuHD: document.getElementById('fKyHieuTra').value })
    .then(() => { closeModal(); showToast('Đã cập nhật số hoá đơn.'); renderTraHangTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}
function hoanTienTraUI(loai, idPhieu) {
  const soTien = parseSoTien(document.getElementById('fSoTienTT').value);
  if (baoLoiForm(soTien <= 0 ? [{ el: 'fSoTienTT', msg: 'Nhập số tiền lớn hơn 0' }] : [])) return;
  if (baoLoiForm(loiNgayTien('fNgayTT'))) return;
  const nut = document.getElementById('btnHoanTien'), bang = [_tt.bang]; nut.disabled = true;
  apiCall('hoanTienTraHang', { loai, idPhieu, soTien, phuongThuc: document.getElementById('fPhuongThucTT').value, ngay: document.getElementById('fNgayTT').value, khoaGui: _tt.khoaGui }).then(res => {
    closeModal(); showToast('Đã ghi khoản hoàn tiền vào Sổ quỹ.');
    capNhatPhieuGoc(loai, res.phieuGoc); lamMoiSauTien(bang);
  }).catch(err => loiGhiTien(err, nut, bang));
}

document.getElementById('btnKhachTra').addEventListener('click', () => openChonPhieuTra('TraBan'));
document.getElementById('btnTraNCC').addEventListener('click', () => openChonPhieuTra('TraMua'));
document.getElementById('timTraHang').addEventListener('input', drawTraHangTable);
document.getElementById('locTraHang').addEventListener('change', drawTraHangTable);
