/* ================= CÔNG NỢ ================= */
const quaHanNo = x => x.soNgayQua > 0;
function renderCongNo() {
  hienDangTai('phaiThuWrap', 4); hienDangTai('phaiTraWrap', 4);
  return apiCall('getCongNo').then(res => {
    STATE.congNo = res;
    const tongThu = tongTien(res.phaiThu, x => x.conNo), tongTra = tongTien(res.phaiTra, x => x.conNo), quaThu = res.phaiThu.filter(quaHanNo), quaTra = res.phaiTra.filter(quaHanNo);
    const phuUng = ds => { const s = tongTien(ds, x => x.conLai); return s ? ', ứng trước ' + vnd(s) : ''; };
    veKpi('kpiCongNo', [
      { label: 'Tổng phải thu', val: fmtMoney(tongThu), mau: 'orange', phu: res.phaiThu.length + ' phiếu' + phuUng(res.ungTruocKH) },
      { label: 'Phải thu đã quá hạn', val: fmtMoney(tongTien(quaThu, x => x.conNo)), mau: quaThu.length ? 'red' : 'green', phu: quaThu.length + ' phiếu' },
      // Vai không xem tiền nhà cung cấp thì máy chủ không gửi số -> ẩn thẻ, đừng hiện "0 đ" gây hiểu là không nợ ai.
      ...(coTaiChinh() ? [
        { label: 'Tổng phải trả', val: fmtMoney(tongTra), mau: 'gray', phu: res.phaiTra.length + ' phiếu' + phuUng(res.ungTruocNCC) },
        { label: 'Phải trả đã quá hạn', val: fmtMoney(tongTien(quaTra, x => x.conNo)), mau: quaTra.length ? 'red' : 'green', phu: quaTra.length + ' phiếu' }
      ] : [])
    ]);
    veCanHoan('hoanKhachWrap', res.hoanKhach, 'xuat', 'Đang giữ tiền dư của khách');
    veCanHoan('nccHoanWrap', res.nccHoan, 'nhap', 'Nhà cung cấp đang giữ tiền dư của mình');
    veUngTruoc('ungKHWrap', res.ungTruocKH, 'KH', 'Khách đang ứng trước'); veUngTruoc('ungNCCWrap', res.ungTruocNCC, 'NCC', 'Mình đang ứng trước cho nhà cung cấp');
    veBangNo('KH'); veBangNo('NCC');
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function veBangNo(loaiDT) {
  if (!STATE.congNo) return;
  const kh = loaiDT === 'KH', ds = kh ? STATE.congNo.phaiThu : STATE.congNo.phaiTra, w = document.getElementById(kh ? 'phaiThuWrap' : 'phaiTraWrap'), tim = kh ? 'timNoThu' : 'timNoTra', loc = kh ? 'locNoThu' : 'locNoTra';
  veChipLoc(loc, ds, { quaHan: quaHanNo, chuaHan: x => !quaHanNo(x) });
  if (!ds.length) { w.innerHTML = trangThaiRong({ bieuTuong: 'tick', tieuDe: kh ? 'Không có khoản phải thu' : 'Không có khoản phải trả', moTa: kh ? 'Khách đã thanh toán đủ mọi phiếu.' : 'Đã thanh toán đủ cho nhà cung cấp.' }); return; }
  const hien = locDanhSach(ds, tim, loc, x => [x.doiTac, x.soCT, x.idPhieu, x.loai].join(' '), (x, l) => quaHanNo(x) === (l === 'quaHan'));
  if (!hien.length) { w.innerHTML = trangThaiKhongKhop(tim, loc); return; }
  w.innerHTML = `<table><thead><tr><th>Ngày</th><th>${kh ? 'Khách hàng' : 'Đối tác'}</th><th>Loại</th><th>Hạn trả</th><th>Tổng tiền</th><th>${kh ? 'Đã thu' : 'Đã trả'}</th><th>Còn nợ</th><th></th></tr></thead><tbody>
    ${hien.map(x => `<tr><td>${fmtDate(x.ngay)}<div class="muted soCTNho">${thoat(x.soCT || '')}</div></td><td>${thoat(x.doiTac || (kh ? 'Khách lẻ' : '—'))}<div class="chiMobi">Còn nợ <b>${fmtMoney(x.conNo)}</b>${quaHanNo(x) ? `, quá ${x.soNgayQua} ngày` : ''}</div></td><td><span class="tag info">${x.loai}</span></td><td>${nhanHan(x.han, x.soNgayQua)}</td>
      <td>${fmtMoney(x.tongTien)}</td><td>${fmtMoney(kh ? x.daNhan : x.daTra)}</td><td><span class="tag ${quaHanNo(x) ? 'bad' : 'warn'}">${fmtMoney(x.conNo)}</span></td>
      <td class="rowActions"><button class="iconBtn" title="Xem phiếu" onclick="moXemPhieu('${LOAI_PHIEU_CUA_BANG[BANG_CUA_LOAI[x.loai]]}','${x.idPhieu}')">${ICON_XEM}</button><button class="btn secondary small" onclick="${x.khoa ? `moThuNo('${loaiDT}','${oJS(x.khoa)}','${x.idPhieu}')` : `moXemPhieu('${LOAI_PHIEU_CUA_BANG[BANG_CUA_LOAI[x.loai]]}','${x.idPhieu}')`}">${kh ? 'Thu tiền' : 'Trả tiền'}</button></td></tr>`).join('')}
  </tbody></table>`;
}
function veUngTruoc(idWrap, ds, loaiDT, tieuDe) {
  document.getElementById(idWrap).innerHTML = !ds.length ? '' : `<div class="panel khungUng"><h3>${tieuDe}</h3><div class="tableWrap"><table><thead><tr><th>${DT_UI[loaiDT].Ten}</th><th>Còn lại</th><th></th></tr></thead><tbody>
    ${ds.map(x => `<tr><td>${thoat(x.ten)}</td><td>${fmtMoney(x.conLai)}</td><td class="rowActions"><button class="btn secondary small" onclick="moThuNo('${loaiDT}','${thoat(x.ma)}',null,'UngTruoc')">Trừ vào phiếu</button><button class="btn secondary small" data-quyen="tc" onclick="moHoanUng('${loaiDT}','${thoat(x.ma)}')">${loaiDT === 'KH' ? 'Trả lại khách' : 'Nhận lại tiền'}</button></td></tr>`).join('')}</tbody></table></div></div>`;
}

function veCanHoan(idWrap, ds, loaiPhieu, tieuDe) {
  const w = document.getElementById(idWrap);
  w.innerHTML = !ds || !ds.length ? '' : `<div class="panel canhBao"><h3>${tieuDe}</h3><div class="tableWrap"><table><thead><tr><th>Ngày</th><th>Đối tác</th><th>Phiếu gốc</th><th>Tiền dư</th><th></th></tr></thead><tbody>
    ${ds.map(x => `<tr><td>${fmtDate(x.ngay)}</td><td>${thoat(x.doiTac || '—')}</td><td>${thoat(x.soCT || x.idPhieu)}</td><td>${fmtMoney(x.canHoan)}</td><td class="rowActions"><button class="btn secondary small" onclick="moPhieuCanHoan('${loaiPhieu}','${thoat(x.idPhieu)}')">Xử lý</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
// Phiếu cần hoàn có thể đã cũ, chưa nằm trong danh sách đang tải -> lấy từ máy chủ trước khi mở.
function moPhieuCanHoan(loaiPhieu, idPhieu) {
  const loai = loaiTraCua(loaiPhieu);
  apiCall('getPhieuDeTra', { loai, idPhieu }).then(res => { capNhatPhieuGoc(loai, res.phieu); viewPhieuNhapXuat(loaiPhieu, idPhieu); }).catch(err => showToast('Lỗi: ' + err.message));
}

/* ================= SỔ QUỸ ================= */
const NHOM_MUC_THU_LABEL = { BanHang: 'Bán hàng', SuaChua: 'Sửa chữa', GiaCong: 'Gia công', ThuKhac: 'Thu khác' };
const NHOM_MUC_CHI_LABEL = { MuaHang: 'Mua hàng', Luong: 'Lương nhân viên', ThueMatBang: 'Thuê mặt bằng', DienNuoc: 'Điện nước', HoaHong: 'Hoa hồng', ChiKhac: 'Chi khác' };
function nhomMucLabel(loai, nhomMuc) { return (loai === 'Thu' ? NHOM_MUC_THU_LABEL : NHOM_MUC_CHI_LABEL)[nhomMuc] || { GiaCong: 'Gia công', HoanTienKhach: 'Hoàn tiền khách trả hàng', NccHoanTien: 'Nhà cung cấp hoàn tiền', KhachUngTruoc: 'Khách ứng trước', UngTruocNCC: 'Ứng trước cho nhà cung cấp', TraLaiUngTruoc: 'Trả lại tiền khách ứng trước', NccTraLaiUng: 'Nhà cung cấp trả lại tiền ứng trước' }[nhomMuc] || nhomMuc; }
function phuongThucLabel(pt) { return { TienMat: 'Tiền mặt', ChuyenKhoan: 'Chuyển khoản', The: 'Thẻ' }[pt] || pt; }
const TEN_BANG_GOC = { XuatBan: 'Xuất bán', NhapKho: 'Nhập kho', SuaChua: 'Sửa chữa', GiaCong: 'Gia công', UngTruoc: 'Ứng trước' };
const laUng = r => /^UngTruoc:/.test(r.NguonGoc || '');
const soPhieuGoc = r => (laUng(r) ? 'tiền ứng trước' : r.SoCTGoc || String(r.NguonGoc || '').split(':')[1] || '');
function nguonGocLabel(r) {
  if (laChuaKhop(r)) return '<span class="tag bad">Chưa khớp phiếu</span>';
  if (!r.NguonGoc || r.NguonGoc === 'TuDo') return '<span class="muted">Nhập tay</span>';
  const nhom = r.CacDong || [r], doiTac = r.DoiTacGoc ? `<br><span class="muted">${thoat(r.DoiTacGoc)}</span>` : '';
  if (nhom.length > 1) { const p = nhom.map(soPhieuGoc); return `<span title="${thoat(p.join(', '))}">${thoat(p.slice(0, 3).join(', '))}${p.length > 3 ? ` và ${p.length - 3} khoản khác` : ''}</span>${doiTac}`; }
  return `${TEN_BANG_GOC[r.NguonGoc.split(':')[0]] || ''} <span class="muted">${laUng(r) ? '' : thoat(soPhieuGoc(r))}</span>${r.MoCoi ? ' <span class="tag bad">phiếu đã xoá</span>' : doiTac}`;
}
// Một phiếu thu/chi trả cho nhiều phiếu hàng nằm ở nhiều dòng sổ: gộp lại thành 1 dòng để xem, in và huỷ.
function gopPhieuQuy(list) {
  const kq = [], theo = {};
  list.forEach(r => {
    const n = r.MaNhom && theo[r.MaNhom];
    if (n) { n.CacDong.push(r); n.SoTien += Number(r.SoTien) || 0; return; }
    const x = { SoTien: Number(r.SoTien) || 0, CacDong: [r] }; if (r.MaNhom) theo[r.MaNhom] = x; kq.push(x);
  });
  // Sổ quỹ xếp mới trước cũ sau nên các dòng trong 1 phiếu bị ngược: trả về đúng thứ tự lúc lập.
  return kq.map(x => { if (x.CacDong.length > 1 && x.CacDong[0].IDPhieu !== x.CacDong[0].MaNhom) x.CacDong.reverse(); return { ...x.CacDong[0], ...x }; });
}
// Tiền ngân hàng báo về mà nội dung không khớp phiếu nào.
const laChuaKhop = r => r.Loai === 'Thu' && r.NhomMuc === 'ThuKhac' && (!r.NguonGoc || r.NguonGoc === 'TuDo') && String(r.MoTa || '').startsWith('[Chưa khớp tự động]');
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
  const nhom = gopPhieuQuy(STATE.soQuyList.filter(x => x.IDPhieu === idPhieu || (r.MaNhom && x.MaNhom === r.MaNhom)))[0];
  const laThu = r.Loai === 'Thu';
  const ok = await xacNhan({
    tieuDe: laThu ? 'Huỷ khoản thu này?' : 'Huỷ khoản chi này?', kieu: 'nguyHiem', nhanDongY: 'Huỷ khoản này', nhanHuy: 'Giữ lại',
    noiDung: `${maCT(r)} — ${fmtDate(r.Ngay)} — ${vnd(nhom.SoTien)} — ${nhom.CacDong.map(soPhieuGoc).join(', ')}\n\n` + (String(r.MoTa || '').startsWith('[Chưa khớp tự động]') ? 'Khoản này do ngân hàng báo về: huỷ là gỡ khỏi phiếu, tiền vẫn nằm ở Sổ quỹ dưới dạng chưa khớp. Công nợ của phiếu tăng lại.' : laUng(r) && nhom.CacDong.length === 1 ? 'Dòng này bị xoá khỏi Sổ quỹ và tiền ứng trước của đối tác đổi theo.' : nhom.CacDong.length > 1 ? `Phiếu này gồm ${nhom.CacDong.length} khoản, huỷ là huỷ cả ${nhom.CacDong.length}. Công nợ của các phiếu tăng lại.` : r.MoCoi
      ? 'Phiếu này đã bị xoá, khoản tiền đang nằm lại trong Sổ quỹ. Huỷ để số dư quỹ đúng.'
      : ['HoanTienKhach', 'NccHoanTien'].includes(r.NhomMuc) ? 'Đây là tiền hoàn của hàng trả lại. Dòng này bị xoá khỏi Sổ quỹ và phiếu gốc trở lại trạng thái chưa hoàn tiền.'
      : `Dòng này bị xoá khỏi Sổ quỹ và số "${laThu ? 'đã thu' : 'đã trả'}" trên phiếu giảm tương ứng. Công nợ của phiếu tăng lại.`)
  });
  if (!ok) return;
  apiCall('huyThanhToan', { idPhieu }).then(res => { showToast(res && res.traVe ? 'Đã gỡ khỏi phiếu, khoản tiền trở lại chưa khớp.' : 'Đã huỷ khoản thanh toán.'); renderSoQuy(); }).catch(err => showToast('Lỗi: ' + err.message));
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

    drawSoQuyTable();
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function drawSoQuyTable() {
    const list = STATE.soQuyList || [];
    const wrap = document.getElementById('soQuyTableWrap');
    if (!list.length) { wrap.innerHTML = trangThaiRong({ bieuTuong: 'vi', tieuDe: 'Chưa có khoản thu chi trong khoảng đã chọn', moTa: 'Đổi khoảng ngày ở trên, hoặc ghi nhận một khoản mới.', nhan: '+ Thu nợ khách', hanhDong: "document.getElementById('btnThuNo').click()" }); return; }
    // Tìm trên các phiếu đã tải theo bộ lọc ngày/loại ở trên; thẻ tổng phía trên không đổi theo ô tìm.
    const q = boDau(document.getElementById('timQuy').value.trim());
    const gop = gopPhieuQuy(list).filter(r => !q || boDau([r.SoCT, r.MoTa, r.DoiTacGoc, r.SoTien, fmtMoney(r.SoTien), ...r.CacDong.flatMap(x => [nhomMucLabel(x.Loai, x.NhomMuc), soPhieuGoc(x)])].join(' ')).includes(q));
    if (!gop.length) { wrap.innerHTML = trangThaiKhongKhop('timQuy', ''); return; }
    wrap.innerHTML = `<table><thead><tr><th>Ngày</th><th>Loại</th><th>Nhóm mục</th><th>Số tiền</th><th>Phương thức</th><th>Nguồn gốc</th><th>Ghi chú</th><th></th></tr></thead><tbody>
      ${gop.map(r => `<tr>
        <td>${oNgayCT(r)}</td>
        <td>${r.Loai === 'Thu' ? '<span class="tag good">Thu</span>' : '<span class="tag bad">Chi</span>'}<div class="chiMobi">${fmtMoney(r.SoTien)}</div></td>
        <td>${[...new Set(r.CacDong.map(x => nhomMucLabel(x.Loai, x.NhomMuc)))].join(', ')}</td>
        <td>${fmtMoney(r.SoTien)}</td>
        <td>${phuongThucLabel(r.PhuongThuc)}</td>
        <td>${nguonGocLabel(r)}</td>
        <td class="muted">${thoat(r.MoTa || '')}</td>
        <td class="rowActions"><button class="iconBtn" title="In phiếu ${r.Loai === 'Thu' ? 'thu' : 'chi'}" onclick="inPhieuThuChi('${r.IDPhieu}')">${ICON_IN}</button>${laChuaKhop(r) && !daKhoaSo(r.Ngay) ? `<button class="btn secondary small" onclick="moGanKhoan('${r.IDPhieu}')">Gán vào phiếu</button>` : ''}${nutXoaKhoanQuy(r)}</td>
      </tr>`).join('')}
    </tbody></table>`;
}
document.getElementById('timQuy').addEventListener('input', drawSoQuyTable);

function moFormThuChi(loai) {
  const danhSachNhom = loai === 'Thu' ? NHOM_MUC_THU_LABEL : NHOM_MUC_CHI_LABEL;
  const nhomOptions = Object.keys(danhSachNhom).map(k => `<option value="${k}">${danhSachNhom[k]}</option>`).join('');
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${loai === 'Thu' ? 'Thu khác' : 'Chi khác'}</h3>
    <p class="muted">${loai === 'Thu' ? 'Tiền khách trả nợ hoặc đặt cọc thì ghi ở nút Thu nợ khách, công nợ mới giảm.' : 'Tiền trả nhà cung cấp thì ghi ở nút Trả nợ nhà cung cấp, công nợ mới giảm.'}</p>
    <div class="formGrid">
      <div class="field"><label>Ngày</label><input type="date" id="fNgay" value="${todayISO()}"></div>
      <div class="field"><label>Nhóm mục</label><select id="fNhomMuc">${nhomOptions}</select></div>
      <div class="field"><label>Số tiền</label><input type="text" inputmode="numeric" class="moneyInput" id="fSoTien" placeholder="Số tiền" data-so-duong="Nhập số tiền lớn hơn 0"></div>
      <div class="field"><label>Phương thức</label><select id="fPhuongThuc"><option value="TienMat">Tiền mặt</option><option value="ChuyenKhoan">Chuyển khoản</option><option value="The">Thẻ</option></select></div>
      <div class="field span2"><label>Ghi chú</label><input id="fMoTa" placeholder="VD: Lương tháng 8, tiền điện T8..."></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="luuMotLan(() => submitThuChi('${loai}'))">Lưu</button></div>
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
  return apiCall('saveThuChi', { data }).then(res => {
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

[['timNoThu', 'input', 'KH'], ['locNoThu', 'change', 'KH'], ['timNoTra', 'input', 'NCC'], ['locNoTra', 'change', 'NCC']].forEach(([id, sk, l]) => document.getElementById(id).addEventListener(sk, () => veBangNo(l)));
