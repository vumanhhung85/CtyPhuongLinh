/* ================= BÁO CÁO CHỐT SỔ: đối chiếu công nợ, nhập – xuất – tồn, thẻ kho, sổ quỹ =================
   Cả 3 báo cáo chỉ ĐỌC số liệu. Số hiển thị, số in và số xuất Excel cùng lấy từ 1 kết quả máy chủ trả về. */
const BC = { dsDoiTac: null, doiTac: null, dc: null, nxt: null, quy: null, luot: {} };
const soVN = n => (Math.round(Number(n) || 0) || 0).toLocaleString('vi-VN');
const slVN = n => n ? fmtSoLuong(n) : '';
const tienO = n => n ? soVN(n) : '';
const ngayKyBC = ct => (ct.NoiLap ? escIn(ct.NoiLap) + ', ' : '') + ngayChu(todayISO());
// Số chứng từ không cho ngắt giữa chừng khi in.
const oMaCT = ma => `<td style="white-space:nowrap">${escIn(ma)}</td>`;
const chuKyBC = (tu, den) => `Từ ngày ${tu ? ngaySo(tu) : '…'} đến ngày ${den ? ngaySo(den) : '…'}`;
// Mỗi báo cáo đánh số lượt tải: kết quả về muộn của lần bấm trước không được đè lần bấm sau.
function luotMoi(ten) { BC.luot[ten] = (BC.luot[ten] || 0) + 1; const l = BC.luot[ten]; return () => BC.luot[ten] === l; }
function batNutBC(ids, bat) { ids.forEach(id => { document.getElementById(id).disabled = !bat; }); }
function khoangNgayBC(tienTo) {
  return { tuNgay: document.getElementById(tienTo + 'TuNgay').value, denNgay: document.getElementById(tienTo + 'DenNgay').value };
}
// Ô tìm trong bảng dài: ẩn dòng không khớp (dòng đầu kỳ / tổng cộng luôn giữ).
function locDongBang(input) {
  const wrap = document.getElementById(input.dataset.bang);
  const q = boDau(input.value).trim();
  wrap.querySelectorAll('tbody tr').forEach(tr => { tr.style.display = !q || boDau(tr.textContent).includes(q) ? '' : 'none'; });
}

async function taiExcelBC(tenFile, tenSheet, dong, rong) {
  try {
    await caiThuVien('xlsx');
    const ws = XLSX.utils.aoa_to_sheet(dong);
    ws['!cols'] = rong.map(wch => ({ wch }));
    Object.keys(ws).forEach(k => { const o = ws[k]; if (k[0] !== '!' && o.t === 'n') o.z = Number.isInteger(o.v) ? '#,##0' : '#,##0.00'; });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, tenSheet);
    XLSX.writeFile(wb, tenFile + '.xlsx');
  } catch (err) { showToast('Lỗi: ' + err.message); }
}

