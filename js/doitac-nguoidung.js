/* ================= ĐỐI TÁC (KH / NCC) ================= */
function renderKhachHangTable() {
  hienDangTai('khTableWrap');
  apiCall('getKhachHangList').then(list => { STATE.khachHangList = list; veBangDoiTac('KH'); }).catch(err => showToast('Lỗi: ' + err.message));
}
function renderNhaCungCapTable() {
  hienDangTai('nccTableWrap');
  apiCall('getNhaCungCapList').then(list => { STATE.nhaCungCapList = list; veBangDoiTac('NCC'); }).catch(err => showToast('Lỗi: ' + err.message));
}
function veBangDoiTac(loaiDT) {
  const kh = loaiDT === 'KH', u = DT_UI[loaiDT], l = kh ? 'kh' : 'ncc', list = STATE[u.ds] || [], wrap = document.getElementById(l + 'TableWrap'), q = boDau(document.getElementById(kh ? 'timKH' : 'timNCC').value).trim();
  if (!list.length) { wrap.innerHTML = trangThaiRong({ bieuTuong: 'nguoi', tieuDe: `Chưa có ${u.ten} nào`, moTa: kh ? 'Khách hàng được tự thêm khi nhập hoá đơn từ file XML, hoặc thêm tay ở đây.' : 'Nhà cung cấp được tự thêm khi nhập hoá đơn mua vào, hoặc thêm tay ở đây.', nhan: '+ Thêm ' + u.ten, hanhDong: `document.getElementById('${kh ? 'btnAddKH' : 'btnAddNCC'}').click()` }); return; }
  const hien = q ? list.filter(d => khopTu([d[u.tenCot], d.MST, d.SDT, d.DiaChi, d.GhiChu].join(' '), q)) : list;
  if (!hien.length) { wrap.innerHTML = '<div class="empty">Không tìm thấy. Thử gõ ít chữ hơn.</div>'; return; }
  const rieng = d => d.SoNgayNo !== '' && d.SoNgayNo != null, mucNo = d => kh && d.HanMucNo !== '' && d.HanMucNo != null;
  wrap.innerHTML = `<table><thead><tr><th>Tên</th><th>MST</th><th>SĐT</th><th>Địa chỉ</th><th>Được nợ</th>${kh ? '<th>Hạn mức nợ</th>' : ''}<th></th></tr></thead><tbody>
    ${hien.map(d => `<tr><td>${thoat(d[u.tenCot])}</td><td>${thoat(d.MST || '')}</td><td>${thoat(d.SDT || '')}</td><td>${thoat(d.DiaChi || '')}</td><td>${rieng(d) ? `${Number(d.SoNgayNo)} ngày` : `<span class="muted">${soNgayNoCua(loaiDT)} ngày (mặc định)</span>`}</td>${kh ? `<td>${mucNo(d) ? fmtMoney(d.HanMucNo) : '<span class="muted">Không đặt</span>'}</td>` : ''}
      <td class="rowActions"><button class="iconBtn" title="Sửa" ${kh ? '' : 'data-quyen="tc"'} onclick="openDoiTacForm('${l}','${d[u.ma]}')">${ICON_SUA}</button><button class="iconBtn iconDanger" title="Xoá" onclick="deleteDoiTac('${l}','${d[u.ma]}')">${ICON_XOA}</button></td></tr>`).join('')}
  </tbody></table>`;
}
document.getElementById('timKH').addEventListener('input', () => veBangDoiTac('KH'));
document.getElementById('timNCC').addEventListener('input', () => veBangDoiTac('NCC'));
document.getElementById('btnAddKH').addEventListener('click', () => openDoiTacForm('kh'));
document.getElementById('btnAddNCC').addEventListener('click', () => openDoiTacForm('ncc'));
function openDoiTacForm(loai, id) {
  const isKH = loai === 'kh', loaiDT = isKH ? 'KH' : 'NCC', cu = id ? timDoiTac(loaiDT, id) : null, o = k => thoat(cu && cu[k] != null ? cu[k] : '');
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>${cu ? 'Sửa' : 'Thêm'} ${isKH ? 'khách hàng' : 'nhà cung cấp'}</h3>
    <div class="formGrid">
      <div class="field"><label>Mã số thuế</label><input id="fMSTDT" value="${o('MST')}" placeholder="Nhập MST rồi bấm Tra cứu"></div>
      <div class="field" style="align-self:end;"><button class="btn secondary" type="button" style="width:100%;" onclick="traCuuMST()">🔍 Tra cứu theo MST</button></div>
      <div id="traCuuMSTStatus" class="muted span2" style="margin:-6px 0 0;"></div>
      <div class="field span2"><label>Tên ${isKH ? 'khách hàng' : 'nhà cung cấp'}</label><input id="fTenDT" value="${o(isKH ? 'TenKH' : 'TenNCC')}"></div>
      <div class="field"><label>Số điện thoại</label><input type="tel" id="fSDTDT" value="${o('SDT')}"></div>
      <div class="field"><label>Email</label><input type="email" id="fEmailDT" value="${o('Email')}"></div>
      <div class="field span2"><label>Địa chỉ</label><input id="fDiaChiDT" value="${o('DiaChi')}"></div>
      <div class="field" data-quyen="tc"><label for="fSoNgayNoDT">${isKH ? 'Khách được nợ' : 'Mình được nợ'} (số ngày)</label><input type="text" inputmode="numeric" id="fSoNgayNoDT" value="${o('SoNgayNo')}" placeholder="Để trống: ${soNgayNoCua(loaiDT)} ngày"></div>
      ${isKH ? `<div class="field" data-quyen="tc"><label for="fHanMucDT">Hạn mức nợ (đồng)</label><input type="text" inputmode="numeric" class="moneyInput" id="fHanMucDT" value="${cu && cu.HanMucNo !== '' && cu.HanMucNo != null ? soVN(cu.HanMucNo) : ''}" placeholder="Để trống: không giới hạn"></div>` : ''}
      <div class="field span2"><label>Ghi chú</label><input id="fGhiChuDT" value="${o('GhiChu')}"></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="saveDoiTacUI('${loai}'${cu ? `,'${id}'` : ''})">Lưu</button></div>
  `);
}
function traCuuMST() {
  const mst = document.getElementById('fMSTDT').value.trim().replace(/\D/g, '');
  const statusEl = document.getElementById('traCuuMSTStatus');
  if (!mst || mst.length < 9) { statusEl.textContent = 'Nhập đúng mã số thuế (9-13 số) trước khi tra cứu.'; return; }
  statusEl.textContent = 'Đang tra cứu...';
  fetch('https://api.vietqr.io/v2/business/' + mst)
    .then(r => r.json())
    .then(res => {
      if (res.code === '00' && res.data) {
        document.getElementById('fTenDT').value = res.data.name || '';
        document.getElementById('fDiaChiDT').value = res.data.address || '';
        statusEl.textContent = '✓ Đã tự điền tên và địa chỉ theo MST. Anh kiểm tra lại trước khi lưu.';
      } else {
        statusEl.textContent = 'Không tìm thấy doanh nghiệp với MST này — vui lòng nhập tay.';
      }
    })
    .catch(() => { statusEl.textContent = 'Không tra cứu được (lỗi mạng) — vui lòng nhập tay.'; });
}
function saveDoiTacUI(loai, id) {
  const isKH = loai === 'kh'; const ten = document.getElementById('fTenDT').value.trim();
  const ngayNo = document.getElementById('fSoNgayNoDT').value.trim();
  if (baoLoiForm([...(!ten ? [{ el: 'fTenDT', msg: isKH ? 'Nhập tên khách hàng' : 'Nhập tên nhà cung cấp' }] : []), ...(ngayNo && !/^\d{1,3}$/.test(ngayNo) ? [{ el: 'fSoNgayNoDT', msg: 'Nhập số ngày từ 0 đến 999, hoặc để trống' }] : [])])) return;
  const data = { MST: document.getElementById('fMSTDT').value.trim(), SDT: document.getElementById('fSDTDT').value.trim(), DiaChi: document.getElementById('fDiaChiDT').value.trim(), GhiChu: document.getElementById('fGhiChuDT').value.trim(), Email: document.getElementById('fEmailDT').value.trim(), SoNgayNo: ngayNo };
  if (isKH) { const v = document.getElementById('fHanMucDT').value; data.HanMucNo = v.trim() ? parseSoTien(v) : ''; }
  if (id) data[isKH ? 'MaKH' : 'MaNCC'] = id;
  if (isKH) data.TenKH = ten; else data.TenNCC = ten;
  return guiDoiTac(isKH, data);
}
function guiDoiTac(isKH, data) {
  return apiCall(isKH ? 'saveKhachHang' : 'saveNhaCungCap', { data }).then(() => { closeModal(); showToast('Đã lưu.'); if (isKH) renderKhachHangTable(); else renderNhaCungCapTable(); }).catch(async err => {
    const h = /^TRUNG_MST: ([\s\S]+)$/.exec(String(err.message || ''));
    if (!h) return showToast('Lỗi: ' + err.message);
    if (await xacNhan({ tieuDe: 'Trùng mã số thuế', kieu: 'canhBao', nhanDongY: 'Vẫn lưu', nhanHuy: 'Quay lại sửa', noiDung: h[1] + '\n\nLưu thêm sẽ tách công nợ thành 2 nơi. Chỉ lưu khi đây thật sự là 2 đối tượng khác nhau.' })) return guiDoiTac(isKH, { ...data, choPhepTrungMST: true });
  });
}
async function deleteDoiTac(loai, id) {
  const isKH = loai === 'kh';
  const d = (isKH ? STATE.khachHangList : STATE.nhaCungCapList).find(x => (isKH ? x.MaKH : x.MaNCC) === id);
  if (!(await xacNhan({ tieuDe: isKH ? 'Xoá khách hàng?' : 'Xoá nhà cung cấp?', kieu: 'nguyHiem',
    noiDung: `${d ? (isKH ? d.TenKH : d.TenNCC) + (d.MST ? ' — MST ' + d.MST : '') + '\n\n' : ''}Chỉ xoá được khi chưa có phiếu nào của ${isKH ? 'khách' : 'nhà cung cấp'} này. Mục đã xoá không khôi phục được.`, nhanDongY: 'Xoá' }))) return;
  apiCall(isKH ? 'deleteKhachHang' : 'deleteNhaCungCap', isKH ? { maKH: id } : { maNCC: id }).then(() => { showToast('Đã xoá.'); if (isKH) renderKhachHangTable(); else renderNhaCungCapTable(); }).catch(baoLoiXoaDanhMuc);
}

/* ================= NGƯỜI DÙNG ================= */
function renderNguoiDungTable() {
  hienDangTai('nguoiDungTableWrap', 3);
  apiCall('getNguoiDungList').then(list => {
    const wrap = document.getElementById('nguoiDungTableWrap');
    wrap.innerHTML = `<table><thead><tr><th>Họ tên</th><th>Tên đăng nhập</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr></thead><tbody>
      ${list.map(u => `<tr><td>${thoat(u.HoTen)}</td><td>${thoat(u.TenDangNhap)}</td><td>${vaiTroLabel(u.VaiTro)}</td>
        <td>${u.TrangThai === 'Active' ? '<span class="tag good">Hoạt động</span>' : '<span class="tag bad">Đã khoá</span>'}</td>
        <td class="rowActions">
          <button class="iconBtn" title="Sửa" onclick="openEditNguoiDung('${u.MaNV}')">${ICON_SUA}</button>
          ${u.TenDangNhap !== 'admin' ? `<button class="iconBtn${u.TrangThai === 'Active' ? ' iconDanger' : ''}" title="${u.TrangThai === 'Active' ? 'Khoá tài khoản' : 'Mở khoá tài khoản'}" onclick="toggleKhoaNguoiDung('${u.MaNV}','${u.TrangThai === 'Active' ? 'Locked' : 'Active'}')">${u.TrangThai === 'Active' ? ICON_KHOA : ICON_MOKHOA}</button>` : ''}
        </td>
      </tr>`).join('')}
    </tbody></table>`;
  }).catch(err => showToast('Lỗi: ' + err.message));
}
document.getElementById('btnAddNguoiDung').addEventListener('click', () => openEditNguoiDung(null));
function openEditNguoiDung(maNV) {
  apiCall('getNguoiDungList').then(list => {
    const item = maNV ? list.find(u => u.MaNV === maNV) : null;
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>${item ? 'Sửa người dùng' : 'Thêm người dùng'}</h3>
      <div class="formGrid">
        <div class="field span2"><label>Họ tên</label><input id="fHoTen" value="${item ? thoat(item.HoTen) : ''}"></div>
        <div class="field"><label>Tên đăng nhập</label><input id="fTenDangNhap" value="${item ? thoat(item.TenDangNhap) : ''}" ${item ? 'disabled' : ''}></div>
        <div class="field"><label>Vai trò</label><select id="fVaiTro">
          <option value="Admin" ${item && item.VaiTro === 'Admin' ? 'selected' : ''}>Quản trị viên (toàn quyền)</option>
          <option value="BanHang" ${item && item.VaiTro === 'BanHang' ? 'selected' : ''}>Bán hàng</option>
          <option value="KyThuat" ${item && item.VaiTro === 'KyThuat' ? 'selected' : ''}>Kỹ thuật</option>
          <option value="KeToan" ${item && item.VaiTro === 'KeToan' ? 'selected' : ''}>Kế toán</option>
        </select></div>
        <div class="field span2"><label>${item ? 'Đặt lại mật khẩu (để trống nếu không đổi)' : 'Mật khẩu ban đầu'}</label><input type="password" id="fMatKhauMoiND" placeholder="Tối thiểu 6 ký tự"></div>
      </div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="saveNguoiDungUI('${item ? item.MaNV : ''}')">Lưu</button></div>
    `);
  });
}
function saveNguoiDungUI(maNV) {
  const data = {
    MaNV: maNV || undefined, HoTen: document.getElementById('fHoTen').value.trim(),
    TenDangNhap: document.getElementById('fTenDangNhap').value.trim(), VaiTro: document.getElementById('fVaiTro').value,
    MatKhauMoi: document.getElementById('fMatKhauMoiND').value
  };
  const loi = [];
  if (!data.HoTen) loi.push({ el: 'fHoTen', msg: 'Nhập họ tên' });
  if (!data.TenDangNhap) loi.push({ el: 'fTenDangNhap', msg: 'Nhập tên đăng nhập' });
  if ((!maNV || data.MatKhauMoi) && data.MatKhauMoi.length < 6) loi.push({ el: 'fMatKhauMoiND', msg: 'Mật khẩu tối thiểu 6 ký tự' });
  if (baoLoiForm(loi)) return;
  apiCall('saveNguoiDung', { data }).then(() => { closeModal(); showToast('Đã lưu.'); renderNguoiDungTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}
function toggleKhoaNguoiDung(maNV, trangThai) {
  apiCall('khoaMoNguoiDung', { maNV, trangThai }).then(() => { showToast('Đã cập nhật trạng thái.'); renderNguoiDungTable(); }).catch(err => showToast('Lỗi: ' + err.message));
}
document.getElementById('btnDoiMatKhau').addEventListener('click', () => {
  const matKhauCu = document.getElementById('fMatKhauCu').value;
  const matKhauMoi = document.getElementById('fMatKhauMoi').value;
  const loi = [];
  if (!matKhauCu) loi.push({ el: 'fMatKhauCu', msg: 'Nhập mật khẩu hiện tại' });
  if (!matKhauMoi) loi.push({ el: 'fMatKhauMoi', msg: 'Nhập mật khẩu mới' });
  if (baoLoiForm(loi)) return;
  apiCall('doiMatKhau', { matKhauCu, matKhauMoi }).then(() => {
    showToast('Đã đổi mật khẩu.'); document.getElementById('fMatKhauCu').value = ''; document.getElementById('fMatKhauMoi').value = '';
  }).catch(err => showToast('Lỗi: ' + err.message));
});
