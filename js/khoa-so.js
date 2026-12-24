/* ================= KHOÁ SỔ THEO KỲ =================
   Khoá đến ngày nào thì mọi chứng từ từ ngày đó trở về trước chỉ còn xem, in. Máy chủ chặn, giao diện chỉ hiển thị. */
const KS = { tt: null, soat: null };
const TEN_SO_DU = { TienMat: 'Tiền mặt', ChuyenKhoan: 'Chuyển khoản', The: 'Thẻ', PhaiThu: 'Phải thu khách', PhaiTra: 'Phải trả nhà cung cấp', GiaTriTon: 'Giá trị hàng tồn' };
const laAdmin = () => !!STATE.user && STATE.user.vaiTro === 'Admin';
function cuoiThangTruoc() { const n = new Date(); return ngayISO(new Date(n.getFullYear(), n.getMonth(), 0)); }

function renderKhoaSo() {
  apiCall('getKhoaSo').then(tt => { KS.tt = tt; STATE.ngayKhoaSo = tt.ngayKhoa; veKhoaSo(); }).catch(err => showToast('Lỗi: ' + err.message));
}
function veKhoaSo() {
  const { ngayKhoa, lichSu, homQua } = KS.tt, ad = laAdmin();
  document.getElementById('ksTrangThai').innerHTML = `<div class="ksThe ${ngayKhoa ? 'dangKhoa' : ''}"><span class="ksIcon">${ngayKhoa ? ICON_KHOA : ICON_MOKHOA}</span>
      <div><b>${ngayKhoa ? 'Đã khoá sổ đến hết ngày ' + ngaySo(ngayKhoa) : 'Sổ đang mở, chưa khoá kỳ nào'}</b>
      <p class="muted">${ngayKhoa ? 'Phiếu và khoản thu chi từ ngày này trở về trước chỉ xem và in được. Khách trả nợ cũ, khách trả hàng cũ vẫn ghi bình thường vào ngày hôm nay.' : 'Khi đã đối chiếu xong một kỳ, khoá lại để số liệu không bị sửa nhầm về sau.'}</p></div>
      ${ngayKhoa ? `<div class="ksNut"><button type="button" class="btn secondary" onclick="kiemLaiKyKhoaUI()">Kiểm lại số liệu</button>${ad ? '<button type="button" class="btn secondary" onclick="openMoKhoaSo()">Mở khoá</button>' : ''}</div>` : ''}</div>`;
  const o = document.getElementById('ksNgay');
  o.max = homQua;
  if (!o.value) o.value = cuoiThangTruoc() <= homQua ? cuoiThangTruoc() : homQua;
  document.getElementById('ksForm').style.display = ad ? '' : 'none';
  document.getElementById('ksLichSu').innerHTML = lichSu.length ? `<table class="bangBC" data-da-lam-dep="1"><thead><tr><th>Lúc</th><th>Thao tác</th><th>Người làm</th><th>Lý do</th><th class="soCot">Quỹ</th><th class="soCot">Phải thu</th><th class="soCot">Phải trả</th><th class="soCot">Hàng tồn</th></tr></thead><tbody>
      ${lichSu.map(x => { const k = x.ThaoTac === 'Khoa'; return `<tr><td>${thoat(new Date(x.Timestamp).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }))}</td><td>${k ? 'Khoá đến ' + ngaySo(x.NgayKhoa) : (x.NgayKhoa ? 'Lùi về ' + ngaySo(x.NgayKhoa) : 'Mở khoá') + ' (đang khoá ' + ngaySo(x.NgayKhoaCu) + ')'}</td><td>${thoat(x.NguoiTao)}</td><td class="dienGiai">${thoat(x.LyDo)}</td>
        ${k ? `<td class="soCot">${soVN(Number(x.TienMat) + Number(x.ChuyenKhoan) + Number(x.The))}</td><td class="soCot">${soVN(x.PhaiThu)}</td><td class="soCot">${soVN(x.PhaiTra)}</td><td class="soCot">${soVN(x.GiaTriTon)}</td>` : '<td></td><td></td><td></td><td></td>'}</tr>`; }).join('')}
    </tbody></table>` : '<div class="empty">Chưa khoá sổ lần nào.</div>';
}
function xoaKetQuaSoat() { KS.soat = null; document.getElementById('btnKhoaSo').disabled = true; document.getElementById('ksKetQua').innerHTML = ''; }
function soatKhoaSoUI() {
  const ngay = document.getElementById('ksNgay').value;
  if (!ngay) { showToast('Chọn ngày cần khoá.'); return; }
  xoaKetQuaSoat();
  const kq = document.getElementById('ksKetQua'); kq.innerHTML = khungXam(4);
  apiCall('soatKhoaSo', { ngay }).then(d => {
    if (document.getElementById('ksNgay').value !== ngay) return;
    KS.soat = d; document.getElementById('btnKhoaSo').disabled = false;
    kq.innerHTML = `<h3>Số dư đến hết ngày ${ngaySo(d.ngay)}</h3><div class="miniStats">${Object.keys(TEN_SO_DU).map(k => `<div class="miniStat ${d.soDu[k] < 0 ? 'bad' : ''}"><span class="ms-label">${TEN_SO_DU[k]}</span><span class="ms-val">${fmtMoney(d.soDu[k])}</span></div>`).join('')}</div>
      <h3>${d.canhBao.length ? 'Nên xem lại trước khi khoá' : 'Không thấy chỗ nào cần xem lại'}</h3>
      ${d.canhBao.map(c => `<details class="ksMuc"><summary><span class="tag ${/^am|MoCoi|Khop/.test(c.ma) ? 'bad' : 'warn'}">${c.so}</span> <b>${thoat(c.tieuDe)}</b><small class="muted">${thoat(c.goiY)}</small></summary>
        <ul>${c.ds.map(x => `<li>${thoat(x)}</li>`).join('')}${c.so > c.ds.length ? `<li class="muted">… và ${c.so - c.ds.length} dòng nữa</li>` : ''}</ul><button type="button" class="btn secondary small" onclick="switchTab('${c.den}')">Mở trang này</button></details>`).join('')}`;
  }).catch(err => { kq.innerHTML = ''; showToast('Lỗi: ' + err.message); });
}
async function khoaSoUI() {
  const d = KS.soat; if (!d) return;
  if (!(await xacNhan({ tieuDe: `Khoá sổ đến hết ngày ${ngaySo(d.ngay)}?`, kieu: 'canhBao', nhanDongY: 'Khoá sổ',
    noiDung: 'Sau khi khoá, không ai thêm, sửa hay xoá được phiếu và khoản thu chi từ ngày này trở về trước, kể cả Quản trị viên. Cần sửa thì Quản trị viên mở khoá và ghi lý do.' + (d.canhBao.length ? '\n\nCòn những chỗ chưa xử lý:' : ''),
    danhSach: d.canhBao.map(c => `${c.tieuDe}: ${c.so}`) }))) return;
  apiCall('khoaSo', { ngay: d.ngay }).then(tt => { KS.tt = tt; STATE.ngayKhoaSo = tt.ngayKhoa; xoaKetQuaSoat(); veKhoaSo(); showToast(`Đã khoá sổ đến hết ngày ${ngaySo(tt.ngayKhoa)}.`); }).catch(err => showToast('Lỗi: ' + err.message));
}
function openMoKhoaSo() {
  openModal(`
    <button class="modalClose" onclick="closeModal()">&times;</button>
    <h3>Mở khoá sổ</h3>
    <p class="muted">Sổ đang khoá đến hết ngày ${ngaySo(KS.tt.ngayKhoa)}. Sửa xong thì khoá lại, số dư lúc khoá mới sẽ được lưu bên cạnh lần trước.</p>
    <div class="formGrid">
      <div class="field"><label for="fNgayMo">Vẫn giữ khoá đến ngày (để trống là mở hết)</label><input type="date" id="fNgayMo" max="${KS.tt.ngayKhoa}"></div>
      <div class="field span2"><label for="fLyDoMo">Lý do mở khoá</label><input id="fLyDoMo" maxlength="300" placeholder="VD: Bổ sung phiếu nhập ngày 20/12 bị sót"></div>
    </div>
    <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Huỷ</button><button class="btn" onclick="moKhoaSoUI()">Mở khoá</button></div>
  `);
}
function moKhoaSoUI() {
  const ngay = document.getElementById('fNgayMo').value, lyDo = document.getElementById('fLyDoMo').value.trim(), loi = [];
  if (ngay && ngay >= KS.tt.ngayKhoa) loi.push({ el: 'fNgayMo', msg: 'Phải trước ngày đang khoá' });
  if (lyDo.length < 5) loi.push({ el: 'fLyDoMo', msg: 'Ghi lý do (ít nhất 5 ký tự)' });
  if (baoLoiForm(loi)) return;
  apiCall('moKhoaSo', { ngay, lyDo }).then(tt => { closeModal(); KS.tt = tt; STATE.ngayKhoaSo = tt.ngayKhoa; veKhoaSo(); showToast(tt.ngayKhoa ? `Đã lùi ngày khoá về ${ngaySo(tt.ngayKhoa)}.` : 'Đã mở khoá sổ.'); }).catch(err => showToast('Lỗi: ' + err.message));
}
function kiemLaiKyKhoaUI() {
  apiCall('kiemLaiKyKhoa').then(d => {
    openModal(`
      <button class="modalClose" onclick="closeModal()">&times;</button>
      <h3>Kiểm lại kỳ đã khoá đến ${ngaySo(d.ngay)}</h3>
      <p>${d.khop ? '<span class="tag good">Khớp</span> Số liệu bây giờ giống hệt lúc khoá.' : '<span class="tag bad">Lệch</span> Có số liệu khác lúc khoá. Xem cột Lệch để biết chỗ cần kiểm tra.'}</p>
      <div class="tableWrap"><table class="bangBC"><thead><tr><th>Khoản</th><th class="soCot">Lúc khoá</th><th class="soCot">Bây giờ</th><th class="soCot">Lệch</th></tr></thead><tbody>
        ${d.dong.map(x => `<tr><td>${TEN_SO_DU[x.ma]}</td><td class="soCot">${soVN(x.lucKhoa)}</td><td class="soCot">${soVN(x.bayGio)}</td><td class="soCot">${x.lech ? '<b class="xau">' + soVN(x.lech) + '</b>' : '0'}</td></tr>`).join('')}</tbody></table></div>
      <div class="modalActions"><button class="btn secondary" onclick="closeModal()">Đóng</button></div>
    `);
  }).catch(err => showToast('Lỗi: ' + err.message));
}
document.getElementById('ksNgay').addEventListener('input', xoaKetQuaSoat);
document.getElementById('btnSoatKhoa').addEventListener('click', soatKhoaSoUI);
document.getElementById('btnKhoaSo').addEventListener('click', khoaSoUI);
