/* ================= NHẬP KHO ================= */
const STATE_DA_TAI_HET = {}; // đánh dấu tab nào đã bấm "Xem toàn bộ lịch sử" rồi (khỏi giới hạn lại)
const GIOI_HAN_MAC_DINH = 200; // tải 200 giao dịch gần đây nhất theo mặc định, đủ dùng đa số ngày làm việc

function renderNhapKhoTable() {
  hienDangTai('nhapTableWrap');
  return apiCall('getNhapKhoList', { gioiHan: STATE_DA_TAI_HET.nhap ? null : GIOI_HAN_MAC_DINH }).then(list => {
    STATE.nhapKhoList = list.sort((a, b) => (b.Timestamp || '').localeCompare(a.Timestamp || ''));
    drawNhapKhoTable();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function xemToanBoLichSu(loai) {
  STATE_DA_TAI_HET[loai] = true;
  showToast('Đang tải toàn bộ lịch sử...');
  ({ nhap: renderNhapKhoTable, xuat: renderXuatBanTable, suachua: renderSuaChuaTable, giacong: renderGiaCongTable })[loai]();
}
// Thẻ số liệu đầu trang Nhập kho. "Còn phải trả" chính xác vì danh sách luôn kèm mọi phiếu còn nợ dù cũ.
function veKpiNhap() {
  const list = STATE.nhapKhoList || [];
  const thangNay = list.filter(n => laThangNay(n.Ngay));
  const conNo = list.filter(n => conNoNhap(n) > 0);
  veKpi('kpiNhap', [
    { label: 'Nhập kho tháng này (sau thuế)', val: fmtMoney(tongTien(thangNay, n => n.TongTien)), mau: 'blue', phu: thangNay.length + ' phiếu' },
    { label: 'Còn phải trả nhà cung cấp', val: fmtMoney(tongTien(conNo, conNoNhap)), mau: 'orange', phu: conNo.length + ' phiếu' },
    { label: 'Đã trả tháng này', val: fmtMoney(tongTien(thangNay, n => n.DaTra)), mau: 'green' },
    { label: 'Chưa có số HĐ mua vào', val: list.filter(n => !n.SoHDMuaVao).length + ' phiếu', mau: 'gray' }
  ]);
}
function locDanhSach(list, oTim, oLoc, fnChu, fnLoc) {
  const q = boDau(document.getElementById(oTim).value.trim());
  const loc = document.getElementById(oLoc).value;
  return list.filter(x => (!q || boDau(fnChu(x)).includes(q)) && (!loc || fnLoc(x, loc)));
}
function drawNhapKhoTable() {
    veKpiNhap();
    const wrap = document.getElementById('nhapTableWrap');
    veChipLoc('locNhap', STATE.nhapKhoList, { conNo: n => conNoNhap(n) > 0, chuaHD: n => !n.SoHDMuaVao });
    if (STATE.nhapKhoList.length === 0) { wrap.innerHTML = trangThaiRong({ bieuTuong: 'hop', tieuDe: 'Chưa có phiếu nhập kho nào', moTa: 'Nhập kho khi mua hàng về — tồn kho và giá vốn bình quân tự cập nhật.', nhan: '+ Tạo phiếu nhập', hanhDong: "document.getElementById('btnAddNhap').click()" }); return; }
    const hienThi = locDanhSach(STATE.nhapKhoList, 'timNhap', 'locNhap', n => [n.TenNCC, n.SoHDMuaVao, n.SoCT, n.IDPhieu, n.GhiChu].join(' '),
      (n, loc) => loc === 'conNo' ? conNoNhap(n) > 0 : !n.SoHDMuaVao);
    if (hienThi.length === 0) { wrap.innerHTML = trangThaiKhongKhop('timNhap', 'locNhap'); return; }
    const goiYXemThem = !STATE_DA_TAI_HET.nhap ? `<p class="muted" style="margin:8px 0;">Đang hiện ${STATE.nhapKhoList.length} phiếu gần đây (+ các phiếu còn nợ dù cũ). <a href="#" onclick="xemToanBoLichSu('nhap');return false;">Xem toàn bộ lịch sử</a></p>` : '';
    wrap.innerHTML = `${goiYXemThem}<table><thead><tr><th>Ngày</th><th>Nhà cung cấp</th><th>Số HĐ mua vào</th><th>Tổng thanh toán</th><th>Đã trả</th><th>Còn nợ</th><th>Người tạo</th><th></th></tr></thead><tbody>
      ${hienThi.map(n => { return `<tr>
        <td>${oNgayCT(n)}</td><td>${thoat(n.TenNCC || '—')}${nhanTraLai(n)}</td><td>${thoat(n.SoHDMuaVao || '—')}</td>
        <td>${fmtMoney(n.TongTien)}</td><td>${fmtMoney(n.DaTra)}</td>
        <td>${oConNo(conNoNhap(n), n, 'Đã trả đủ')}</td>
        <td class="muted">${thoat(n.NguoiTao || '')}</td>
        <td class="rowActions"><button class="iconBtn" title="In phiếu nhập kho" onclick="inPhieuNhapKho('${n.IDPhieu}')">${ICON_IN}</button><button class="iconBtn" title="Xem" onclick="viewPhieuNhapXuat('nhap','${n.IDPhieu}')">${ICON_XEM}</button>${daKhoaSo(n.Ngay) ? '' : `<button class="iconBtn" title="Sửa phiếu" onclick="openSuaPhieuNhapForm('${n.IDPhieu}')">${ICON_SUA}</button>`}${daKhoaSo(n.Ngay) ? oKhoaSo() : `<button class="iconBtn iconDanger" title="Xoá" onclick="xoaPhieuUI('nhap','${n.IDPhieu}')">${ICON_XOA}</button>`}</td>
      </tr>`; }).join('')}
    </tbody></table>`;
}
document.getElementById('btnAddNhap').addEventListener('click', openPhieuNhapForm);

// Một biểu mẫu cho cả tạo mới và sửa phiếu nhập.
function openPhieuNhapForm() { veFormPhieuNhap(); }
function openSuaPhieuNhapForm(idPhieu) {
  const phieu = STATE.nhapKhoList.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  apiCall('getNhapKhoDetail', { idPhieu }).then(res => veFormPhieuNhap(phieu, res.items || [])).catch(err => showToast('Lỗi: ' + err.message));
}
function veFormPhieuNhap(phieu, items) {
  const p = phieu || {};
  const doiTacOptions = STATE.nhaCungCapList.map(d => `<option value="${d.MaNCC}" data-ten="${thoat(d.TenNCC)}" ${d.MaNCC === p.MaNCC ? 'selected' : ''}>${thoat(d.TenNCC)}</option>`).join('');
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${phieu ? 'Sửa phiếu nhập kho ' + thoat(maCT(phieu)) : 'Tạo phiếu nhập kho'}</h3>
    ${phieu ? `<p class="muted">Sửa xong, tồn kho và giá vốn bình quân tính lại. Số tiền đã trả nhà cung cấp giữ nguyên.</p>` : ''}
    <div class="formGrid">
      <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${p.Ngay || todayISO()}"></div>
      <div class="field"><label>Nhà cung cấp</label><select id="fDoiTac" onchange="document.getElementById('goiYHan').textContent=chuGoiYHan('NCC',this.value)"><option value="">-- Chọn hoặc để trống --</option>${doiTacOptions}</select></div>
      <div class="field"><label>Số hoá đơn mua vào (đầu vào)</label><input id="fSoHD" value="${thoat(p.SoHDMuaVao || '')}" placeholder="Số hoá đơn từ nhà cung cấp"></div>
      ${phieu ? oHanPhieu('NCC', phieu.HanThanhToan, phieu.MaNCC) : oHanPhieu('NCC')}
      <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu" value="${thoat(p.GhiChu || '')}"></div>
    </div>
    <div id="nhapItemsContainer"></div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" id="btnLuuNhap" onclick="luuMotLan(${phieu ? `() => submitPhieuNhap('${phieu.IDPhieu}')` : 'submitPhieuNhap'})">${phieu ? 'Lưu thay đổi' : 'Lưu phiếu'}</button></div>
  `);
  renderItemsTableInto('nhapItemsContainer', 'gia_von');
  if (items && items.length) items.forEach(it => addItemRowInto('nhapItemsContainer', 'gia_von', it));
  else addItemRowInto('nhapItemsContainer', 'gia_von');
  recalcGrandTotalGeneric('nhapItemsContainer');
}
// Sửa phiếu nhập: máy chủ hỏi lại khi số hoá đơn trùng phiếu khác, hoặc khi giảm số lượng hàng đã xuất làm âm kho.
function guiSuaPhieuNhap(idPhieu, data) {
  return apiCall('suaPhieuNhap', { idPhieu, data }).then(res => {
    closeModal(); showToast('Đã lưu thay đổi phiếu nhập.');
    const i = STATE.nhapKhoList.findIndex(p => p.IDPhieu === idPhieu);
    if (i >= 0) STATE.nhapKhoList[i] = res.phieu;
    mergeTonKhoVaoState(res.tonKhoCapNhat);
    drawNhapKhoTable(); drawHangHoaTable(); nhayDong(idPhieu);
  }).catch(async err => {
    const msg = String(err.message || ''), h = /^(HOA_DON_DA_NHAP|TON_KHO_SE_AM): ([\s\S]+)$/.exec(msg);
    if (!h) { showToast('Lỗi: ' + msg.replace(/^(PHIEU_CO_TRA_HANG|PHIEU_DA_THU_CHI|DA_KHOA_SO):\s*/, '')); return; }
    const am = h[1] === 'TON_KHO_SE_AM';
    if (await xacNhan({ tieuDe: am ? 'Sửa như vậy sẽ làm âm kho' : 'Số hoá đơn này đã có phiếu nhập', noiDung: h[2] + (am ? '\n\nChỉ lưu khi chắc phiếu nhập cũ ghi sai số lượng.' : '\n\nChỉ lưu tiếp khi chắc chắn đây là hoá đơn KHÁC.'), kieu: 'canhBao', nhanDongY: 'Vẫn lưu', nhanHuy: 'Không lưu' })) {
      return guiSuaPhieuNhap(idPhieu, { ...data, [am ? 'choPhepTonKhoAm' : 'choPhepTrungSoHD']: true });
    }
  });
}
async function submitPhieuNhap(idSua) {
  if (typeof idSua !== 'string') idSua = '';
  const loi = loiDongHang('nhapItemsContainer');
  if (!document.getElementById('fNgay').value) loi.unshift({ el: 'fNgay', msg: 'Chọn ngày lập phiếu' });
  loi.unshift(...loiHanPhieu());
  if (baoLoiForm(loi)) return;
  const items = readItemsFrom('nhapItemsContainer');
  if (!(await xacNhanDonGiaKhong(items))) return;
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const data = {
    Ngay: document.getElementById('fNgay').value, GhiChu: document.getElementById('fGhiChuPhieu').value,
    MaNCC: doiTacSel.value, TenNCC: doiTacOpt ? doiTacOpt.dataset.ten : '',
    SoHDMuaVao: document.getElementById('fSoHD').value, HanThanhToan: document.getElementById('fHanTT').value, items
  };
  if (!idSua) return guiPhieuNhap(data);
  const cu = STATE.nhapKhoList.find(p => p.IDPhieu === idSua) || {}, tongMoi = tongDongHang(items), daTra = Number(cu.DaTra) || 0;
  if (daTra > tongMoi + 1 && !(await xacNhan({ tieuDe: 'Số đã trả lớn hơn tổng tiền mới', kieu: 'canhBao', nhanDongY: 'Vẫn lưu', nhanHuy: 'Quay lại sửa',
    noiDung: `Phiếu này đã trả ${vnd(daTra)}, sửa xong tổng tiền chỉ còn ${vnd(tongMoi)}. Phần dư ${vnd(daTra - tongMoi)} sẽ hiện ở mục cần hoàn.` }))) return;
  return guiSuaPhieuNhap(idSua, data);
}
function guiPhieuNhap(data) {
  return apiCall('saveNhapKho', { data }).then(res => {
    closeModal(); showToast(`Đã lưu phiếu nhập kho ${res && res.phieu ? maCT(res.phieu) : ''}.`, thamSoHoanTac('nhap', res && res.phieu ? res.phieu.IDPhieu : res && res.idPhieu));
    // Gộp thẳng phiếu + tồn kho mới vào STATE và vẽ lại — khỏi phải gọi mạng lại 2 lần (getNhapKhoList + getHangHoaList).
    if (res && res.phieu) {
      STATE.nhapKhoList.unshift(res.phieu);
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawNhapKhoTable();
      drawHangHoaTable();
      nhayDong(res.phieu.IDPhieu);
    } else {
      renderNhapKhoTable(); renderHangHoaTable();
    }
  }).catch(async err => {
    // Số HĐ mua vào đã có phiếu nhập của cùng nhà cung cấp (VD đã nhập từ bảng kê) -> hỏi trước, tránh cộng tồn 2 lần
    const msg = String(err.message || '');
    if (msg.startsWith('HOA_DON_DA_NHAP')) {
      const lyDo = msg.replace(/^HOA_DON_DA_NHAP:\s*/, '');
      if (await xacNhan({ tieuDe: 'Số hoá đơn này đã có phiếu nhập', noiDung: lyDo + '\n\nChỉ lưu tiếp khi chắc chắn đây là hoá đơn KHÁC (ví dụ khác ký hiệu). Nếu không, tồn kho sẽ bị cộng 2 lần.', kieu: 'canhBao', nhanDongY: 'Đây là hoá đơn khác — vẫn lưu', nhanHuy: 'Không lưu' })) {
        return guiPhieuNhap({ ...data, choPhepTrungSoHD: true });
      }
      return;
    }
    showToast('Lỗi: ' + msg);
  });
}

/* ================= XUẤT BÁN ================= */
function renderXuatBanTable() {
  hienDangTai('xuatTableWrap');
  return apiCall('getXuatBanList', { gioiHan: STATE_DA_TAI_HET.xuat ? null : GIOI_HAN_MAC_DINH }).then(list => {
    STATE.xuatBanList = list.sort((a, b) => (b.Timestamp || '').localeCompare(a.Timestamp || ''));
    drawXuatBanTable();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
// Thẻ số liệu đầu trang Bán hàng. "Còn phải thu" và "Chưa xuất HĐ" chính xác vì danh sách luôn kèm mọi phiếu
// còn nợ / chưa xuất HĐ dù cũ.
function veKpiXuat() {
  const list = STATE.xuatBanList || [];
  const thangNay = list.filter(x => laThangNay(x.Ngay));
  const conNo = list.filter(x => conNoXuat(x) > 0);
  const chuaHD = list.filter(chuaXuatHD);
  veKpi('kpiXuat', [
    { label: 'Bán hàng tháng này (sau thuế)', val: fmtMoney(tongTien(thangNay, x => x.TongTien)), mau: 'blue', phu: thangNay.length + ' phiếu' },
    { label: 'Chưa xuất hoá đơn', val: fmtMoney(tongTien(chuaHD, x => (Number(x.TongTien) || 0) - (Number(x.TienTraLai) || 0))), mau: 'navy', phu: chuaHD.length + ' phiếu' },
    { label: 'Khách còn nợ', val: fmtMoney(tongTien(conNo, conNoXuat)), mau: 'orange', phu: conNo.length + ' phiếu' },
    { label: 'Đã thu tháng này', val: fmtMoney(tongTien(thangNay, x => x.DaThu)), mau: 'green' }
  ]);
}
function drawXuatBanTable() {
    veKpiXuat();
    const wrap = document.getElementById('xuatTableWrap');
    veChipLoc('locXuat', STATE.xuatBanList, { conNo: x => conNoXuat(x) > 0, chuaHD: chuaXuatHD });
    if (STATE.xuatBanList.length === 0) { wrap.innerHTML = trangThaiRong({ bieuTuong: 'giay', tieuDe: 'Chưa có phiếu bán hàng nào', moTa: 'Lập phiếu xuất bán hoặc chốt từ một báo giá — tồn kho tự trừ.', nhan: '+ Tạo phiếu xuất', hanhDong: "document.getElementById('btnAddXuat').click()" }); return; }
    const hienThi = locDanhSach(STATE.xuatBanList, 'timXuat', 'locXuat', x => [x.TenKH || 'Khách lẻ', x.SoHDDT, x.SoCT, x.IDPhieu, x.MSTKhachHang, x.GhiChu].join(' '),
      (x, loc) => loc === 'conNo' ? conNoXuat(x) > 0 : chuaXuatHD(x));
    if (hienThi.length === 0) { wrap.innerHTML = trangThaiKhongKhop('timXuat', 'locXuat'); return; }
    const goiYXemThem = !STATE_DA_TAI_HET.xuat ? `<p class="muted" style="margin:8px 0;">Đang hiện ${STATE.xuatBanList.length} phiếu gần đây (+ các phiếu còn nợ/chưa xuất HĐ dù cũ). <a href="#" onclick="xemToanBoLichSu('xuat');return false;">Xem toàn bộ lịch sử</a></p>` : '';
    wrap.innerHTML = `${goiYXemThem}<table><thead><tr><th>Ngày</th><th>Khách hàng</th><th>Số HĐĐT</th><th>Tổng thanh toán</th><th>Đã thu</th><th>Còn nợ</th><th>Trạng thái HĐ</th><th>Người tạo</th><th></th></tr></thead><tbody>
      ${hienThi.map(x => { return `<tr>
        <td>${oNgayCT(x)}</td><td>${thoat(x.TenKH || 'Khách lẻ')}${nhanTraLai(x)}</td><td>${thoat(x.SoHDDT || '—')}</td>
        <td>${fmtMoney(x.TongTien)}</td><td>${fmtMoney(x.DaThu)}</td>
        <td>${oConNo(conNoXuat(x), x, 'Đã thu đủ')}</td>
        <td>${x.TrangThaiHD === 'DaXuat' ? '<span class="tag good">Đã xuất HĐ</span>' : '<span class="tag bad">Chưa xuất HĐ</span>'}</td>
        <td class="muted">${thoat(x.NguoiTao || '')}</td>
        <td class="rowActions">${x.TrangThaiHD !== 'DaXuat' && !daKhoaSo(x.Ngay) ? `<button class="iconBtn" title="Sửa phiếu" onclick="openSuaPhieuXuatForm('${x.IDPhieu}')">${ICON_SUA}</button>` : ''}<button class="iconBtn iconPrimary" title="Cập nhật hoá đơn" onclick="openCapNhatHD('xuat','${x.IDPhieu}')">${ICON_HD}</button><button class="iconBtn" title="In biên bản giao nhận" onclick="inBienBanGiaoNhan('${x.IDPhieu}')">${ICON_IN}</button><button class="iconBtn" title="Xem" onclick="viewPhieuNhapXuat('xuat','${x.IDPhieu}')">${ICON_XEM}</button>${daKhoaSo(x.Ngay) ? oKhoaSo() : `<button class="iconBtn iconDanger" title="Xoá" onclick="xoaPhieuUI('xuat','${x.IDPhieu}')">${ICON_XOA}</button>`}</td>
      </tr>`; }).join('')}
    </tbody></table>`;
}
document.getElementById('btnAddXuat').addEventListener('click', openPhieuXuatForm);
document.getElementById('timXuat').addEventListener('input', drawXuatBanTable);
document.getElementById('locXuat').addEventListener('change', drawXuatBanTable);
document.getElementById('timNhap').addEventListener('input', drawNhapKhoTable);
document.getElementById('locNhap').addEventListener('change', drawNhapKhoTable);

let _baoGiaDangChuyen = null; // IDPhieu báo giá đang được chuyển thành phiếu xuất (xem js/baogia.js)
function openPhieuXuatForm() {
  _baoGiaDangChuyen = null;
  const doiTacOptions = STATE.khachHangList.map(d => `<option value="${d.MaKH}" data-ten="${thoat(d.TenKH)}">${thoat(d.TenKH)}</option>`).join('');
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Tạo phiếu xuất bán</h3>
    <div class="formGrid">
      <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${todayISO()}"></div>
      <div class="field"><label>Khách hàng</label><select id="fDoiTac" onchange="hienNoKhach(this.value);dienMSTKhach(this.value)"><option value="">-- Chọn hoặc để trống (khách lẻ) --</option>${doiTacOptions}</select><div class="muted noKhach" id="noKhach"></div></div>
      <div class="field"><label>MST khách hàng (nếu xuất hoá đơn)</label><input id="fMSTKhach" placeholder="Có thể để trống nếu bán lẻ"></div>
      ${oHanPhieu('KH')}
      <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu"></div>
    </div>
    <div id="xuatItemsContainer"></div>
    <div class="formGrid thuNgay">
      <div class="field"><label for="fThuPT">Khách trả ngay</label><select id="fThuPT" onchange="doiThuNgay()"><option value="">Chưa thu (ghi nợ)</option>${LUA_CHON_PT}</select></div>
      <div class="field" id="oThuSo" hidden><label for="fThuSo">Số tiền thu</label><input type="text" inputmode="numeric" class="moneyInput" id="fThuSo" placeholder="Để trống: thu đủ"></div>
      <div class="muted span2" id="nhacThuCK" hidden>Nếu ngân hàng đã báo khoản này về Sổ quỹ thì để "Chưa thu", rồi dùng nút "Gán vào phiếu" ở Sổ quỹ để khỏi ghi tiền 2 lần.</div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(submitPhieuXuat)">Lưu phiếu</button></div>
  `);
  renderItemsTableInto('xuatItemsContainer', 'gia_ban');
  addItemRowInto('xuatItemsContainer', 'gia_ban');
}
function doiThuNgay() {
  const pt = document.getElementById('fThuPT').value;
  document.getElementById('oThuSo').hidden = !pt;
  document.getElementById('nhacThuCK').hidden = pt !== 'ChuyenKhoan';
}
// Chọn khách -> điền sẵn MST trong danh mục (phiếu thiếu MST thì lúc nhập bảng kê không biết là hoá đơn đã có). Số gõ tay thì giữ.
function dienMSTKhach(ma) {
  const o = document.getElementById('fMSTKhach'); if (!o) return;
  const kh = timKhachHang(ma), moi = (kh && kh.MST) || '';
  if (!o.value.trim() || o.value === o.dataset.tuDien) o.value = moi;
  o.dataset.tuDien = moi;
}
async function submitPhieuXuat() {
  const loi = loiDongHang('xuatItemsContainer');
  if (!document.getElementById('fNgay').value) loi.unshift({ el: 'fNgay', msg: 'Chọn ngày lập phiếu' });
  loi.unshift(...loiHanPhieu());
  if (baoLoiForm(loi)) return;
  const items = readItemsFrom('xuatItemsContainer');
  if (!(await xacNhanDonGiaKhong(items))) return;
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const data = {
    Ngay: document.getElementById('fNgay').value, GhiChu: document.getElementById('fGhiChuPhieu').value,
    MaKH: doiTacSel.value, TenKH: doiTacOpt ? doiTacOpt.dataset.ten : '',
    MSTKhachHang: document.getElementById('fMSTKhach').value, HanThanhToan: document.getElementById('fHanTT').value, items
  };
  if (_baoGiaDangChuyen) data.IDBaoGia = _baoGiaDangChuyen;
  const ptThu = document.getElementById('fThuPT').value, soThu = parseSoTien(document.getElementById('fThuSo').value), tongPhieu = tongDongHang(items);
  if (ptThu) {
    if (soThu > tongPhieu + 1) { baoLoiForm([{ el: 'fThuSo', msg: 'Số thu lớn hơn tổng tiền phiếu ' + vnd(tongPhieu) }]); return; }
    data.thuNgay = { PhuongThuc: ptThu }; if (soThu) data.thuNgay.SoTien = soThu;
  }
  if (!(await hoiHanMuc(data.MaKH, ptThu ? tongPhieu - (soThu || tongPhieu) : tongPhieu))) return;
  return apiCall('saveXuatBan', { data }).then(res => {
    const q = res && res.banGhiQuy;
    closeModal(); showToast(`Đã lưu phiếu xuất bán ${res && res.phieu ? maCT(res.phieu) : ''}${q ? `, đã thu ${vnd(q.SoTien)} (${maCT(q)})` : ''}${res && res.idBaoGia ? ' — báo giá chuyển sang "Đã chốt"' : ''}.`, thamSoHoanTac('xuat', res && (res.idPhieu || (res.phieu && res.phieu.IDPhieu)), q && q.IDPhieu));
    if (res && res.idBaoGia) daChotBaoGiaTrongState(res.idBaoGia, res.idPhieu);
    _baoGiaDangChuyen = null;
    if (res && res.phieu) {
      STATE.xuatBanList.unshift(res.phieu);
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawXuatBanTable();
      drawHangHoaTable();
      nhayDong(res.phieu.IDPhieu);
    } else {
      renderXuatBanTable(); renderHangHoaTable();
    }
  }).catch(err => showToast('Lỗi: ' + err.message));
}

// Nút "Hoàn tác" trên thông báo sau khi TẠO phiếu: xoá lại đúng phiếu vừa tạo (server tự hoàn tồn kho, mở lại báo giá nếu có).
// Chỉ có cho thao tác tạo mới; xoá phiếu thì không hoàn tác được (xem xoaPhieuUI).
function thamSoHoanTac(loai, idPhieu, idThu) {
  if (!idPhieu) return undefined;
  return { nhan: 'Hoàn tác', ms: 9000, fn: () => hoanTacTaoPhieu(loai, idPhieu, idThu) };
}
function hoanTacTaoPhieu(loai, idPhieu, idThu) {
  // Phiếu có thu tiền ngay: huỷ khoản thu trước rồi mới xoá được phiếu.
  (idThu ? apiCall('huyThanhToan', { idPhieu: idThu }) : Promise.resolve()).then(() => apiCall(loai === 'nhap' ? 'xoaPhieuNhap' : 'xoaPhieuXuat', { idPhieu })).then(() => {
    showToast('Đã hoàn tác: phiếu vừa tạo đã bị xoá, tồn kho trả về như cũ.');
    if (loai === 'nhap') renderNhapKhoTable(); else renderXuatBanTable();
    renderHangHoaTable();
  }).catch(err => showToast('Lỗi: không hoàn tác được — ' + err.message));
}

// Chỉ cho sửa khi CHƯA xuất hoá đơn điện tử (TrangThaiHD !== 'DaXuat') — hoá đơn đã xuất thì số liệu đã
// gửi cơ quan thuế, sửa phiếu ở đây sẽ lệch với hoá đơn thật.
function openSuaPhieuXuatForm(idPhieu) {
  const phieu = STATE.xuatBanList.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  apiCall('getXuatBanDetail', { idPhieu }).then(res => {
    const items = res.items || [];
    const doiTacOptions = STATE.khachHangList.map(d => `<option value="${d.MaKH}" data-ten="${thoat(d.TenKH)}" ${d.MaKH === phieu.MaKH ? 'selected' : ''}>${thoat(d.TenKH)}</option>`).join('');
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Sửa phiếu xuất bán ${thoat(maCT(phieu))}</h3>
      <p class="muted">Chỉ sửa được khi chưa xuất hoá đơn điện tử. Số lượng/giá sửa xong sẽ tính lại tồn kho và giá vốn bình quân theo đúng thứ tự thời gian.</p>
      <div class="formGrid">
        <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${phieu.Ngay}"></div>
        <div class="field"><label>Khách hàng</label><select id="fDoiTac" onchange="hienNoKhach(this.value);dienMSTKhach(this.value)"><option value="">-- Chọn hoặc để trống (khách lẻ) --</option>${doiTacOptions}</select><div class="muted noKhach" id="noKhach"></div></div>
        <div class="field"><label>MST khách hàng (nếu xuất hoá đơn)</label><input id="fMSTKhach" data-tu-dien="${thoat((timKhachHang(phieu.MaKH) || {}).MST)}" value="${thoat(phieu.MSTKhachHang)}" placeholder="Có thể để trống nếu bán lẻ"></div>
        ${oHanPhieu('KH', phieu.HanThanhToan, phieu.MaKH)}
        <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu" value="${thoat(phieu.GhiChu)}"></div>
      </div>
      <div id="xuatItemsContainer"></div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(() => submitSuaPhieuXuat('${idPhieu}',${phieu.DaThu || 0}))">Lưu thay đổi</button></div>
    `);
    renderItemsTableInto('xuatItemsContainer', 'gia_ban');
    if (items.length) items.forEach(it => addItemRowInto('xuatItemsContainer', 'gia_ban', it));
    else addItemRowInto('xuatItemsContainer', 'gia_ban');
    recalcGrandTotalGeneric('xuatItemsContainer');
    hienNoKhach(phieu.MaKH);
  }).catch(err => showToast('Lỗi: ' + err.message));
}
async function submitSuaPhieuXuat(idPhieu, daThuCu) {
  const loi = loiDongHang('xuatItemsContainer');
  if (!document.getElementById('fNgay').value) loi.unshift({ el: 'fNgay', msg: 'Chọn ngày lập phiếu' });
  loi.unshift(...loiHanPhieu());
  if (baoLoiForm(loi)) return;
  const items = readItemsFrom('xuatItemsContainer');
  if (!(await xacNhanDonGiaKhong(items))) return;
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const data = {
    Ngay: document.getElementById('fNgay').value, GhiChu: document.getElementById('fGhiChuPhieu').value,
    MaKH: doiTacSel.value, TenKH: doiTacOpt ? doiTacOpt.dataset.ten : '',
    MSTKhachHang: document.getElementById('fMSTKhach').value, HanThanhToan: document.getElementById('fHanTT').value, items
  };
  const tongTienMoi = tongDongHang(items), cu = STATE.xuatBanList.find(p => p.IDPhieu === idPhieu) || {};
  if (!(await hoiHanMuc(data.MaKH, tongTienMoi - (cu.MaKH === data.MaKH ? Number(cu.TongTien) || 0 : 0)))) return;
  if (daThuCu > tongTienMoi + 1) {
    if (!(await xacNhan({ tieuDe: 'Số đã thu lớn hơn tổng tiền mới', kieu: 'canhBao',
      noiDung: `Phiếu này đã thu ${vnd(daThuCu)}, nhưng sau khi sửa tổng tiền chỉ còn ${vnd(tongTienMoi)} — dư ${vnd(daThuCu - tongTienMoi)}.\n\nVẫn lưu? Anh tự đối chiếu lại với khách sau.`, nhanDongY: 'Vẫn lưu', nhanHuy: 'Quay lại sửa' }))) return;
  }
  return apiCall('suaPhieuXuat', { idPhieu, data }).then(res => {
    closeModal(); showToast('Đã lưu thay đổi phiếu xuất bán.');
    if (res && res.phieu) {
      const i = STATE.xuatBanList.findIndex(p => p.IDPhieu === idPhieu);
      if (i >= 0) STATE.xuatBanList[i] = res.phieu;
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawXuatBanTable();
      drawHangHoaTable();
      nhayDong(idPhieu);
    } else {
      renderXuatBanTable(); renderHangHoaTable();
    }
  }).catch(err => {
    const msg = String(err.message || '');
    if (msg.startsWith('DA_XUAT_HOA_DON')) { closeModal(); showToast(msg.replace(/^DA_XUAT_HOA_DON:\s*/, '')); renderXuatBanTable(); return; }
    showToast('Lỗi: ' + msg);
  });
}

/* ================= HOÁ ĐƠN DÙNG CHUNG (xuất bán / sửa chữa / gia công) ================= */
function openCapNhatHD(loai, idPhieu) {
  const listMap = { xuat: STATE.xuatBanList, suachua: STATE.suaChuaList, giacong: STATE.giaCongList };
  const phieu = listMap[loai].find(x => x.IDPhieu === idPhieu);
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Cập nhật hoá đơn điện tử</h3>
    <p class="muted">Nhập số hoá đơn đã xuất từ EasyInvoice cho phiếu này.${phieu.TrangThaiHD === 'DaXuat' ? ' Gõ nhầm số thì sửa lại, hoặc xoá trống rồi Lưu để bỏ đánh dấu đã xuất (chỉ Quản trị viên). Hoá đơn đã phát hành mà sai thì lập hoá đơn điều chỉnh hoặc thay thế; nếu thay thế thì ghi số hoá đơn mới vào đây.' : ''}</p>
    <div class="formGrid">
      <div class="field"><label>Số hoá đơn điện tử</label><input id="fSoHDDT" value="${thoat(phieu.SoHDDT || '')}"></div>
      <div class="field"><label>Ký hiệu hoá đơn</label><input id="fKyHieuHD" value="${thoat(phieu.KyHieuHD || '')}" placeholder="VD: 1C25TAB"></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuHoaDon('${loai}','${idPhieu}')">Lưu</button></div>
  `);
}
function luuHoaDon(loai, idPhieu) {
  const soHDDT = document.getElementById('fSoHDDT').value.trim();
  const kyHieuHD = document.getElementById('fKyHieuHD').value.trim();
  const actionMap = { xuat: 'capNhatHoaDonXuatBan', suachua: 'capNhatHoaDonSuaChua', giacong: 'capNhatHoaDonGiaCong' };
  const rendererMap = { xuat: renderXuatBanTable, suachua: renderSuaChuaTable, giacong: renderGiaCongTable };
  apiCall(actionMap[loai], { idPhieu, soHDDT, kyHieuHD }).then(() => { closeModal(); showToast(soHDDT ? 'Đã cập nhật hoá đơn.' : 'Phiếu đang ở trạng thái chưa xuất hoá đơn.'); rendererMap[loai](); }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ================= XEM / XOÁ PHIẾU NHẬP-XUẤT ================= */
function viewPhieuNhapXuat(loai, idPhieu) {
  const action = loai === 'nhap' ? 'getNhapKhoDetail' : 'getXuatBanDetail';
  const listSrc = loai === 'nhap' ? STATE.nhapKhoList : STATE.xuatBanList;
  const phieu = listSrc.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  apiCall(action, { idPhieu }).then(res => {
    const items = res.items || [];
    const conNo = loai === 'nhap' ? conNoNhap(phieu) : conNoXuat(phieu), loaiTra = loaiTraCua(loai), daTraLai = Number(phieu.TienTraLai) || 0;
    const nutTra = daTraLai < (Number(phieu.TongTien) || 0) ? `<button class="btn secondary" onclick="openTraHangForm('${loaiTra}','${idPhieu}')">${LOAI_TRA_UI[loaiTra].nut}</button>` : '';
    const nutIn = loai === 'nhap'
      ? `<button class="btn secondary" onclick="inPhieuNhapKho('${idPhieu}')">${ICON_IN} In phiếu nhập kho</button>` + nutTra
      : `<button class="btn secondary" onclick="inBienBanGiaoNhan('${idPhieu}')">${ICON_IN} In biên bản giao nhận</button>` + nutTra;
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Phiếu ${loai === 'nhap' ? 'nhập kho' : 'bán hàng'} ${thoat(maCT(phieu))}</h3>
      <p class="muted">Ngày: ${fmtDate(phieu.Ngay)} &nbsp;|&nbsp; ${thoat(loai === 'nhap' ? 'NCC: ' + (phieu.TenNCC || '—') : 'Khách: ' + (phieu.TenKH || 'Khách lẻ'))} &nbsp;|&nbsp; Mã: ${idPhieu}</p>
      <div class="tableWrap"><table class="itemsTable ctPhieu"><thead><tr><th>Hàng hoá/dịch vụ</th><th class="num">SL</th><th>ĐVT</th><th class="num">Đơn giá</th><th class="num">Thuế</th><th class="num">Thành tiền</th></tr></thead>
      <tbody>${items.map(it => `<tr><td>${thoat(it.TenHH)}</td><td class="num" data-label="SL">${fmtSoLuong(it.SoLuong)}</td><td data-label="ĐVT">${thoat(it.DVT)}</td><td class="num" data-label="Đơn giá">${fmtMoney(it.DonGia)}</td><td class="num" data-label="Thuế">${thueSuatLabel(it.ThueSuat || '0')}</td><td class="num" data-label="Thành tiền">${fmtMoney(it.ThanhTienSauThue != null ? it.ThanhTienSauThue : it.ThanhTien)}</td></tr>`).join('')}</tbody></table></div>
      <div class="grandTotal" style="font-size:13px;font-weight:400;text-align:right;line-height:1.8;">
        Tạm tính (trước thuế): <b>${fmtMoney(phieu.TongTienTruocThue != null ? phieu.TongTienTruocThue : phieu.TongTien)}</b><br>
        Tiền thuế GTGT: <b>${fmtMoney(phieu.TongTienThue || 0)}</b><br>
        <span style="font-size:16px;font-weight:800;color:var(--brand-deep);">Tổng thanh toán: ${fmtMoney(phieu.TongTien)}</span>
        ${daTraLai ? `<br>Hàng đã trả lại: <b>−${fmtMoney(daTraLai)}</b>` : ''}
      </div>
      ${veKhuThanhToan(loai, phieu, conNo, nutIn)}
    `);
    sauMoKhuThanhToan();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function vnd(n) { return (Math.round(Number(n) || 0)).toLocaleString('vi-VN') + ' đ'; } // tiền dạng chữ thường (dùng trong hộp xác nhận, không chèn HTML)
// Máy chủ chặn xoá (đã xuất hoá đơn / đã thu chi): hiện hộp giải thích đọc được thay vì dòng thông báo trôi nhanh.
function baoLoiXoaPhieu(err) {
  const m = /^(?:DA_XUAT_HOA_DON|PHIEU_DA_THU_CHI|PHIEU_CO_TRA_HANG|DA_KHOA_SO): ([\s\S]+)$/.exec(err.message);
  if (m) thongBaoHop('Chưa xoá được phiếu', m[1]); else showToast('Lỗi: ' + err.message);
}
function moTaPhieuNX(loai, idPhieu) {
  const l = (loai === 'nhap' ? STATE.nhapKhoList : STATE.xuatBanList) || [];
  const p = l.find(x => x.IDPhieu === idPhieu);
  return p ? `${maCT(p)} — ${fmtDate(p.Ngay)} — ${loai === 'nhap' ? (p.TenNCC || 'chưa chọn NCC') : (p.TenKH || 'Khách lẻ')} — ${vnd(p.TongTien)}` : idPhieu;
}
async function xoaPhieuUI(loai, idPhieu) {
  const ok = await xacNhan({
    tieuDe: loai === 'nhap' ? 'Xoá phiếu nhập kho?' : 'Xoá phiếu bán hàng?', kieu: 'nguyHiem',
    noiDung: `Phiếu: ${moTaPhieuNX(loai, idPhieu)}\n\nTồn kho các mặt hàng trong phiếu được hoàn lại, giá vốn tự tính lại.${loai === 'xuat' ? ' Nếu phiếu được chốt từ một báo giá, báo giá đó được mở lại.' : ''} Phiếu đã xoá không khôi phục được.`,
    nhanDongY: 'Xoá phiếu'
  });
  if (!ok) return;
  const action = loai === 'nhap' ? 'xoaPhieuNhap' : 'xoaPhieuXuat';
  const xoa = them => apiCall(action, Object.assign({ idPhieu }, them)).then(() => { showToast('Đã xoá phiếu.'); if (loai === 'nhap') renderNhapKhoTable(); else renderXuatBanTable(); }).catch(async err => {
    const am = /^TON_KHO_SE_AM: ([\s\S]+)$/.exec(err.message);
    if (!am || them) return baoLoiXoaPhieu(err);
    if (await xacNhan({ tieuDe: 'Xoá phiếu này sẽ làm âm kho', kieu: 'nguyHiem', noiDung: `${am[1]}\n\nChỉ xoá khi chắc phiếu nhập này ghi sai. Vẫn xoá?`, nhanDongY: 'Vẫn xoá', nhanHuy: 'Giữ lại phiếu' })) return xoa({ choPhepTonKhoAm: true });
  });
  xoa();
}
async function xoaPhieuGeneric(action, idPhieu, rerender) {
  const ok = await xacNhan({ tieuDe: 'Xoá phiếu này?', kieu: 'nguyHiem', noiDung: `Phiếu ${maCT([...(STATE.suaChuaList || []), ...(STATE.giaCongList || [])].find(p => p.IDPhieu === idPhieu)) || idPhieu}\n\nTồn kho các mặt hàng liên quan được hoàn lại đúng chiều. Phiếu đã xoá không khôi phục được.`, nhanDongY: 'Xoá phiếu' });
  if (!ok) return;
  apiCall(action, { idPhieu }).then(() => { showToast('Đã xoá phiếu.'); rerender(); }).catch(baoLoiXoaPhieu);
}