/* ---------- Đối chiếu công nợ ---------- */
const laKhach = () => document.getElementById('dcLoai').value === 'KH';
function napDoiTuong() {
  if (!BC.dsDoiTac) {
    BC.dsDoiTac = apiCall('getDoiTuongCongNo', { loaiDT: document.getElementById('dcLoai').value })
      .catch(err => { BC.dsDoiTac = null; showToast('Lỗi: ' + err.message); return []; });
  }
  return BC.dsDoiTac;
}
function veDsDoiTac() {
  const input = document.getElementById('dcDoiTac'), list = document.getElementById('dcDoiTacList');
  list.style.display = 'block';
  if (!list.innerHTML) list.innerHTML = '<div class="hhComboEmpty">Đang tải…</div>';
  napDoiTuong().then(ds => {
    if (document.activeElement !== input) return;
    // Đang hiện sẵn tên đã chọn thì coi như chưa gõ gì -> xổ đủ danh sách để chọn người khác.
    const q = BC.doiTac && input.value === BC.doiTac.ten ? '' : boDau(input.value).trim();
    const kq = q ? ds.filter(d => boDau(`${d.ten} ${d.ma} ${d.mst}`).includes(q)) : ds;
    list.innerHTML = kq.length ? kq.map(d => `<div class="hhComboItem" data-khoa="${thoat(d.khoa)}">
        <div class="hhComboItemTen">${thoat(d.ten)}</div>
        <div class="hhComboItemSub">${d.mst ? `<span>MST ${thoat(d.mst)}</span>` : ''}<span>${d.soPhieu} phiếu</span>
          <span class="hhComboBadge ${d.conNo > 0 ? 'hhComboTonThap' : ''}">${d.conNo > 0 ? 'Còn nợ ' + soVN(d.conNo) + ' đ' : (d.conNo < 0 ? 'Trả thừa ' + soVN(-d.conNo) + ' đ' : 'Hết nợ')}</span></div>
      </div>`).join('') : '<div class="hhComboEmpty">Không tìm thấy</div>';
  });
}
function chonDoiTac(khoa) {
  napDoiTuong().then(ds => {
    BC.doiTac = ds.find(d => d.khoa === khoa) || null;
    if (!BC.doiTac) return;
    const input = document.getElementById('dcDoiTac');
    input.value = BC.doiTac.ten; input.blur();
    document.getElementById('dcDoiTacList').style.display = 'none';
    xemDoiChieu();
  });
}
function xoaKetQuaDC() {
  BC.dc = null; luotMoi('dc');
  batNutBC(['btnInDC', 'btnExcelDC'], false);
  document.getElementById('dcCards').innerHTML = '';
  document.getElementById('dcWrap').innerHTML = `<div class="empty">Chọn ${laKhach() ? 'khách hàng' : 'nhà cung cấp'} rồi bấm Xem.</div>`;
}
function xemDoiChieu() {
  if (!BC.doiTac) { showToast('Chọn đối tác trong danh sách trước.'); document.getElementById('dcDoiTac').focus(); return; }
  const loaiDT = document.getElementById('dcLoai').value, ky = khoangNgayBC('dc'), conHieuLuc = luotMoi('dc');
  apiCall('getDoiChieuCongNo', Object.assign({ loaiDT, khoa: BC.doiTac.khoa }, ky)).then(d => {
    if (!conHieuLuc()) return;
    BC.dc = Object.assign(d, ky);
    batNutBC(['btnInDC', 'btnExcelDC'], true);
    const kh = loaiDT === 'KH';
    veKpi('dcCards', [
      { label: 'Dư đầu kỳ', val: fmtMoney(d.soDuDauKy), mau: 'navy' },
      { label: kh ? 'Bán trong kỳ' : 'Mua trong kỳ', val: fmtMoney(d.tongPhatSinh), mau: 'blue' },
      { label: kh ? 'Khách đã trả' : 'Đã trả NCC', val: fmtMoney(d.tongThanhToan), mau: 'green' },
      { label: kh ? 'Khách còn nợ' : 'Mình còn nợ', val: fmtMoney(d.soDuCuoiKy), mau: 'orange', phu: d.soDuCuoiKy < 0 ? 'Số âm: đang trả thừa' : '' }
    ]);
    document.getElementById('dcWrap').innerHTML = `<table class="bangBC" data-da-lam-dep="1"><thead><tr><th>Ngày</th><th>Số chứng từ</th><th>Diễn giải</th><th class="soCot">Phát sinh</th><th class="soCot">Thanh toán</th><th class="soCot">Còn lại</th></tr></thead>
      <tbody>${d.dong.length ? d.dong.map(x => `<tr><td>${ngaySo(x.ngay)}</td><td>${thoat(x.soCT)}</td><td class="dienGiai">${thoat(x.dienGiai)}</td><td class="soCot">${tienO(x.phatSinh)}</td><td class="soCot">${tienO(x.thanhToan)}</td><td class="soCot">${soVN(x.soDu)}</td></tr>`).join('') : '<tr><td colspan="6" class="muted">Không có giao dịch trong kỳ.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="3">Cộng trong kỳ (dư đầu kỳ ${soVN(d.soDuDauKy)})</td><td class="soCot">${soVN(d.tongPhatSinh)}</td><td class="soCot">${soVN(d.tongThanhToan)}</td><td class="soCot">${soVN(d.soDuCuoiKy)}</td></tr></tfoot></table>`;
  }).catch(err => { if (conHieuLuc()) showToast('Lỗi: ' + err.message); });
}
function inDoiChieu() {
  const d = BC.dc; if (!d) return;
  const kh = d.loai === 'KH';
  chuanBiIn(null, ct => ({
    tieuDe: 'Biên bản đối chiếu công nợ', tenFile: `DoiChieuCongNo_${tenFileAn(d.doiTac.ten)}_${d.denNgay}`,
    ve: () => {
      const du = d.soDuCuoiKy;
      // Ai nợ ai: khách nợ công ty, hoặc công ty nợ nhà cung cấp; số âm thì ngược lại.
      const benNo = (du >= 0) === kh ? 'Bên B' : 'Bên A', benCo = benNo === 'Bên A' ? 'Bên B' : 'Bên A';
      const ketLuan = du === 0 ? `Tính đến ngày ${ngaySo(d.denNgay)}, hai bên không còn nợ nhau.`
        : `Tính đến ngày ${ngaySo(d.denNgay)}, ${benNo} còn nợ ${benCo} số tiền: <b>${soVN(Math.abs(du))} đồng</b>.`;
      return `${khoiDauCongTy(ct)}${khoiQuocHieu()}
        <div class="tieuDe">Biên bản đối chiếu công nợ</div>
        <div class="phuDe i">${chuKyBC(d.tuNgay, d.denNgay)}</div>
        <div class="ben"><div class="tenBen">Bên A: ${escIn(ct.Ten)}</div>
          <div>Địa chỉ: ${escIn(ct.DiaChi)}</div><div>Mã số thuế: ${escIn(ct.MST)}</div>
          <div>Người đại diện: ${ct.DaiDien ? escIn(ct.DaiDien) : CHAM(40)} &nbsp; Chức vụ: ${ct.ChucVu ? escIn(ct.ChucVu) : CHAM(24)}</div></div>
        <div class="ben"><div class="tenBen">Bên B: ${escIn(d.doiTac.ten)}</div>
          <div>Địa chỉ: ${d.doiTac.diaChi ? escIn(d.doiTac.diaChi) : CHAM(80)}</div><div>Mã số thuế: ${d.doiTac.mst ? escIn(d.doiTac.mst) : CHAM(30)}</div>
          <div>Người đại diện: ${CHAM(40)} &nbsp; Chức vụ: ${CHAM(24)}</div></div>
        <p>Hai bên cùng đối chiếu công nợ, số liệu như sau (đơn vị: đồng):</p>
        <table class="bang" style="font-size:11pt">
          <thead><tr><th style="width:12%">Ngày</th><th style="width:21%">Số chứng từ</th><th>Diễn giải</th><th style="width:12%">${kh ? 'Tiền hàng, dịch vụ' : 'Tiền mua'}</th><th style="width:12%">Đã thanh toán</th><th style="width:12%">Còn lại</th></tr></thead>
          <tbody><tr><td colspan="5" class="b">Số dư đầu kỳ</td><td class="r b">${soVN(d.soDuDauKy)}</td></tr>
            ${d.dong.map(x => `<tr><td class="c">${ngaySo(x.ngay)}</td>${oMaCT(x.soCT)}<td>${escIn(x.dienGiai)}</td><td class="r">${tienO(x.phatSinh)}</td><td class="r">${tienO(x.thanhToan)}</td><td class="r">${soVN(x.soDu)}</td></tr>`).join('')}
            <tr><td colspan="3" class="r b">Cộng phát sinh trong kỳ</td><td class="r b">${soVN(d.tongPhatSinh)}</td><td class="r b">${soVN(d.tongThanhToan)}</td><td></td></tr>
            <tr><td colspan="5" class="b">Số dư cuối kỳ</td><td class="r b">${soVN(du)}</td></tr></tbody>
        </table>
        <p>${ketLuan}</p>
        ${du ? `<p><span class="i">Bằng chữ:</span> <b class="i">${docSoThanhChu(Math.abs(du))}./.</b></p>` : ''}
        <p>Biên bản được lập thành 02 bản có giá trị như nhau, mỗi bên giữ 01 bản.</p>
        ${khoiKyTen([
          { chuc: 'ĐẠI DIỆN BÊN A', ghi: '(Ký, ghi rõ họ tên, đóng dấu)', ten: ct.DaiDien },
          { chuc: 'ĐẠI DIỆN BÊN B', ghi: '(Ký, ghi rõ họ tên, đóng dấu)' }
        ], ngayKyBC(ct))}`;
    }
  }));
}
function excelDoiChieu() {
  const d = BC.dc; if (!d) return;
  taiExcelBC(`DoiChieuCongNo_${tenFileAn(d.doiTac.ten)}_${d.denNgay}`, 'DoiChieu', [
    ['Đối chiếu công nợ: ' + d.doiTac.ten], [chuKyBC(d.tuNgay, d.denNgay)], [],
    ['Ngày', 'Số chứng từ', 'Diễn giải', 'Phát sinh', 'Thanh toán', 'Còn lại'],
    ['', '', 'Số dư đầu kỳ', '', '', d.soDuDauKy],
    ...d.dong.map(x => [ngaySo(x.ngay), x.soCT, x.dienGiai, x.phatSinh || '', x.thanhToan || '', x.soDu]),
    ['', '', 'Cộng phát sinh / số dư cuối kỳ', d.tongPhatSinh, d.tongThanhToan, d.soDuCuoiKy]
  ], [12, 18, 60, 16, 16, 16]);
}

