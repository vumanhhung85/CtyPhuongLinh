/* ================= CÔNG NỢ ================= */
function renderCongNo() {
  hienDangTai('phaiThuWrap', 4); hienDangTai('phaiTraWrap', 4);
  apiCall('getCongNo').then(res => {
    const tongThu = tongTien(res.phaiThu, x => x.conNo), tongTra = tongTien(res.phaiTra, x => x.conNo);
    veKpi('kpiCongNo', [
      { label: 'Tổng phải thu', val: fmtMoney(tongThu), mau: 'orange', phu: res.phaiThu.length + ' phiếu' },
      { label: 'Tổng phải trả', val: fmtMoney(tongTra), mau: 'gray', phu: res.phaiTra.length + ' phiếu' },
      { label: 'Chênh lệch (thu − trả)', val: fmtMoney(tongThu - tongTra), mau: tongThu - tongTra >= 0 ? 'green' : 'red' }
    ]);
    veCanHoan('hoanKhachWrap', res.hoanKhach, 'xuat', 'Phải hoàn tiền cho khách trả hàng');
    veCanHoan('nccHoanWrap', res.nccHoan, 'nhap', 'Nhà cung cấp còn phải hoàn tiền hàng trả');
    const thuWrap = document.getElementById('phaiThuWrap');
    if (!res.phaiThu.length) { thuWrap.innerHTML = trangThaiRong({ bieuTuong: 'tick', tieuDe: 'Không có khoản phải thu', moTa: 'Khách đã thanh toán đủ mọi phiếu.' }); }
    else {
      thuWrap.innerHTML = `<table><thead><tr><th>Loại</th><th>Ngày</th><th>Khách hàng</th><th>Tổng tiền</th><th>Đã thu</th><th>Còn nợ</th></tr></thead><tbody>
        ${res.phaiThu.map(x => `<tr><td><span class="tag info">${x.loai}</span></td><td>${fmtDate(x.ngay)}</td><td>${x.doiTac || 'Khách lẻ'}</td><td>${fmtMoney(x.tongTien)}</td><td>${fmtMoney(x.daNhan)}</td><td><span class="tag warn">${fmtMoney(x.conNo)}</span></td></tr>`).join('')}
      </tbody></table>`;
    }
    const traWrap = document.getElementById('phaiTraWrap');
    if (!res.phaiTra.length) { traWrap.innerHTML = trangThaiRong({ bieuTuong: 'tick', tieuDe: 'Không có khoản phải trả', moTa: 'Đã thanh toán đủ cho nhà cung cấp.' }); }
    else {
      traWrap.innerHTML = `<table><thead><tr><th>Loại</th><th>Ngày</th><th>Đối tác</th><th>Tổng tiền</th><th>Đã trả</th><th>Còn nợ</th></tr></thead><tbody>
        ${res.phaiTra.map(n => `<tr><td><span class="tag info">${n.loai}</span></td><td>${fmtDate(n.ngay)}</td><td>${n.doiTac || '—'}</td><td>${fmtMoney(n.tongTien)}</td><td>${fmtMoney(n.daTra)}</td><td><span class="tag bad">${fmtMoney(n.conNo)}</span></td></tr>`).join('')}
      </tbody></table>`;
    }
  }).catch(err => showToast('Lỗi: ' + err.message));
}

