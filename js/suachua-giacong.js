/* ================= SỬA CHỮA ================= */
function renderSuaChuaTable() {
  hienDangTai('suaChuaTableWrap');
  return apiCall('getSuaChuaList', { gioiHan: STATE_DA_TAI_HET.suachua ? null : GIOI_HAN_MAC_DINH }).then(list => {
    STATE.suaChuaList = list.sort((a, b) => (b.Timestamp || '').localeCompare(a.Timestamp || ''));
    drawSuaChuaTable();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
// Phiếu đã huỷ không còn là nợ (khớp với công nợ trên máy chủ).
const noSC = s => (s.TrangThai === 'Huy' ? 0 : (Number(s.TongTien) || 0) - (Number(s.DaThu) || 0));
function veKpiSuaChua() {
  const list = STATE.suaChuaList || [];
  const dem = tt => list.filter(x => tt.includes(x.TrangThai)).length;
  const conNo = list.filter(x => noSC(x) > 0);
  veKpi('kpiSuaChua', [
    { label: 'Đang xử lý', val: dem(['TiepNhan', 'DangSua']) + ' máy', mau: 'blue' },
    { label: 'Chờ linh kiện', val: dem(['ChoLinhKien']) + ' máy', mau: 'orange' },
    { label: 'Xong, chờ giao khách', val: dem(['HoanThanh']) + ' máy', mau: 'green' },
    { label: 'Khách còn nợ', val: fmtMoney(tongTien(conNo, noSC)), mau: 'gray', phu: conNo.length + ' phiếu' }
  ]);
}
function drawSuaChuaTable() {
    veKpiSuaChua();
    const filterTT = document.getElementById('filterTrangThaiSC').value;
    const filtered = locDanhSach(STATE.suaChuaList, 'timSC', 'filterTrangThaiSC', s => [s.TenKH, s.SDT, s.ThietBi, s.NguoiPhuTrach, s.SoCT, s.IDPhieu, s.GhiChu].join(' '), (s, loc) => s.TrangThai === loc);
    const wrap = document.getElementById('suaChuaTableWrap');
    veChipLoc('filterTrangThaiSC', STATE.suaChuaList, demTheoTruong('filterTrangThaiSC', 'TrangThai'));
    const goiYXemThem = !STATE_DA_TAI_HET.suachua ? `<p class="muted" style="margin:8px 0;">Đang hiện ${STATE.suaChuaList.length} phiếu gần đây (+ các phiếu chưa xong dù cũ). <a href="#" onclick="xemToanBoLichSu('suachua');return false;">Xem toàn bộ lịch sử</a></p>` : '';
    if (filtered.length === 0) { wrap.innerHTML = STATE.suaChuaList.length ? goiYXemThem + trangThaiKhongKhop('timSC', 'filterTrangThaiSC') : trangThaiRong({ bieuTuong: 'cle', tieuDe: 'Chưa có phiếu sửa chữa nào', moTa: 'Tiếp nhận máy của khách để theo dõi tình trạng, linh kiện và công nợ.', nhan: '+ Tiếp nhận sửa chữa', hanhDong: "document.getElementById('btnAddSuaChua').click()" }); return; }
    wrap.innerHTML = `${goiYXemThem}<table><thead><tr><th>Ngày</th><th>Khách hàng</th><th>Thiết bị</th><th>Trạng thái</th><th>Tổng thanh toán</th><th>Còn nợ</th><th>Kỹ thuật viên</th><th></th></tr></thead><tbody>
      ${filtered.map(s => { const conNo = noSC(s), huy = s.TrangThai === 'Huy'; return `<tr>
        <td>${oNgayCT(s)}</td><td>${thoat(s.TenKH || '—')}<div class="muted">${thoat(s.SDT || '')}</div></td>
        <td>${thoat(s.ThietBi || '')}</td><td>${trangThaiSCTag(s.TrangThai)}</td>
        <td>${fmtMoney(s.TongTien)}</td>
        <td>${huy ? '<span class="muted">Đã huỷ</span>' : conNo > 0 ? `<span class="tag warn">${fmtMoney(conNo)}</span>` : '<span class="tag good">Đã thu đủ</span>'}</td>
        <td>${thoat(s.NguoiPhuTrach || '')}</td>
        <td class="rowActions">
          ${s.TrangThaiHD !== 'DaXuat' && !daKhoaSo(s.Ngay) ? `<button class="iconBtn" title="Sửa phiếu" onclick="openSuaPhieuSuaChuaForm('${s.IDPhieu}')">${ICON_SUA}</button>` : ''}
          <button class="iconBtn" title="In phiếu sửa chữa" onclick="inPhieuSuaChua('${s.IDPhieu}')">${ICON_IN}</button>
          <button class="iconBtn" title="Xem" onclick="viewPhieuSuaChua('${s.IDPhieu}')">${ICON_XEM}</button>
          <button class="iconBtn" title="Cập nhật trạng thái" onclick="openCapNhatTrangThaiSC('${s.IDPhieu}')">${ICON_TRANGTHAI}</button>
          ${huy ? '' : `<button class="iconBtn iconPrimary" title="Cập nhật hoá đơn" data-quyen="bh" onclick="openCapNhatHD('suachua','${s.IDPhieu}')">${ICON_HD}</button>`}
          ${daKhoaSo(s.Ngay) ? oKhoaSo() : `<button class="iconBtn iconDanger" title="Xoá" onclick="xoaPhieuGeneric('xoaPhieuSuaChua','${s.IDPhieu}',renderSuaChuaTable)">${ICON_XOA}</button>`}
        </td>
      </tr>`; }).join('')}
    </tbody></table>`;
}
document.getElementById('filterTrangThaiSC').addEventListener('change', drawSuaChuaTable);
document.getElementById('timSC').addEventListener('input', drawSuaChuaTable);
document.getElementById('btnAddSuaChua').addEventListener('click', openPhieuSuaChuaForm);

function openPhieuSuaChuaForm() {
  const doiTacOptions = STATE.khachHangList.map(d => `<option value="${d.MaKH}" data-ten="${thoat(d.TenKH)}" data-sdt="${thoat(d.SDT)}">${thoat(d.TenKH)}</option>`).join('');
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Tiếp nhận sửa chữa</h3>
    <div class="formGrid">
      <div class="field"><label>Ngày tiếp nhận</label><input type="date" id="fNgay" value="${todayISO()}"></div>
      <div class="field"><label>Khách hàng</label><select id="fDoiTac" onchange="autoFillSDT()"><option value="">-- Chọn hoặc nhập tay --</option>${doiTacOptions}</select></div>
      <div class="field"><label>Tên khách (nếu không có trong danh sách)</label><input id="fTenKhachTay" placeholder="Có thể để trống nếu đã chọn ở trên"></div>
      <div class="field"><label>Số điện thoại</label><input id="fSDT"></div>
      <div class="field span2"><label>Thiết bị</label><input id="fThietBi" placeholder="VD: Laptop Dell Inspiron, máy in Canon..."></div>
      <div class="field span2"><label>Tình trạng khi tiếp nhận / mô tả lỗi</label><textarea id="fTinhTrang"></textarea></div>
      <div class="field span2"><label>Phụ kiện kèm theo</label><input id="fPhuKien" placeholder="VD: sạc, túi đựng..."></div>
      <div class="field"><label>Kỹ thuật viên phụ trách</label><input id="fNguoiPhuTrach"></div>
      <div class="field"><label>Ngày hẹn trả</label><input type="date" id="fNgayHenTra"></div>
      <div class="field"><label>Bảo hành (số ngày)</label><input type="number" id="fBaoHanh" value="0"></div>
      <div class="field"><label>Tiền công sửa chữa (trước thuế)</label><input type="text" inputmode="numeric" class="moneyInput" id="fTienCong" value="0"></div>
      <div class="field"><label>Thuế suất tiền công</label><select id="fTienCongThueSuat">${thueSuatOptionsHtml(thueSuatMacDinh())}</select></div>
      <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu"></div>
    </div>
    <p class="muted" style="margin:12px 0 4px;">Linh kiện thay thế (nếu có — sẽ tự động trừ tồn kho):</p>
    <div id="scItemsContainer"></div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(submitPhieuSuaChua)">Lưu phiếu tiếp nhận</button></div>
  `);
  renderItemsTableInto('scItemsContainer', 'gia_ban');
}
function autoFillSDT() {
  const sel = document.getElementById('fDoiTac'); const opt = sel.selectedOptions[0];
  if (opt && opt.dataset.sdt) document.getElementById('fSDT').value = opt.dataset.sdt;
}
function submitPhieuSuaChua() {
  const items = readItemsFrom('scItemsContainer');
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const tenKhachTay = document.getElementById('fTenKhachTay').value.trim();
  const data = {
    Ngay: document.getElementById('fNgay').value,
    MaKH: doiTacSel.value, TenKH: tenKhachTay || (doiTacOpt ? doiTacOpt.dataset.ten : ''),
    SDT: document.getElementById('fSDT').value.trim(),
    ThietBi: document.getElementById('fThietBi').value.trim(),
    TinhTrangTiepNhan: document.getElementById('fTinhTrang').value.trim(),
    PhuKienKemTheo: document.getElementById('fPhuKien').value.trim(),
    NguoiPhuTrach: document.getElementById('fNguoiPhuTrach').value.trim(),
    NgayHenTra: document.getElementById('fNgayHenTra').value,
    BaoHanhNgay: Number(document.getElementById('fBaoHanh').value) || 0,
    TienCong: parseSoTien(document.getElementById('fTienCong').value),
    TienCongThueSuat: document.getElementById('fTienCongThueSuat').value,
    GhiChu: document.getElementById('fGhiChuPhieu').value.trim(),
    TrangThai: 'TiepNhan', items
  };
  if (baoLoiForm([...(!data.ThietBi ? [{ el: 'fThietBi', msg: 'Nhập tên thiết bị nhận sửa' }] : []), ...loiDongHang('scItemsContainer', true)])) return;
  return apiCall('saveSuaChua', { data }).then(res => {
    closeModal(); showToast(`Đã lưu phiếu tiếp nhận sửa chữa ${res && res.phieu ? maCT(res.phieu) : ''}.`);
    if (res && res.phieu) {
      STATE.suaChuaList.unshift(res.phieu);
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawSuaChuaTable();
      drawHangHoaTable();
      nhayDong(res.phieu.IDPhieu);
    } else {
      renderSuaChuaTable(); renderHangHoaTable();
    }
  }).catch(err => showToast('Lỗi: ' + err.message));
}

// Chỉ cho sửa khi CHƯA xuất hoá đơn điện tử — lý do như phiếu xuất bán.
function openSuaPhieuSuaChuaForm(idPhieu) {
  const phieu = STATE.suaChuaList.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  apiCall('getSuaChuaDetail', { idPhieu }).then(res => {
    const items = res.items || [];
    const doiTacOptions = STATE.khachHangList.map(d => `<option value="${d.MaKH}" data-ten="${thoat(d.TenKH)}" data-sdt="${thoat(d.SDT)}" ${d.MaKH === phieu.MaKH ? 'selected' : ''}>${thoat(d.TenKH)}</option>`).join('');
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Sửa phiếu sửa chữa ${thoat(maCT(phieu))}</h3>
      <p class="muted">Chỉ sửa được khi chưa xuất hoá đơn điện tử. Trạng thái xử lý (Tiếp nhận/Hoàn thành...) không đổi ở đây — dùng nút "Cập nhật trạng thái".</p>
      <div class="formGrid">
        <div class="field"><label>Ngày tiếp nhận</label><input type="date" id="fNgay" value="${phieu.Ngay}"></div>
        <div class="field"><label>Khách hàng</label><select id="fDoiTac" onchange="autoFillSDT()"><option value="">-- Chọn hoặc nhập tay --</option>${doiTacOptions}</select></div>
        <div class="field"><label>Tên khách (nếu không có trong danh sách)</label><input id="fTenKhachTay" value="${phieu.MaKH ? '' : thoat(phieu.TenKH)}" placeholder="Có thể để trống nếu đã chọn ở trên"></div>
        <div class="field"><label>Số điện thoại</label><input id="fSDT" value="${thoat(phieu.SDT)}"></div>
        <div class="field span2"><label>Thiết bị</label><input id="fThietBi" value="${thoat(phieu.ThietBi)}"></div>
        <div class="field span2"><label>Tình trạng khi tiếp nhận / mô tả lỗi</label><textarea id="fTinhTrang">${thoat(phieu.TinhTrangTiepNhan)}</textarea></div>
        <div class="field span2"><label>Phụ kiện kèm theo</label><input id="fPhuKien" value="${thoat(phieu.PhuKienKemTheo)}"></div>
        <div class="field"><label>Kỹ thuật viên phụ trách</label><input id="fNguoiPhuTrach" value="${thoat(phieu.NguoiPhuTrach)}"></div>
        <div class="field"><label>Ngày hẹn trả</label><input type="date" id="fNgayHenTra" value="${phieu.NgayHenTra || ''}"></div>
        <div class="field"><label>Bảo hành (số ngày)</label><input type="number" id="fBaoHanh" value="${phieu.BaoHanhNgay || 0}"></div>
        <div class="field"><label>Tiền công sửa chữa (trước thuế)</label><input type="text" inputmode="numeric" class="moneyInput" id="fTienCong" value="${Math.round(phieu.TienCong || 0).toLocaleString('vi-VN')}"></div>
        <div class="field"><label>Thuế suất tiền công</label><select id="fTienCongThueSuat" data-giu-thue="1">${thueSuatOptionsHtml(phieu.TienCongThueSuat || thueSuatMacDinh(phieu.Ngay))}</select></div>
        <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu" value="${thoat(phieu.GhiChu)}"></div>
      </div>
      <p class="muted" style="margin:12px 0 4px;">Linh kiện thay thế (nếu có — sẽ tự động trừ tồn kho):</p>
      <div id="scItemsContainer"></div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(() => submitSuaPhieuSuaChua('${idPhieu}',${phieu.DaThu || 0}))">Lưu thay đổi</button></div>
    `);
    renderItemsTableInto('scItemsContainer', 'gia_ban');
    items.forEach(it => addItemRowInto('scItemsContainer', 'gia_ban', it));
    recalcGrandTotalGeneric('scItemsContainer');
  }).catch(err => showToast('Lỗi: ' + err.message));
}
async function submitSuaPhieuSuaChua(idPhieu, daThuCu) {
  const items = readItemsFrom('scItemsContainer');
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const tenKhachTay = document.getElementById('fTenKhachTay').value.trim();
  const data = {
    Ngay: document.getElementById('fNgay').value,
    MaKH: doiTacSel.value, TenKH: tenKhachTay || (doiTacOpt ? doiTacOpt.dataset.ten : ''),
    SDT: document.getElementById('fSDT').value.trim(),
    ThietBi: document.getElementById('fThietBi').value.trim(),
    TinhTrangTiepNhan: document.getElementById('fTinhTrang').value.trim(),
    PhuKienKemTheo: document.getElementById('fPhuKien').value.trim(),
    NguoiPhuTrach: document.getElementById('fNguoiPhuTrach').value.trim(),
    NgayHenTra: document.getElementById('fNgayHenTra').value,
    BaoHanhNgay: Number(document.getElementById('fBaoHanh').value) || 0,
    TienCong: parseSoTien(document.getElementById('fTienCong').value),
    TienCongThueSuat: document.getElementById('fTienCongThueSuat').value,
    GhiChu: document.getElementById('fGhiChuPhieu').value.trim(), items
  };
  if (baoLoiForm([...(!data.ThietBi ? [{ el: 'fThietBi', msg: 'Nhập tên thiết bị nhận sửa' }] : []), ...loiDongHang('scItemsContainer', true)])) return;
  if (items.length && !(await xacNhanDonGiaKhong(items))) return;
  const tienLinhKien = items.reduce((s, it) => { const t = it.SoLuong * it.DonGia; return s + t + tinhTienThueJS(t, it.ThueSuat); }, 0);
  const tienCongSauThue = data.TienCong + tinhTienThueJS(data.TienCong, data.TienCongThueSuat);
  const tongTienMoi = tienLinhKien + tienCongSauThue;
  if (daThuCu > tongTienMoi + 1) {
    if (!(await xacNhan({ tieuDe: 'Số đã thu lớn hơn tổng tiền mới', kieu: 'canhBao',
      noiDung: `Phiếu này đã thu ${vnd(daThuCu)}, nhưng sau khi sửa tổng tiền chỉ còn ${vnd(tongTienMoi)} — dư ${vnd(daThuCu - tongTienMoi)}.\n\nVẫn lưu? Anh tự đối chiếu lại với khách sau.`, nhanDongY: 'Vẫn lưu', nhanHuy: 'Quay lại sửa' }))) return;
  }
  return apiCall('suaPhieuSuaChua', { idPhieu, data }).then(res => {
    closeModal(); showToast('Đã lưu thay đổi phiếu sửa chữa.');
    if (res && res.phieu) {
      const i = STATE.suaChuaList.findIndex(p => p.IDPhieu === idPhieu);
      if (i >= 0) STATE.suaChuaList[i] = res.phieu;
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawSuaChuaTable();
      drawHangHoaTable();
    } else {
      renderSuaChuaTable(); renderHangHoaTable();
    }
  }).catch(err => {
    const msg = String(err.message || '');
    if (msg.startsWith('DA_XUAT_HOA_DON')) { closeModal(); showToast(msg.replace(/^DA_XUAT_HOA_DON:\s*/, '')); renderSuaChuaTable(); return; }
    showToast('Lỗi: ' + msg);
  });
}