/* ---------- Nhập – xuất – tồn + thẻ kho ---------- */
const tongNXT = (ds, k) => ds.reduce((s, x) => s + (Number(x[k]) || 0), 0);
function xemNXT() {
  const ky = khoangNgayBC('nxt'), conHieuLuc = luotMoi('nxt');
  hienDangTai('nxtWrap');
  apiCall('getNhapXuatTon', ky).then(ds => {
    if (!conHieuLuc()) return;
    BC.nxt = Object.assign({ ds }, ky);
    batNutBC(['btnInNXT', 'btnExcelNXT'], ds.length > 0);
    veKpi('nxtCards', [
      { label: 'Giá trị tồn đầu kỳ', val: fmtMoney(tongNXT(ds, 'gtDau')), mau: 'navy' },
      { label: 'Giá trị nhập', val: fmtMoney(tongNXT(ds, 'gtNhap')), mau: 'blue' },
      { label: 'Giá trị xuất (giá vốn)', val: fmtMoney(tongNXT(ds, 'gtXuat')), mau: 'orange' },
      { label: 'Giá trị tồn cuối kỳ', val: fmtMoney(tongNXT(ds, 'gtCuoi')), mau: 'green' }
    ]);
    const wrap = document.getElementById('nxtWrap');
    if (!ds.length) { wrap.innerHTML = '<div class="empty">Không có hàng tồn hay phát sinh trong kỳ.</div>'; return; }
    wrap.innerHTML = `<table class="bangBC bangNXT" data-da-lam-dep="1"><thead><tr><th>Tên hàng</th><th>ĐVT</th><th class="soCot">Tồn đầu</th><th class="soCot">Giá trị đầu</th><th class="soCot">Nhập</th><th class="soCot">Giá trị nhập</th><th class="soCot">Xuất</th><th class="soCot">Giá trị xuất</th><th class="soCot">Tồn cuối</th><th class="soCot">Giá trị cuối</th><th></th></tr></thead>
      <tbody>${ds.map(x => `<tr><td class="dienGiai">${thoat(x.TenHH)}</td><td>${thoat(x.DVT)}</td><td class="soCot">${fmtSoLuong(x.tonDau)}</td><td class="soCot">${soVN(x.gtDau)}</td><td class="soCot">${slVN(x.nhap)}</td><td class="soCot">${tienO(x.gtNhap)}</td><td class="soCot">${slVN(x.xuat)}</td><td class="soCot">${tienO(x.gtXuat)}</td><td class="soCot"><b>${fmtSoLuong(x.tonCuoi)}</b></td><td class="soCot">${soVN(x.gtCuoi)}</td><td class="rowActions"><button class="btn secondary small" data-thekho="${thoat(x.MaHH)}">Thẻ kho</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Tổng cộng ${ds.length} mặt hàng</td><td></td><td></td><td class="soCot">${soVN(tongNXT(ds, 'gtDau'))}</td><td></td><td class="soCot">${soVN(tongNXT(ds, 'gtNhap'))}</td><td></td><td class="soCot">${soVN(tongNXT(ds, 'gtXuat'))}</td><td></td><td class="soCot">${soVN(tongNXT(ds, 'gtCuoi'))}</td><td></td></tr></tfoot></table>`;
    locDongBang(document.getElementById('nxtTim'));
  }).catch(err => { if (conHieuLuc()) showToast('Lỗi: ' + err.message); });
}
function inNXT() {
  const b = BC.nxt; if (!b) return;
  chuanBiIn(null, ct => ({
    tieuDe: 'Tổng hợp nhập – xuất – tồn', tenFile: `NhapXuatTon_${b.tuNgay}_${b.denNgay}`, ngang: true,
    ve: () => `${khoiDauCongTy(ct)}
      <div class="tieuDe">Bảng tổng hợp nhập – xuất – tồn</div>
      <div class="phuDe i">${chuKyBC(b.tuNgay, b.denNgay)}</div>
      <table class="bang" style="font-size:10pt">
        <thead><tr><th rowspan="2" style="width:4%">STT</th><th rowspan="2">Tên hàng</th><th rowspan="2" style="width:5%">ĐVT</th><th colspan="2">Tồn đầu kỳ</th><th colspan="2">Nhập trong kỳ</th><th colspan="2">Xuất trong kỳ</th><th colspan="2">Tồn cuối kỳ</th></tr>
          <tr>${'<th style="width:6%">SL</th><th style="width:10%">Giá trị</th>'.repeat(4)}</tr></thead>
        <tbody>${b.ds.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${escIn(x.TenHH)}</td><td class="c">${escIn(x.DVT)}</td><td class="r">${fmtSoLuong(x.tonDau)}</td><td class="r">${soVN(x.gtDau)}</td><td class="r">${slVN(x.nhap)}</td><td class="r">${tienO(x.gtNhap)}</td><td class="r">${slVN(x.xuat)}</td><td class="r">${tienO(x.gtXuat)}</td><td class="r">${fmtSoLuong(x.tonCuoi)}</td><td class="r">${soVN(x.gtCuoi)}</td></tr>`).join('')}
          <tr><td colspan="3" class="r b">Tổng cộng</td><td></td><td class="r b">${soVN(tongNXT(b.ds, 'gtDau'))}</td><td></td><td class="r b">${soVN(tongNXT(b.ds, 'gtNhap'))}</td><td></td><td class="r b">${soVN(tongNXT(b.ds, 'gtXuat'))}</td><td></td><td class="r b">${soVN(tongNXT(b.ds, 'gtCuoi'))}</td></tr></tbody>
      </table>
      <p class="nho i">Giá trị tính theo giá vốn bình quân, đơn vị: đồng.</p>
      ${khoiKyTen([{ chuc: 'NGƯỜI LẬP BIỂU' }, { chuc: 'KẾ TOÁN' }, { chuc: 'GIÁM ĐỐC', ghi: '(Ký, họ tên, đóng dấu)', ten: ct.DaiDien }], ngayKyBC(ct))}`
  }));
}
function excelNXT() {
  const b = BC.nxt; if (!b) return;
  taiExcelBC(`NhapXuatTon_${b.tuNgay}_${b.denNgay}`, 'NhapXuatTon', [
    ['Tổng hợp nhập – xuất – tồn'], [chuKyBC(b.tuNgay, b.denNgay)], [],
    ['Mã hàng', 'Tên hàng', 'ĐVT', 'Tồn đầu', 'Giá trị đầu', 'Nhập', 'Giá trị nhập', 'Xuất', 'Giá trị xuất', 'Tồn cuối', 'Giá trị cuối'],
    ...b.ds.map(x => [x.MaHH, x.TenHH, x.DVT, x.tonDau, x.gtDau, x.nhap, x.gtNhap, x.xuat, x.gtXuat, x.tonCuoi, x.gtCuoi]),
    ['', 'Tổng cộng', '', '', tongNXT(b.ds, 'gtDau'), '', tongNXT(b.ds, 'gtNhap'), '', tongNXT(b.ds, 'gtXuat'), '', tongNXT(b.ds, 'gtCuoi')]
  ], [16, 45, 8, 10, 15, 10, 15, 10, 15, 10, 15]);
}
function moTheKho(maHH) {
  const b = BC.nxt; if (!b) return;
  apiCall('getTheKho', { maHH, tuNgay: b.tuNgay, denNgay: b.denNgay }).then(t => {
    BC.theKho = Object.assign(t, { tuNgay: b.tuNgay, denNgay: b.denNgay });
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Thẻ kho: ${thoat(t.TenHH)}</h3>
      <p class="muted">${chuKyBC(b.tuNgay, b.denNgay)} · ĐVT: ${thoat(t.DVT)} · Tồn đầu <b>${fmtSoLuong(t.tonDau)}</b> · Nhập <b>${fmtSoLuong(t.nhap)}</b> · Xuất <b>${fmtSoLuong(t.xuat)}</b> · Tồn cuối <b>${fmtSoLuong(t.tonCuoi)}</b></p>
      <div class="toolbar"><input type="text" class="oTim" placeholder="Tìm chứng từ, đối tác..." data-bang="theKhoWrap" oninput="locDongBang(this)"></div>
      <div class="tableWrap" id="theKhoWrap" style="max-height:50vh;"><table class="bangBC theKho"><thead><tr><th>Ngày</th><th>Số chứng từ</th><th>Diễn giải</th><th class="soCot">Nhập</th><th class="soCot">Xuất</th><th class="soCot">Tồn</th></tr></thead>
        <tbody>${t.dong.length ? t.dong.map(x => `<tr><td>${ngaySo(x.ngay)}</td><td>${thoat(x.soCT)}</td><td class="dienGiai">${thoat(x.dienGiai)}</td><td class="soCot">${slVN(x.nhap)}</td><td class="soCot">${slVN(x.xuat)}</td><td class="soCot">${fmtSoLuong(x.ton)}</td></tr>`).join('') : '<tr><td colspan="6" class="muted">Không có phát sinh trong kỳ.</td></tr>'}</tbody></table></div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Đóng</button><button class="btn" onclick="inTheKho()">${ICON_IN} In thẻ kho</button></div>
    `);
    document.getElementById('modalCard').classList.add('modalIn');
  }).catch(err => showToast('Lỗi: ' + err.message));
}
function inTheKho() {
  const t = BC.theKho; if (!t) return;
  chuanBiIn(null, ct => ({
    tieuDe: 'Thẻ kho', tenFile: `TheKho_${tenFileAn(t.TenHH)}_${t.denNgay}`,
    ve: () => `${khoiDauCongTy(ct)}
      <div class="tieuDe">Thẻ kho</div>
      <div class="phuDe i">${chuKyBC(t.tuNgay, t.denNgay)}</div>
      <p>Tên hàng: <b>${escIn(t.TenHH)}</b> &nbsp; Mã: ${escIn(t.MaHH)} &nbsp; Đơn vị tính: ${escIn(t.DVT)}</p>
      <table class="bang" style="font-size:11pt">
        <thead><tr><th style="width:12%">Ngày</th><th style="width:21%">Số chứng từ</th><th>Diễn giải</th><th style="width:9%">Nhập</th><th style="width:9%">Xuất</th><th style="width:10%">Tồn</th></tr></thead>
        <tbody><tr><td colspan="5" class="b">Tồn đầu kỳ</td><td class="r b">${fmtSoLuong(t.tonDau)}</td></tr>
          ${t.dong.map(x => `<tr><td class="c">${ngaySo(x.ngay)}</td>${oMaCT(x.soCT)}<td>${escIn(x.dienGiai)}</td><td class="r">${slVN(x.nhap)}</td><td class="r">${slVN(x.xuat)}</td><td class="r">${fmtSoLuong(x.ton)}</td></tr>`).join('')}
          <tr><td colspan="3" class="r b">Cộng, tồn cuối kỳ</td><td class="r b">${fmtSoLuong(t.nhap)}</td><td class="r b">${fmtSoLuong(t.xuat)}</td><td class="r b">${fmtSoLuong(t.tonCuoi)}</td></tr></tbody>
      </table>
      ${khoiKyTen([{ chuc: 'NGƯỜI LẬP' }, { chuc: 'THỦ KHO' }, { chuc: 'KẾ TOÁN' }], ngayKyBC(ct))}`
  }));
}

/* ---------- Sổ quỹ theo kỳ ---------- */
const tenQuy = pt => pt ? phuongThucLabel(pt) : 'Tất cả (tiền mặt, chuyển khoản, thẻ)';
function dienGiaiQuy(r) {
  const goc = r.NguonGoc && r.NguonGoc !== 'TuDo', cac = (r.CacPhieu || []).filter(Boolean);
  const phieu = cac.length ? 'phiếu ' + cac.join(', ') + (r.CacPhieu.length > cac.length ? ' và ứng trước' : '') : goc && !laUng(r) ? 'phiếu ' + r.NguonGoc.split(':')[1] + (r.MoCoi ? ' (đã xoá)' : '') : '';
  return [cac.length > 1 ? (r.Loai === 'Thu' ? 'Thu nợ' : 'Trả nợ') : nhomMucLabel(r.Loai, r.NhomMuc), r.DoiTacGoc, phieu, r.MoTa].filter(Boolean).join(' — ');
}
function xemSoQuyKy() {
  const ky = Object.assign(khoangNgayBC('sq'), { phuongThuc: document.getElementById('sqPT').value }), conHieuLuc = luotMoi('quy');
  hienDangTai('sqWrap');
  apiCall('getSoQuyKy', ky).then(d => {
    if (!conHieuLuc()) return;
    BC.quy = Object.assign(d, ky);
    batNutBC(['btnInSQ', 'btnExcelSQ'], true);
    veKpi('sqCards', [
      { label: 'Tồn quỹ đầu kỳ', val: fmtMoney(d.soDuDauKy), mau: 'navy' },
      { label: 'Tổng thu', val: fmtMoney(d.tongThu), mau: 'green' },
      { label: 'Tổng chi', val: fmtMoney(d.tongChi), mau: 'orange' },
      { label: 'Tồn quỹ cuối kỳ', val: fmtMoney(d.soDuCuoiKy), mau: d.soDuCuoiKy < 0 ? 'red' : 'blue' }
    ]);
    document.getElementById('sqWrap').innerHTML = `<table class="bangBC" data-da-lam-dep="1"><thead><tr><th>Ngày</th><th>Số chứng từ</th><th>Diễn giải</th><th>Quỹ</th><th class="soCot">Thu</th><th class="soCot">Chi</th><th class="soCot">Tồn quỹ</th></tr></thead>
      <tbody>${d.dong.length ? d.dong.map(r => `<tr><td>${ngaySo(r.Ngay)}</td><td>${thoat(maCT(r))}</td><td class="dienGiai">${thoat(dienGiaiQuy(r))}</td><td>${thoat(phuongThucLabel(r.PhuongThuc))}</td><td class="soCot">${r.Loai === 'Thu' ? soVN(r.SoTien) : ''}</td><td class="soCot">${r.Loai === 'Chi' ? soVN(r.SoTien) : ''}</td><td class="soCot">${soVN(r.soDu)}</td></tr>`).join('') : '<tr><td colspan="7" class="muted">Không có khoản thu, chi nào trong kỳ.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="4">Cộng trong kỳ (tồn đầu kỳ ${soVN(d.soDuDauKy)})</td><td class="soCot">${soVN(d.tongThu)}</td><td class="soCot">${soVN(d.tongChi)}</td><td class="soCot">${soVN(d.soDuCuoiKy)}</td></tr></tfoot></table>`;
    locDongBang(document.getElementById('sqTim'));
  }).catch(err => { if (conHieuLuc()) showToast('Lỗi: ' + err.message); });
}
function inSoQuyKy() {
  const d = BC.quy; if (!d) return;
  chuanBiIn(null, ct => ({
    tieuDe: 'Sổ quỹ', tenFile: `SoQuy_${d.phuongThuc || 'TatCa'}_${d.tuNgay}_${d.denNgay}`, ngang: true,
    ve: () => `${khoiDauCongTy(ct)}
      <div class="tieuDe">Sổ quỹ</div>
      <div class="phuDe i">Quỹ: ${escIn(tenQuy(d.phuongThuc))}. ${chuKyBC(d.tuNgay, d.denNgay)}</div>
      <table class="bang" style="font-size:11pt">
        <thead><tr><th style="width:9%">Ngày</th><th style="width:16%">Số chứng từ</th><th>Diễn giải</th><th style="width:9%">Quỹ</th><th style="width:11%">Thu</th><th style="width:11%">Chi</th><th style="width:12%">Tồn quỹ</th></tr></thead>
        <tbody><tr><td colspan="6" class="b">Tồn quỹ đầu kỳ</td><td class="r b">${soVN(d.soDuDauKy)}</td></tr>
          ${d.dong.map(r => `<tr><td class="c">${ngaySo(r.Ngay)}</td>${oMaCT(maCT(r))}<td>${escIn(dienGiaiQuy(r))}</td><td class="c">${escIn(phuongThucLabel(r.PhuongThuc))}</td><td class="r">${r.Loai === 'Thu' ? soVN(r.SoTien) : ''}</td><td class="r">${r.Loai === 'Chi' ? soVN(r.SoTien) : ''}</td><td class="r">${soVN(r.soDu)}</td></tr>`).join('')}
          <tr><td colspan="4" class="r b">Cộng, tồn quỹ cuối kỳ</td><td class="r b">${soVN(d.tongThu)}</td><td class="r b">${soVN(d.tongChi)}</td><td class="r b">${soVN(d.soDuCuoiKy)}</td></tr></tbody>
      </table>
      ${khoiKyTen([{ chuc: 'THỦ QUỸ' }, { chuc: 'KẾ TOÁN' }, { chuc: 'GIÁM ĐỐC', ghi: '(Ký, họ tên, đóng dấu)', ten: ct.DaiDien }], ngayKyBC(ct))}`
  }));
}
function excelSoQuyKy() {
  const d = BC.quy; if (!d) return;
  taiExcelBC(`SoQuy_${d.phuongThuc || 'TatCa'}_${d.tuNgay}_${d.denNgay}`, 'SoQuy', [
    ['Sổ quỹ: ' + tenQuy(d.phuongThuc)], [chuKyBC(d.tuNgay, d.denNgay)], [],
    ['Ngày', 'Số chứng từ', 'Diễn giải', 'Quỹ', 'Thu', 'Chi', 'Tồn quỹ'],
    ['', '', 'Tồn quỹ đầu kỳ', '', '', '', d.soDuDauKy],
    ...d.dong.map(r => [ngaySo(r.Ngay), maCT(r), dienGiaiQuy(r), phuongThucLabel(r.PhuongThuc), r.Loai === 'Thu' ? r.SoTien : '', r.Loai === 'Chi' ? r.SoTien : '', r.soDu]),
    ['', '', 'Cộng, tồn quỹ cuối kỳ', '', d.tongThu, d.tongChi, d.soDuCuoiKy]
  ], [12, 18, 60, 14, 15, 15, 16]);
}

/* ---------- Gắn sự kiện ---------- */
function datKyNam(tienTo, lui) {
  const nam = new Date().getFullYear() - lui;
  document.getElementById(tienTo + 'TuNgay').value = `${nam}-01-01`;
  document.getElementById(tienTo + 'DenNgay').value = lui ? `${nam}-12-31` : todayISO();
}
// Mở lại tab Báo cáo: dữ liệu có thể đã đổi -> nạp lại danh sách đối tác và các báo cáo đang xem.
function lamMoiBaoCaoChot() {
  BC.dsDoiTac = null;
  if (BC.dc && BC.doiTac) xemDoiChieu();
  if (BC.nxt) xemNXT();
  if (BC.quy) xemSoQuyKy();
}
(function initBaoCaoChot() {
  const el = id => document.getElementById(id);
  const xemTheo = { dc: () => { if (BC.doiTac) xemDoiChieu(); }, nxt: xemNXT, sq: xemSoQuyKy };
  Object.keys(xemTheo).forEach(t => datKyNam(t, 0));
  document.querySelectorAll('[data-ky]').forEach(b => b.addEventListener('click', () => {
    const [tienTo, lui] = b.dataset.ky.split(':');
    datKyNam(tienTo, Number(lui)); xemTheo[tienTo]();
  }));
  el('btnXemDC').addEventListener('click', xemDoiChieu);
  el('btnInDC').addEventListener('click', inDoiChieu);
  el('btnExcelDC').addEventListener('click', excelDoiChieu);
  el('btnXemNXT').addEventListener('click', xemNXT);
  el('btnInNXT').addEventListener('click', inNXT);
  el('btnExcelNXT').addEventListener('click', excelNXT);
  el('btnXemSQ').addEventListener('click', xemSoQuyKy);
  el('btnInSQ').addEventListener('click', inSoQuyKy);
  el('btnExcelSQ').addEventListener('click', excelSoQuyKy);
  el('nxtWrap').addEventListener('click', e => { const b = e.target.closest('button[data-thekho]'); if (b) moTheKho(b.dataset.thekho); });

  const input = el('dcDoiTac'), list = el('dcDoiTacList');
  input.addEventListener('focus', () => { input.select(); veDsDoiTac(); });
  input.addEventListener('input', () => { if (BC.doiTac && input.value !== BC.doiTac.ten) { BC.doiTac = null; xoaKetQuaDC(); } veDsDoiTac(); });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) list.style.display = 'none'; }, 150));
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') input.blur();
    if (e.key === 'Enter') { const dau = list.querySelector('[data-khoa]'); if (dau) chonDoiTac(dau.dataset.khoa); }
  });
  list.addEventListener('mousedown', e => e.preventDefault()); // giữ con trỏ ở ô tìm khi kéo thanh cuộn
  list.addEventListener('click', e => { const it = e.target.closest('[data-khoa]'); if (it) chonDoiTac(it.dataset.khoa); });
  el('dcLoai').addEventListener('change', () => {
    BC.dsDoiTac = null; BC.doiTac = null; input.value = ''; list.innerHTML = '';
    input.placeholder = laKhach() ? 'Gõ tên, MST khách hàng...' : 'Gõ tên, MST nhà cung cấp...';
    xoaKetQuaDC();
  });
})();