function veCanHoan(idWrap, ds, loaiPhieu, tieuDe) {
  const w = document.getElementById(idWrap);
  w.innerHTML = !ds || !ds.length ? '' : `<div class="panel canhBao"><h3>${tieuDe}</h3><div class="tableWrap"><table><thead><tr><th>Ngày</th><th>Đối tác</th><th>Phiếu gốc</th><th>Số tiền phải hoàn</th><th></th></tr></thead><tbody>
    ${ds.map(x => `<tr><td>${fmtDate(x.ngay)}</td><td>${thoat(x.doiTac || '—')}</td><td>${thoat(x.idPhieu)}</td><td>${fmtMoney(x.canHoan)}</td><td class="rowActions"><button class="btn secondary small" onclick="moPhieuCanHoan('${loaiPhieu}','${thoat(x.idPhieu)}')">Ghi hoàn tiền</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
// Phiếu cần hoàn có thể đã cũ, chưa nằm trong danh sách đang tải -> lấy từ máy chủ trước khi mở.
function moPhieuCanHoan(loaiPhieu, idPhieu) {
  const loai = loaiTraCua(loaiPhieu);
  apiCall('getPhieuDeTra', { loai, idPhieu }).then(res => { capNhatPhieuGoc(loai, res.phieu); viewPhieuNhapXuat(loaiPhieu, idPhieu); }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ================= SỔ QUỸ ================= */
const NHOM_MUC_THU_LABEL = { BanHang: 'Bán hàng', SuaChua: 'Sửa chữa', GiaCong: 'Gia công', ThuKhac: 'Thu khác' };
const NHOM_MUC_CHI_LABEL = { MuaHang: 'Mua hàng', Luong: 'Lương nhân viên', ThueMatBang: 'Thuê mặt bằng', DienNuoc: 'Điện nước', HoaHong: 'Hoa hồng', ChiKhac: 'Chi khác' };
function nhomMucLabel(loai, nhomMuc) { return (loai === 'Thu' ? NHOM_MUC_THU_LABEL : NHOM_MUC_CHI_LABEL)[nhomMuc] || { GiaCong: 'Gia công', HoanTienKhach: 'Hoàn tiền khách trả hàng', NccHoanTien: 'Nhà cung cấp hoàn tiền' }[nhomMuc] || nhomMuc; }
function phuongThucLabel(pt) { return { TienMat: 'Tiền mặt', ChuyenKhoan: 'Chuyển khoản', The: 'Thẻ' }[pt] || pt; }
function nguonGocLabel(ng, r) {
  if (!ng || ng === 'TuDo') return '<span class="muted">Nhập tay</span>';
  const [sheet, id] = ng.split(':');
  const map = { XuatBan: 'Xuất bán', NhapKho: 'Nhập kho', SuaChua: 'Sửa chữa', GiaCong: 'Gia công' };
  const them = r && r.MoCoi ? ' <span class="tag bad">phiếu đã xoá</span>' : (r && r.DoiTacGoc ? `<br><span class="muted">${thoat(r.DoiTacGoc)}</span>` : '');
  return `${map[sheet] || sheet} <span class="muted">${id || ''}</span>${them}`;
}
// Khoản thu/chi gắn với phiếu: Admin huỷ được khi ghi nhầm (hoặc để xoá phiếu). Khoản nhập tay thì xoá như cũ.
function nutXoaKhoanQuy(r) {
  if (daKhoaSo(r.Ngay)) return oKhoaSo();
  if (r.NguonGoc === 'TuDo') return `<button class="iconBtn iconDanger" title="Xoá" onclick="xoaThuChiUI('${r.IDPhieu}')">${ICON_XOA}</button>`;
  if (!STATE.user || STATE.user.vaiTro !== 'Admin') return '';
  return `<button class="iconBtn iconDanger" title="Huỷ khoản thanh toán" onclick="huyThanhToanUI('${r.IDPhieu}')">${ICON_XOA}</button>`;
}
async function huyThanhToanUI(idPhieu) {
  const r = (STATE.soQuyList || []).find(x => x.IDPhieu === idPhieu);
  if (!r) return;
  const [, maPhieu] = String(r.NguonGoc).split(':');
  const laThu = r.Loai === 'Thu';
  const ok = await xacNhan({
    tieuDe: laThu ? 'Huỷ khoản thu này?' : 'Huỷ khoản chi này?', kieu: 'nguyHiem', nhanDongY: 'Huỷ khoản này', nhanHuy: 'Giữ lại',
    noiDung: `${fmtDate(r.Ngay)} — ${vnd(r.SoTien)} — phiếu ${maPhieu}\n\n` + (r.MoCoi
      ? 'Phiếu này đã bị xoá, khoản tiền đang nằm lại trong Sổ quỹ. Huỷ để số dư quỹ đúng.'
      : ['HoanTienKhach', 'NccHoanTien'].includes(r.NhomMuc) ? 'Đây là tiền hoàn của hàng trả lại. Dòng này bị xoá khỏi Sổ quỹ và phiếu gốc trở lại trạng thái chưa hoàn tiền.'
      : `Dòng này bị xoá khỏi Sổ quỹ và số "${laThu ? 'đã thu' : 'đã trả'}" trên phiếu giảm tương ứng. Công nợ của phiếu tăng lại.`)
  });
  if (!ok) return;
  apiCall('huyThanhToan', { idPhieu }).then(() => { showToast('Đã huỷ khoản thanh toán.'); renderSoQuy(); }).catch(err => showToast('Lỗi: ' + err.message));
}

(function initQuyDates() {
  const now = new Date();
  document.getElementById('quyTuNgay').value = ngayISO(new Date(now.getFullYear(), now.getMonth(), 1));
  document.getElementById('quyDenNgay').value = todayISO();
})();
document.getElementById('btnLocQuy').addEventListener('click', renderSoQuy);

/* ================= QR CHUYỂN KHOẢN NHẬN TIỀN ================= */
// Hiện mã QR VietQR (dùng dịch vụ ảnh miễn phí img.vietqr.io — phù hợp vì chỉ tạo 1 mã QR/lần xem
// phiếu, không phải sinh hàng loạt) với số tiền = còn nợ, nội dung = đúng mã phiếu để hệ thống SePay tự
// động khớp và đánh dấu đã thanh toán khi khách chuyển khoản (xem Cài đặt > QR chuyển khoản tự động).
function taoKhungQR(idPhieu, soTien) {
  const el = document.getElementById('qrBox_' + idPhieu);
  if (!el) return;
  apiCall('getThongTinNganHang').then(c => {
    if (!c.bankBin || !c.bankAccountNumber) {
      el.innerHTML = '<p class="muted">Chưa cấu hình tài khoản ngân hàng (Admin vào Cài đặt để bật QR tự động).</p>';
      return;
    }
    const url = `https://img.vietqr.io/image/${encodeURIComponent(c.bankBin)}-${encodeURIComponent(c.bankAccountNumber)}-compact2.png?amount=${Math.round(soTien)}&addInfo=${encodeURIComponent(idPhieu)}&accountName=${encodeURIComponent(c.bankAccountName || '')}`;
    el.innerHTML = `<img src="${url}" alt="QR chuyển khoản" style="width:220px;max-width:100%;border-radius:10px;border:1px solid var(--line);">
      <p class="muted" style="margin-top:6px;">Nội dung CK: <b>${idPhieu}</b> — hệ thống sẽ tự đánh dấu đã thanh toán khi nhận được tiền đúng nội dung này.</p>`;
  }).catch(() => { el.innerHTML = '<p class="muted">Không tải được mã QR.</p>'; });
}
function toggleQR(idPhieu, soTien) {
  const el = document.getElementById('qrBox_' + idPhieu);
  if (!el) return;
  const dangAn = el.style.display === 'none' || !el.innerHTML;
  el.style.display = dangAn ? 'block' : 'none';
  if (dangAn && !el.innerHTML) taoKhungQR(idPhieu, soTien);
}

function renderSoQuy() {
  hienDangTai('soQuyTableWrap');
  Promise.all([apiCall('getSoDuQuy'), apiCall('getSoQuyList', {
    tuNgay: document.getElementById('quyTuNgay').value,
    denNgay: document.getElementById('quyDenNgay').value,
    loai: document.getElementById('quyLocLoai').value,
    phuongThuc: document.getElementById('quyLocPT').value
  })]).then(([soDu, list]) => {
    STATE.soQuyList = list; // dùng khi in phiếu thu/chi
    veKpi('soQuyCards', [
      { label: 'Số dư tiền mặt', val: fmtMoney(soDu.tienMat.soDu), mau: soDu.tienMat.soDu < 0 ? 'red' : 'blue' },
      { label: 'Số dư chuyển khoản', val: fmtMoney(soDu.chuyenKhoan.soDu), mau: soDu.chuyenKhoan.soDu < 0 ? 'red' : 'navy' },
      { label: 'Số dư thẻ', val: fmtMoney(soDu.the.soDu), mau: soDu.the.soDu < 0 ? 'red' : 'teal' },
      { label: 'Tổng thu (theo bộ lọc)', val: fmtMoney(list.filter(r => r.Loai === 'Thu').reduce((s, r) => s + Number(r.SoTien), 0)), mau: 'green' },
      { label: 'Tổng chi (theo bộ lọc)', val: fmtMoney(list.filter(r => r.Loai === 'Chi').reduce((s, r) => s + Number(r.SoTien), 0)), mau: 'orange' }
    ]);

    const wrap = document.getElementById('soQuyTableWrap');
    if (!list.length) { wrap.innerHTML = trangThaiRong({ bieuTuong: 'vi', tieuDe: 'Chưa có khoản thu chi trong khoảng đã chọn', moTa: 'Đổi khoảng ngày ở trên, hoặc ghi nhận một khoản mới.', nhan: '+ Thu tiền', hanhDong: "document.getElementById('btnThuTien').click()" }); return; }
    wrap.innerHTML = `<table><thead><tr><th>Ngày</th><th>Loại</th><th>Nhóm mục</th><th>Số tiền</th><th>Phương thức</th><th>Nguồn gốc</th><th>Ghi chú</th><th></th></tr></thead><tbody>
      ${list.map(r => `<tr>
        <td>${fmtDate(r.Ngay)}</td>
        <td>${r.Loai === 'Thu' ? '<span class="tag good">Thu</span>' : '<span class="tag bad">Chi</span>'}</td>
        <td>${nhomMucLabel(r.Loai, r.NhomMuc)}</td>
        <td>${fmtMoney(r.SoTien)}</td>
        <td>${phuongThucLabel(r.PhuongThuc)}</td>
        <td>${nguonGocLabel(r.NguonGoc, r)}</td>
        <td class="muted">${r.MoTa || ''}</td>
        <td class="rowActions"><button class="iconBtn" title="In phiếu ${r.Loai === 'Thu' ? 'thu' : 'chi'}" onclick="inPhieuThuChi('${r.IDPhieu}')">${ICON_IN}</button>${nutXoaKhoanQuy(r)}</td>
      </tr>`).join('')}
    </tbody></table>`;
  }).catch(err => showToast('Lỗi: ' + err.message));
}

function moFormThuChi(loai) {
  const danhSachNhom = loai === 'Thu' ? NHOM_MUC_THU_LABEL : NHOM_MUC_CHI_LABEL;
  const nhomOptions = Object.keys(danhSachNhom).map(k => `<option value="${k}">${danhSachNhom[k]}</option>`).join('');
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${loai === 'Thu' ? '+ Thu tiền' : '+ Chi tiền'}</h3>
    <div class="formGrid">
      <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${todayISO()}"></div>
      <div class="field"><label>Nhóm mục</label><select id="fNhomMuc">${nhomOptions}</select></div>
      <div class="field"><label>Số tiền</label><input type="text" inputmode="numeric" class="moneyInput" id="fSoTien" placeholder="Số tiền" data-so-duong="Nhập số tiền lớn hơn 0"></div>
      <div class="field"><label>Phương thức</label><select id="fPhuongThuc"><option value="TienMat">Tiền mặt</option><option value="ChuyenKhoan">Chuyển khoản</option><option value="The">Thẻ</option></select></div>
      <div class="field span2"><label>Ghi chú</label><input id="fMoTa" placeholder="VD: Lương tháng 8, tiền điện T8..."></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="submitThuChi('${loai}')">Lưu</button></div>
  `);
}
document.getElementById('btnThuTien').addEventListener('click', () => moFormThuChi('Thu'));
document.getElementById('btnChiTien').addEventListener('click', () => moFormThuChi('Chi'));

function submitThuChi(loai) {
  const soTien = parseSoTien(document.getElementById('fSoTien').value);
  const loi = [];
  if (!document.getElementById('fNgay').value) loi.push({ el: 'fNgay', msg: 'Chọn ngày' });
  if (soTien <= 0) loi.push({ el: 'fSoTien', msg: 'Nhập số tiền lớn hơn 0' });
  if (baoLoiForm(loi)) return;
  const data = {
    Loai: loai, Ngay: document.getElementById('fNgay').value,
    NhomMuc: document.getElementById('fNhomMuc').value, SoTien: soTien,
    PhuongThuc: document.getElementById('fPhuongThuc').value,
    MoTa: document.getElementById('fMoTa').value.trim()
  };
  apiCall('saveThuChi', { data }).then(res => {
    closeModal();
    showToast(`Đã ghi nhận ${loai === 'Thu' ? 'khoản thu' : 'khoản chi'}.`, res && res.idPhieu ? { nhan: 'Hoàn tác', ms: 9000, fn: () => hoanTacThuChi(res.idPhieu) } : undefined);
    renderSoQuy();
    if (res && res.idPhieu) setTimeout(() => nhayDong(res.idPhieu), 500); // chờ bảng tải xong rồi mới nháy
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function hoanTacThuChi(idPhieu) {
  apiCall('xoaThuChi', { idPhieu }).then(() => { showToast('Đã hoàn tác: khoản vừa ghi đã bị xoá.'); renderSoQuy(); }).catch(err => showToast('Lỗi: không hoàn tác được — ' + err.message));
}
async function xoaThuChiUI(idPhieu) {
  const r = (STATE.soQuyList || []).find(x => x.IDPhieu === idPhieu);
  if (!(await xacNhan({ tieuDe: 'Xoá khoản thu chi này?', kieu: 'nguyHiem',
    noiDung: `${r ? `${fmtDate(r.Ngay)} — ${r.Loai === 'Thu' ? 'Thu' : 'Chi'} ${vnd(r.SoTien)}${r.MoTa ? ' — ' + r.MoTa : ''}\n\n` : ''}Số dư quỹ sẽ được tính lại. Khoản đã xoá không khôi phục được.`, nhanDongY: 'Xoá khoản này' }))) return;
  apiCall('xoaThuChi', { idPhieu }).then(() => { showToast('Đã xoá.'); renderSoQuy(); }).catch(err => showToast('Lỗi: ' + err.message));
}