function viewPhieuSuaChua(idPhieu) {
  const phieu = STATE.suaChuaList.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  apiCall('getSuaChuaDetail', { idPhieu }).then(res => {
    const items = res.items || [];
    const conNo = noSC(phieu);
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Phiếu sửa chữa ${thoat(maCT(phieu))}</h3>
      <p class="muted">Ngày: ${fmtDate(phieu.Ngay)} · Khách: ${thoat(phieu.TenKH || '—')} (${thoat(phieu.SDT || '')}) · Trạng thái: ${trangThaiSCTag(phieu.TrangThai)} · Mã: ${idPhieu}</p>
      <p><b>Thiết bị:</b> ${thoat(phieu.ThietBi || '')}</p>
      <p><b>Tình trạng tiếp nhận:</b> ${thoat(phieu.TinhTrangTiepNhan || '')}</p>
      <p><b>Phụ kiện kèm theo:</b> ${thoat(phieu.PhuKienKemTheo || '—')}</p>
      <p><b>Kỹ thuật viên:</b> ${thoat(phieu.NguoiPhuTrach || '—')} &nbsp;|&nbsp; <b>Bảo hành:</b> ${phieu.BaoHanhNgay || 0} ngày</p>
      ${items.length ? `<div class="tableWrap"><table class="itemsTable ctPhieu"><thead><tr><th>Linh kiện</th><th class="num">SL</th><th>ĐVT</th><th class="num">Đơn giá</th><th class="num">Thuế</th><th class="num">Thành tiền</th></tr></thead>
      <tbody>${items.map(it => `<tr><td>${thoat(it.TenHH)}</td><td class="num" data-label="SL">${fmtSoLuong(it.SoLuong)}</td><td data-label="ĐVT">${thoat(it.DVT)}</td><td class="num" data-label="Đơn giá">${fmtMoney(it.DonGia)}</td><td class="num" data-label="Thuế">${thueSuatLabel(it.ThueSuat || '0')}</td><td class="num" data-label="Thành tiền">${fmtMoney(it.ThanhTienSauThue != null ? it.ThanhTienSauThue : it.ThanhTien)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Không có linh kiện thay thế.</p>'}
      <p>Tiền công (trước thuế): ${fmtMoney(phieu.TienCong)} — thuế ${thueSuatLabel(phieu.TienCongThueSuat || '0')} &nbsp;|&nbsp; Tiền linh kiện (trước thuế): ${fmtMoney(phieu.TongTienLinhKien)}</p>
      <div class="grandTotal" style="font-size:13px;font-weight:400;text-align:right;line-height:1.8;">
        Tạm tính (trước thuế): <b>${fmtMoney(phieu.TongTienTruocThue != null ? phieu.TongTienTruocThue : phieu.TongTien)}</b><br>
        Tiền thuế GTGT: <b>${fmtMoney(phieu.TongTienThue || 0)}</b><br>
        <span style="font-size:16px;font-weight:800;color:var(--brand-deep);">Tổng thanh toán: ${fmtMoney(phieu.TongTien)}</span>
      </div>
      ${veKhuThanhToan('suachua', phieu, conNo, `<button class="btn secondary" onclick="inPhieuSuaChua('${idPhieu}')">${ICON_IN} In phiếu</button>`)}
    `);
    sauMoKhuThanhToan();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function openCapNhatTrangThaiSC(idPhieu) {
  const phieu = STATE.suaChuaList.find(p => p.IDPhieu === idPhieu);
  const options = ['TiepNhan', 'DangSua', 'ChoLinhKien', 'HoanThanh', 'DaGiaoTra', 'Huy'];
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Cập nhật trạng thái sửa chữa</h3>
    <div class="formGrid">
      <div class="field span2"><label>Trạng thái</label><select id="fTrangThaiSC">${options.map(o => `<option value="${o}" ${phieu.TrangThai === o ? 'selected' : ''}>${trangThaiSCLabel(o)}</option>`).join('')}</select></div>
      <div class="field span2"><label>Ngày hoàn thành (nếu có)</label><input type="date" id="fNgayHoanThanhSC" value="${phieu.NgayHoanThanh ? formatForInput(phieu.NgayHoanThanh) : ''}"></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuTrangThaiSC('${idPhieu}')">Lưu</button></div>
  `);
}
function formatForInput(d) { if (/^\d{4}-\d{2}-\d{2}/.test(String(d))) return String(d).substring(0, 10); const dt = new Date(d); if (isNaN(dt)) return ''; return ngayISO(dt); }
function luuTrangThaiSC(idPhieu) {
  const trangThai = document.getElementById('fTrangThaiSC').value;
  const ngayHoanThanh = document.getElementById('fNgayHoanThanhSC').value;
  apiCall('capNhatTrangThaiSuaChua', { idPhieu, trangThai, ngayHoanThanh }).then(res => { mergeTonKhoVaoState(res && res.tonKhoCapNhat); closeModal(); showToast('Đã cập nhật trạng thái.'); renderSuaChuaTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ================= GIA CÔNG ================= */
function loaiGCLabel(v) { return v === 'NhanGiaCongChoKhach' ? 'Nhận gia công cho khách' : 'Thuê ngoài gia công'; }
function trangThaiGCLabel(v) { return { TiepNhan: 'Tiếp nhận', DangGiaCong: 'Đang gia công', HoanThanh: 'Hoàn thành', DaGiao: 'Đã giao' }[v] || v; }
function trangThaiGCTag(v) { const map = { TiepNhan: 'info', DangGiaCong: 'warn', HoanThanh: 'good', DaGiao: 'good' }; return `<span class="tag ${map[v] || 'info'}">${trangThaiGCLabel(v)}</span>`; }

function renderGiaCongTable() {
  hienDangTai('giaCongTableWrap');
  return apiCall('getGiaCongList', { gioiHan: STATE_DA_TAI_HET.giacong ? null : GIOI_HAN_MAC_DINH }).then(list => {
    STATE.giaCongList = list.sort((a, b) => (b.Timestamp || '').localeCompare(a.Timestamp || ''));
    drawGiaCongTable();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function veKpiGiaCong() {
  const list = STATE.giaCongList || [];
  const thu = list.filter(g => g.Loai === 'NhanGiaCongChoKhach');
  const tra = list.filter(g => g.Loai !== 'NhanGiaCongChoKhach');
  const dangLam = g => ['TiepNhan', 'DangGiaCong'].includes(g.TrangThai);
  const no = (arr, cot) => tongTien(arr, g => Math.max(0, (Number(g.ChiPhiGiaCong) || 0) - (Number(g[cot]) || 0)));
  veKpi('kpiGiaCong', [
    { label: 'Nhận gia công đang làm', val: thu.filter(dangLam).length + ' phiếu', mau: 'blue' },
    { label: 'Thuê ngoài đang làm', val: tra.filter(dangLam).length + ' phiếu', mau: 'navy' },
    { label: 'Khách còn nợ (nhận GC)', val: fmtMoney(no(thu, 'DaThu')), mau: 'orange' },
    { label: 'Còn phải trả (thuê ngoài)', val: fmtMoney(no(tra, 'DaTra')), mau: 'gray' }
  ]);
}
function drawGiaCongTable() {
    veKpiGiaCong();
    const filterLoai = document.getElementById('filterLoaiGC').value;
    const filtered = locDanhSach(STATE.giaCongList, 'timGC', 'filterLoaiGC', g => [g.TenDoiTac, g.MoTaCongViec, g.SoCT, g.IDPhieu, g.GhiChu].join(' '), (g, loc) => g.Loai === loc);
    const wrap = document.getElementById('giaCongTableWrap');
    veChipLoc('filterLoaiGC', STATE.giaCongList, demTheoTruong('filterLoaiGC', 'Loai'));
    const goiYXemThem = !STATE_DA_TAI_HET.giacong ? `<p class="muted" style="margin:8px 0;">Đang hiện ${STATE.giaCongList.length} phiếu gần đây (+ các phiếu chưa xong dù cũ). <a href="#" onclick="xemToanBoLichSu('giacong');return false;">Xem toàn bộ lịch sử</a></p>` : '';
    if (filtered.length === 0) { wrap.innerHTML = STATE.giaCongList.length ? goiYXemThem + trangThaiKhongKhop('timGC', 'filterLoaiGC') : trangThaiRong({ bieuTuong: 'hop', tieuDe: 'Chưa có phiếu gia công nào', moTa: 'Ghi nhận việc nhận gia công cho khách hoặc thuê gia công bên ngoài.', nhan: '+ Tạo phiếu gia công', hanhDong: "document.getElementById('btnAddGiaCong').click()" }); return; }
    wrap.innerHTML = `${goiYXemThem}<table><thead><tr><th>Ngày</th><th>Loại</th><th>Đối tác</th><th>Công việc</th><th>Trạng thái</th><th>Chi phí (sau thuế)</th><th>Còn nợ</th><th></th></tr></thead><tbody>
      ${filtered.map(g => {
        const isThu = g.Loai === 'NhanGiaCongChoKhach';
        const daXong = isThu ? Number(g.DaThu) || 0 : Number(g.DaTra) || 0;
        const conNo = (Number(g.ChiPhiGiaCong) || 0) - daXong;
        return `<tr>
          <td>${oNgayCT(g)}</td>
          <td>${isThu ? '<span class="tag hh">Nhận GC</span>' : '<span class="tag dv">Thuê ngoài</span>'}</td>
          <td>${thoat(g.TenDoiTac || '—')}</td><td>${thoat(g.MoTaCongViec || '')}</td>
          <td>${trangThaiGCTag(g.TrangThai)}</td><td>${fmtMoney(g.ChiPhiGiaCong)}</td>
          <td>${conNo > 0 ? `<span class="tag warn">${fmtMoney(conNo)}</span>` : '<span class="tag good">Đã xong</span>'}</td>
          <td class="rowActions">
            ${g.TrangThaiHD !== 'DaXuat' && !daKhoaSo(g.Ngay) ? `<button class="iconBtn" title="Sửa phiếu" onclick="openSuaPhieuGiaCongForm('${g.IDPhieu}')">${ICON_SUA}</button>` : ''}
            <button class="iconBtn" title="In biên bản nghiệm thu" onclick="inBienBanGiaCong('${g.IDPhieu}')">${ICON_IN}</button>
            <button class="iconBtn" title="Xem" onclick="viewPhieuGiaCong('${g.IDPhieu}')">${ICON_XEM}</button>
            <button class="iconBtn" title="Cập nhật trạng thái" onclick="openCapNhatTrangThaiGC('${g.IDPhieu}')">${ICON_TRANGTHAI}</button>
            <button class="iconBtn iconPrimary" title="Cập nhật hoá đơn" data-quyen="bh" onclick="openCapNhatHD('giacong','${g.IDPhieu}')">${ICON_HD}</button>
            ${daKhoaSo(g.Ngay) ? oKhoaSo() : `<button class="iconBtn iconDanger" title="Xoá" onclick="xoaPhieuGeneric('xoaPhieuGiaCong','${g.IDPhieu}',renderGiaCongTable)">${ICON_XOA}</button>`}
          </td>
        </tr>`;
      }).join('')}
    </tbody></table>`;
}
document.getElementById('filterLoaiGC').addEventListener('change', drawGiaCongTable);
document.getElementById('timGC').addEventListener('input', drawGiaCongTable);
document.getElementById('btnAddGiaCong').addEventListener('click', () => openPhieuGiaCongForm());

function openPhieuGiaCongForm() {
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Tạo phiếu gia công</h3>
    <div class="segTabs">
      <button type="button" class="active" id="segNhanGC" onclick="chonLoaiGC('NhanGiaCongChoKhach')">Nhận gia công cho khách</button>
      <button type="button" id="segThueGC" onclick="chonLoaiGC('ThueNgoaiGiaCong')">Thuê ngoài gia công</button>
    </div>
    <input type="hidden" id="fLoaiGC" value="NhanGiaCongChoKhach">
    <div class="formGrid">
      <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${todayISO()}"></div>
      <div class="field"><label id="fDoiTacLabel">Khách hàng</label><select id="fDoiTac"><option value="">-- Chọn hoặc để trống --</option></select></div>
      <div class="field span2"><label>Mô tả công việc gia công</label><textarea id="fMoTaCongViec" placeholder="VD: Gia công 500 tấm biển quảng cáo, in 1000 tờ rơi..."></textarea></div>
      <div class="field"><label>Số lượng sản phẩm</label><input type="number" id="fSoLuongSP" value="1"></div>
      <div class="field"><label>Đơn vị tính</label><input id="fDonViTinh" placeholder="cái, bộ, tờ..."></div>
      <div class="field"><label id="fChiPhiLabel">Chi phí gia công (trước thuế)</label><input type="text" inputmode="numeric" class="moneyInput" id="fChiPhiGC" value="0"></div>
      <div class="field"><label>Thuế suất</label><select id="fChiPhiGCThueSuat">${thueSuatOptionsHtml(thueSuatMacDinh())}</select></div>
      <div class="field"><label>Ngày hẹn trả</label><input type="date" id="fNgayHenTra"></div>
      <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu"></div>
    </div>
    <p class="muted" style="margin:12px 0 4px;">Vật tư / nguyên liệu xuất từ kho (nếu có — sẽ tự động trừ tồn kho):</p>
    <div id="gcItemsContainer"></div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(submitPhieuGiaCong)">Lưu phiếu</button></div>
  `);
  renderItemsTableInto('gcItemsContainer', 'gia_ban');
  chonLoaiGC('NhanGiaCongChoKhach');
}
function chonLoaiGC(loai) {
  document.getElementById('fLoaiGC').value = loai;
  document.getElementById('segNhanGC').classList.toggle('active', loai === 'NhanGiaCongChoKhach');
  document.getElementById('segThueGC').classList.toggle('active', loai === 'ThueNgoaiGiaCong');
  document.getElementById('fDoiTacLabel').textContent = loai === 'NhanGiaCongChoKhach' ? 'Khách hàng' : 'Nhà cung cấp gia công';
  document.getElementById('fChiPhiLabel').textContent = (loai === 'NhanGiaCongChoKhach' ? 'Chi phí gia công (thu từ khách, trước thuế)' : 'Chi phí gia công (trả cho bên nhận gia công, trước thuế)');
  const list = loai === 'NhanGiaCongChoKhach' ? STATE.khachHangList : STATE.nhaCungCapList;
  const idField = loai === 'NhanGiaCongChoKhach' ? 'MaKH' : 'MaNCC';
  const tenField = loai === 'NhanGiaCongChoKhach' ? 'TenKH' : 'TenNCC';
  document.getElementById('fDoiTac').innerHTML = '<option value="">-- Chọn hoặc để trống --</option>' + list.map(d => `<option value="${d[idField]}" data-ten="${thoat(d[tenField])}">${thoat(d[tenField])}</option>`).join('');
}
async function submitPhieuGiaCong() {
  const items = readItemsFrom('gcItemsContainer');
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const data = {
    Loai: document.getElementById('fLoaiGC').value,
    Ngay: document.getElementById('fNgay').value,
    MaDoiTac: doiTacSel.value, TenDoiTac: doiTacOpt ? doiTacOpt.dataset.ten : '',
    MoTaCongViec: document.getElementById('fMoTaCongViec').value.trim(),
    SoLuongSanPham: Number(document.getElementById('fSoLuongSP').value) || 0,
    DonViTinh: document.getElementById('fDonViTinh').value.trim(),
    ChiPhiGiaCong: parseSoTien(document.getElementById('fChiPhiGC').value),
    ThueSuatGiaCong: document.getElementById('fChiPhiGCThueSuat').value,
    NgayHenTra: document.getElementById('fNgayHenTra').value,
    GhiChu: document.getElementById('fGhiChuPhieu').value.trim(),
    TrangThai: 'TiepNhan', items
  };
  if (baoLoiForm([...(!data.MoTaCongViec ? [{ el: 'fMoTaCongViec', msg: 'Nhập mô tả công việc gia công' }] : []), ...loiDongHang('gcItemsContainer', true)])) return;
  if (data.Loai === 'NhanGiaCongChoKhach' && !(await hoiHanMuc(data.MaDoiTac, data.ChiPhiGiaCong + tinhTienThueJS(data.ChiPhiGiaCong, data.ThueSuatGiaCong)))) return;
  return apiCall('saveGiaCong', { data }).then(res => {
    closeModal(); showToast(`Đã lưu phiếu gia công ${res && res.phieu ? maCT(res.phieu) : ''}.`);
    if (res && res.phieu) {
      STATE.giaCongList.unshift(res.phieu);
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawGiaCongTable();
      drawHangHoaTable();
      nhayDong(res.phieu.IDPhieu);
    } else {
      renderGiaCongTable(); renderHangHoaTable();
    }
  }).catch(err => showToast('Lỗi: ' + err.message));
}

// Chỉ cho sửa khi CHƯA xuất hoá đơn điện tử — lý do như phiếu xuất bán. Không cho đổi Loại (Nhận GC / Thuê
// ngoài) khi sửa vì sẽ đổi luôn ý nghĩa DaThu/DaTra — muốn đổi loại thì xoá phiếu rồi tạo lại.
function openSuaPhieuGiaCongForm(idPhieu) {
  const phieu = STATE.giaCongList.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  const isThu = phieu.Loai === 'NhanGiaCongChoKhach';
  apiCall('getGiaCongDetail', { idPhieu }).then(res => {
    const items = res.items || [];
    const list = isThu ? STATE.khachHangList : STATE.nhaCungCapList;
    const idField = isThu ? 'MaKH' : 'MaNCC';
    const tenField = isThu ? 'TenKH' : 'TenNCC';
    const doiTacOptions = list.map(d => `<option value="${d[idField]}" data-ten="${thoat(d[tenField])}" ${d[idField] === phieu.MaDoiTac ? 'selected' : ''}>${thoat(d[tenField])}</option>`).join('');
    const daXongCu = isThu ? (Number(phieu.DaThu) || 0) : (Number(phieu.DaTra) || 0);
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Sửa phiếu gia công ${thoat(maCT(phieu))}</h3>
      <p class="muted">${isThu ? 'Nhận gia công cho khách' : 'Thuê ngoài gia công'} · Chỉ sửa được khi chưa xuất hoá đơn điện tử. Không đổi được loại phiếu ở đây.</p>
      <div class="formGrid">
        <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${phieu.Ngay}"></div>
        <div class="field"><label>${isThu ? 'Khách hàng' : 'Nhà cung cấp gia công'}</label><select id="fDoiTac"><option value="">-- Chọn hoặc để trống --</option>${doiTacOptions}</select></div>
        <div class="field span2"><label>Mô tả công việc gia công</label><textarea id="fMoTaCongViec">${thoat(phieu.MoTaCongViec)}</textarea></div>
        <div class="field"><label>Số lượng sản phẩm</label><input type="number" id="fSoLuongSP" value="${phieu.SoLuongSanPham || 0}"></div>
        <div class="field"><label>Đơn vị tính</label><input id="fDonViTinh" value="${thoat(phieu.DonViTinh)}" placeholder="cái, bộ, tờ..."></div>
        <div class="field"><label>${isThu ? 'Chi phí gia công (thu từ khách, trước thuế)' : 'Chi phí gia công (trả cho bên nhận gia công, trước thuế)'}</label><input type="text" inputmode="numeric" class="moneyInput" id="fChiPhiGC" value="${Math.round(phieu.ChiPhiGiaCongTruocThue || 0).toLocaleString('vi-VN')}"></div>
        <div class="field"><label>Thuế suất</label><select id="fChiPhiGCThueSuat" data-giu-thue="1">${thueSuatOptionsHtml(phieu.ThueSuatGiaCong || thueSuatMacDinh(phieu.Ngay))}</select></div>
        <div class="field"><label>Ngày hẹn trả</label><input type="date" id="fNgayHenTra" value="${phieu.NgayHenTra || ''}"></div>
        <div class="field span2"><label>Ghi chú</label><input id="fGhiChuPhieu" value="${thoat(phieu.GhiChu)}"></div>
      </div>
      <p class="muted" style="margin:12px 0 4px;">Vật tư / nguyên liệu xuất từ kho (nếu có — sẽ tự động trừ tồn kho):</p>
      <div id="gcItemsContainer"></div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(() => submitSuaPhieuGiaCong('${idPhieu}',${daXongCu}))">Lưu thay đổi</button></div>
    `);
    renderItemsTableInto('gcItemsContainer', 'gia_ban');
    items.forEach(it => addItemRowInto('gcItemsContainer', 'gia_ban', it));
    recalcGrandTotalGeneric('gcItemsContainer');
  }).catch(err => showToast('Lỗi: ' + err.message));
}
async function submitSuaPhieuGiaCong(idPhieu, daXongCu) {
  const items = readItemsFrom('gcItemsContainer');
  const doiTacSel = document.getElementById('fDoiTac'); const doiTacOpt = doiTacSel.selectedOptions[0];
  const data = {
    Ngay: document.getElementById('fNgay').value,
    MaDoiTac: doiTacSel.value, TenDoiTac: doiTacOpt ? doiTacOpt.dataset.ten : '',
    MoTaCongViec: document.getElementById('fMoTaCongViec').value.trim(),
    SoLuongSanPham: Number(document.getElementById('fSoLuongSP').value) || 0,
    DonViTinh: document.getElementById('fDonViTinh').value.trim(),
    ChiPhiGiaCong: parseSoTien(document.getElementById('fChiPhiGC').value),
    ThueSuatGiaCong: document.getElementById('fChiPhiGCThueSuat').value,
    NgayHenTra: document.getElementById('fNgayHenTra').value,
    GhiChu: document.getElementById('fGhiChuPhieu').value.trim(), items
  };
  if (baoLoiForm([...(!data.MoTaCongViec ? [{ el: 'fMoTaCongViec', msg: 'Nhập mô tả công việc gia công' }] : []), ...loiDongHang('gcItemsContainer', true)])) return;
  if (items.length && !(await xacNhanDonGiaKhong(items))) return;
  const chiPhiSauThueMoi = data.ChiPhiGiaCong + tinhTienThueJS(data.ChiPhiGiaCong, data.ThueSuatGiaCong), cu = STATE.giaCongList.find(p => p.IDPhieu === idPhieu) || {};
  if (cu.Loai === 'NhanGiaCongChoKhach' && !(await hoiHanMuc(data.MaDoiTac, chiPhiSauThueMoi - (cu.MaDoiTac === data.MaDoiTac ? Number(cu.ChiPhiGiaCong) || 0 : 0)))) return;
  if (daXongCu > chiPhiSauThueMoi + 1) {
    if (!(await xacNhan({ tieuDe: 'Số đã ghi nhận lớn hơn tổng chi phí mới', kieu: 'canhBao',
      noiDung: `Phiếu này đã ghi nhận ${vnd(daXongCu)}, nhưng sau khi sửa tổng chi phí chỉ còn ${vnd(chiPhiSauThueMoi)} — dư ${vnd(daXongCu - chiPhiSauThueMoi)}.\n\nVẫn lưu? Anh tự đối chiếu lại sau.`, nhanDongY: 'Vẫn lưu', nhanHuy: 'Quay lại sửa' }))) return;
  }
  return apiCall('suaPhieuGiaCong', { idPhieu, data }).then(res => {
    closeModal(); showToast('Đã lưu thay đổi phiếu gia công.');
    if (res && res.phieu) {
      const i = STATE.giaCongList.findIndex(p => p.IDPhieu === idPhieu);
      if (i >= 0) STATE.giaCongList[i] = res.phieu;
      mergeTonKhoVaoState(res.tonKhoCapNhat);
      drawGiaCongTable();
      drawHangHoaTable();
    } else {
      renderGiaCongTable(); renderHangHoaTable();
    }
  }).catch(err => {
    const msg = String(err.message || '');
    if (msg.startsWith('DA_XUAT_HOA_DON')) { closeModal(); showToast(msg.replace(/^DA_XUAT_HOA_DON:\s*/, '')); renderGiaCongTable(); return; }
    showToast('Lỗi: ' + msg);
  });
}

function viewPhieuGiaCong(idPhieu) {
  const phieu = STATE.giaCongList.find(p => p.IDPhieu === idPhieu);
  if (!phieu) return;
  apiCall('getGiaCongDetail', { idPhieu }).then(res => {
    const items = res.items || [];
    const isThu = phieu.Loai === 'NhanGiaCongChoKhach';
    const daXong = isThu ? Number(phieu.DaThu) || 0 : Number(phieu.DaTra) || 0;
    const conNo = (Number(phieu.ChiPhiGiaCong) || 0) - daXong;
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Phiếu gia công ${thoat(maCT(phieu))}</h3>
      <p class="muted">${loaiGCLabel(phieu.Loai)} · Ngày: ${fmtDate(phieu.Ngay)} · Đối tác: ${thoat(phieu.TenDoiTac || '—')} · Trạng thái: ${trangThaiGCTag(phieu.TrangThai)} · Mã: ${idPhieu}</p>
      <p><b>Mô tả công việc:</b> ${thoat(phieu.MoTaCongViec || '')}</p>
      <p><b>Số lượng sản phẩm:</b> ${phieu.SoLuongSanPham || 0} ${thoat(phieu.DonViTinh || '')}</p>
      ${items.length ? `<div class="tableWrap"><table class="itemsTable ctPhieu"><thead><tr><th>Vật tư</th><th class="num">SL</th><th>ĐVT</th><th class="num">Đơn giá</th><th class="num">Thuế</th><th class="num">Thành tiền</th></tr></thead>
      <tbody>${items.map(it => `<tr><td>${thoat(it.TenHH)}</td><td class="num" data-label="SL">${fmtSoLuong(it.SoLuong)}</td><td data-label="ĐVT">${thoat(it.DVT)}</td><td class="num" data-label="Đơn giá">${fmtMoney(it.DonGia)}</td><td class="num" data-label="Thuế">${thueSuatLabel(it.ThueSuat || '0')}</td><td class="num" data-label="Thành tiền">${fmtMoney(it.ThanhTienSauThue != null ? it.ThanhTienSauThue : it.ThanhTien)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="grandTotal" style="font-size:13px;font-weight:400;text-align:right;line-height:1.8;">
        Chi phí gia công (trước thuế): <b>${fmtMoney(phieu.ChiPhiGiaCongTruocThue != null ? phieu.ChiPhiGiaCongTruocThue : phieu.ChiPhiGiaCong)}</b> — thuế ${thueSuatLabel(phieu.ThueSuatGiaCong || '0')}<br>
        Tiền thuế GTGT: <b>${fmtMoney(phieu.TienThueGiaCong || 0)}</b><br>
        <span style="font-size:16px;font-weight:800;color:var(--brand-deep);">Tổng thanh toán: ${fmtMoney(phieu.ChiPhiGiaCong)}</span>
      </div>
      ${veKhuThanhToan('giacong', phieu, conNo, `<button class="btn secondary" onclick="inBienBanGiaCong('${idPhieu}')">${ICON_IN} In biên bản</button>`)}
    `);
    sauMoKhuThanhToan();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function openCapNhatTrangThaiGC(idPhieu) {
  const phieu = STATE.giaCongList.find(p => p.IDPhieu === idPhieu);
  const options = ['TiepNhan', 'DangGiaCong', 'HoanThanh', 'DaGiao'];
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Cập nhật trạng thái gia công</h3>
    <div class="formGrid">
      <div class="field span2"><label>Trạng thái</label><select id="fTrangThaiGC">${options.map(o => `<option value="${o}" ${phieu.TrangThai === o ? 'selected' : ''}>${trangThaiGCLabel(o)}</option>`).join('')}</select></div>
      <div class="field span2"><label>Ngày hoàn thành (nếu có)</label><input type="date" id="fNgayHoanThanhGC" value="${phieu.NgayHoanThanh ? formatForInput(phieu.NgayHoanThanh) : ''}"></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuTrangThaiGC('${idPhieu}')">Lưu</button></div>
  `);
}
function luuTrangThaiGC(idPhieu) {
  const trangThai = document.getElementById('fTrangThaiGC').value;
  const ngayHoanThanh = document.getElementById('fNgayHoanThanhGC').value;
  apiCall('capNhatTrangThaiGiaCong', { idPhieu, trangThai, ngayHoanThanh }).then(() => { closeModal(); showToast('Đã cập nhật trạng thái.'); renderGiaCongTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ================= TRA CỨU BẢO HÀNH ================= */
const nhanBaoHanh = x => (x.hetHan ? (x.conHan ? `<span class="tag good">Còn đến ${fmtDate(x.hetHan)}</span>` : `<span class="tag bad">Hết ${fmtDate(x.hetHan)}</span>`) : '<span class="muted">Không có / chưa khai</span>');
let _lanTraBH = 0;
function traBaoHanhUI(e) {
  if (e) e.preventDefault();
  const q = document.getElementById('timBH').value.trim(), w = document.getElementById('kqBaoHanh'), lan = ++_lanTraBH;
  if (q.length < 2) { w.innerHTML = '<p class="muted">Gõ ít nhất 2 ký tự rồi bấm Tra cứu.</p>'; return; }
  w.innerHTML = '<p class="muted">Đang tra…</p>';
  apiCall('traBaoHanh', { tuKhoa: q }).then(r => {
    if (lan !== _lanTraBH) return; // kết quả của lần tra cũ về muộn thì bỏ
    if (!r.ban.length && !r.sua.length) { w.innerHTML = `<p class="muted">Không thấy hàng đã bán hay phiếu sửa chữa nào khớp "${thoat(q)}".</p>`; return; }
    const khach = x => `${thoat(x.tenKH || 'Khách lẻ')}${x.sdt ? `<div class="muted">${thoat(x.sdt)}</div>` : ''}`;
    w.innerHTML = `${r.conNua ? '<p class="muted">Nhiều kết quả, chỉ hiện 100 dòng mới nhất. Gõ cụ thể hơn để thu hẹp.</p>' : ''}
      ${r.ban.length ? `<h3>Hàng đã bán (${r.ban.length})</h3><div class="tableWrap khungDongTra"><table><thead><tr><th>Hàng hoá</th><th>Số máy</th><th>Khách hàng</th><th>Ngày bán</th><th>Phiếu</th><th>Bảo hành</th></tr></thead><tbody>
        ${r.ban.map(x => `<tr><td data-label="Hàng hoá"><span>${thoat(x.ten)}<div class="muted">SL ${fmtSoLuong(x.sl)} ${thoat(x.dvt)}${Number(x.daTra) ? `, đã trả lại ${fmtSoLuong(x.daTra)}` : ''}</div></span></td><td data-label="Số máy">${thoat(x.serial || '—')}</td><td data-label="Khách hàng"><span>${khach(x)}</span></td><td data-label="Ngày bán">${fmtDate(x.ngay)}</td><td data-label="Phiếu"><span>${thoat(x.soCT || x.id)}${x.soHD ? `<div class="muted">HĐ ${thoat(x.soHD)}</div>` : ''}</span></td>
          <td data-label="Bảo hành"><span>${nhanBaoHanh(x)}${x.thang !== '' && x.hetHan ? `<div class="muted">${x.thang} tháng${x.tuDanhMuc ? ', theo danh mục hiện nay' : ''}</div>` : ''}</span></td></tr>`).join('')}</tbody></table></div>` : ''}
      ${r.sua.length ? `<h3>Đã sửa chữa (${r.sua.length})</h3><div class="tableWrap khungDongTra"><table><thead><tr><th>Thiết bị</th><th>Khách hàng</th><th>Ngày xong</th><th>Phiếu</th><th>Bảo hành</th></tr></thead><tbody>
        ${r.sua.map(x => `<tr><td data-label="Thiết bị">${thoat(x.ten || '—')}</td><td data-label="Khách hàng"><span>${khach(x)}</span></td><td data-label="Ngày xong">${fmtDate(x.ngay)}</td><td data-label="Phiếu">${thoat(x.soCT || x.id)}</td><td data-label="Bảo hành">${nhanBaoHanh(x)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }).catch(err => { if (lan === _lanTraBH) { w.innerHTML = ''; showToast('Lỗi: ' + err.message); } });
}
document.getElementById('formBaoHanh').addEventListener('submit', traBaoHanhUI);
