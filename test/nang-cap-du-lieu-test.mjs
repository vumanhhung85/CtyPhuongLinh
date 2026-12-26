// Nâng cấp CSDL đang chạy thật lên bản mới nhất: chạy Worker CŨ (mặc định 89decd8 = bản đợt 2; đợt 1: 734c7b5),
// nạp dữ liệu bằng chính bộ api-test của bản cũ, rồi chạy Worker MỚI trên cùng D1 và so từng con số trước / sau.
// Chạy: WRANGLER=... node test/nang-cap-tra-hang-test.mjs [git-ref-ban-cu]
import { execSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname, WR = process.env.WRANGLER, REF = process.argv[2] || '89decd8';
if (!WR) { console.error('Đặt biến WRANGLER = đường dẫn wrangler'); process.exit(2); }
const TMP = process.env.TMPDIR_NANGCAP || '/tmp/nangcap-trahang', API = 'http://localhost:8787', KEY = 'khoa-chuyen-du-lieu-test-123';
let pass = 0, fail = 0;
const ok = (dk, ten, ct) => { if (dk) { pass++; console.log('  ✓', ten); } else { fail++; console.log('  ✗', ten, ct !== undefined ? JSON.stringify(ct).slice(0, 500) : ''); } };
const goi = async body => (await fetch(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: 'http://localhost:8000' } })).json();
const ngu = ms => new Promise(r => setTimeout(r, ms));
const dung = () => { try { execSync('pkill -f "wrangler dev"; pkill -f workerd', { stdio: 'ignore' }); } catch (e) { /* không có tiến trình */ } };
async function chay(toml) {
  dung(); await ngu(1500);
  spawn(WR, ['dev', '--config', toml, '--port', '8787', '--local', '--persist-to', TMP + '/d1', '--var', 'MIGRATE_KEY:' + KEY, '--var', 'ALLOWED_ORIGINS:http://localhost:8000'], { cwd: TMP, detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 60; i++) { try { if ((await goi({ action: 'ping' })).error === 'AUTH_FAILED') return; } catch (e) { /* chưa lên */ } await ngu(1000); }
  throw new Error('Worker không khởi động được');
}
rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP + '/cu', { recursive: true });
writeFileSync(TMP + '/cu/index.js', execSync(`git show ${REF}:worker/src/index.js`, { cwd: ROOT }));
writeFileSync(TMP + '/api-cu.mjs', execSync(`git show ${REF}:test/api-test.mjs`, { cwd: ROOT }));
const toml = (ten, main) => `name = "${ten}"\nmain = "${main}"\ncompatibility_date = "2025-09-01"\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "phuonglinh_erp_test"\ndatabase_id = "00000000-0000-0000-0000-00000000test"\n`;
writeFileSync(TMP + '/cu.toml', toml('pl-cu', 'cu/index.js')); writeFileSync(TMP + '/moi.toml', toml('pl-moi', ROOT + 'worker/src/index.js'));

console.log(`1. Worker cũ (${REF}) + dữ liệu`);
await chay(TMP + '/cu.toml');
const kq = spawnSync('node', [TMP + '/api-cu.mjs'], { encoding: 'utf8' });
ok(kq.status === 0, 'nạp dữ liệu bằng api-test của bản cũ', (kq.stdout || '').split('\n').filter(l => l.includes('✗')).slice(0, 5));
let token = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
const api = async (action, x = {}) => { const r = await goi({ action, token, ...x }); if (!r.success) throw new Error(action + ': ' + r.error); return r.data; };
// Chỉ so các cột bản cũ đã có: cột mới thêm vào không tính là khác.
const CU = { TienTraLai: 1, SoCT: 1, HanThanhToan: 1, MaNhom: 1, SoNgayNo: 1, HanMucNo: 1, DoiTacGoc: 1, MoCoi: 1, SoCTGoc: 1 };
const boTien = ds => ds.map(x => Object.fromEntries(Object.entries(x).filter(([k]) => !CU[k])));
async function chup() {
  const ky = { tuNgay: '2000-01-01', denNgay: '2099-12-31' }, bc = await api('getBaoCaoDoanhThu', ky), db = await api('getDashboard'), cn = await api('getCongNo');
  delete bc.hangBanTraLai; delete bc.hangMuaTraLai;
  const gon = ds => ds.map(x => [x.idPhieu, x.tongTien, x.conNo]);
  return { bc, thu: gon(cn.phaiThu), tra: gon(cn.phaiTra), nhom: (await api('getCongNoTheoDoiTac')).phaiThuTheoKH.reduce((s, x) => s + x.tongNo, 0), quy: await api('getSoDuQuy'), hang: await api('getHangHoaList'),
    xb: boTien(await api('getXuatBanList')), nk: boTien(await api('getNhapKhoList')), sq: boTien(await api('getSoQuyList')),
    db: { t: db.chuoi12Thang, dt: db.doanhThuThangNay, nk: db.nhapKhoThangNay, hd: db.soHoaDonChuaXuat, th: db.tienChuaXuatHD, qh: [db.noQuaHan.so, db.noQuaHan.tong] } };
}
const truoc = await chup();
ok(truoc.xb.length >= 5 && truoc.nk.length >= 5, `bản cũ có dữ liệu: ${truoc.xb.length} phiếu bán, ${truoc.nk.length} phiếu nhập, ${truoc.sq.length} dòng quỹ`);

console.log('2. Worker mới trên CHÍNH CSDL đó');
await chay(TMP + '/moi.toml');
token = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
const sau = await chup();
// Khác biệt CỐ Ý: lợi nhuận gộp nay trừ thêm giá vốn linh kiện sửa chữa và vật tư gia công. Bù lại phần đó rồi mới so.
const vt = sau.bc.giaVonVatTu || 0;
if (truoc.bc.giaVonVatTu === undefined) {
  sau.bc.loiNhuanGop += vt; delete sau.bc.giaVonVatTu;
  let bu = 0; sau.db.t.forEach((m, i) => { const d = truoc.db.t[i].loiNhuan - m.loiNhuan; if (d > 0) { bu += d; m.loiNhuan += d; } });
  ok(Math.abs(bu - vt) < 1, 'phần lợi nhuận giảm theo tháng đúng bằng giá vốn linh kiện, vật tư', { bu, vt });
}
// Bản này thêm cột/số mới: bỏ ra trước khi so với bản cũ. Cột bảo hành mới trên hàng cũ phải trống.
const boMoi = x => {
  if (truoc.bc.tongChiPhi === undefined) for (const k of ['chiPhiTheoNhom', 'tongChiPhi', 'chiMuaHang', 'loiNhuanRong']) delete x.bc[k];
  if (!('BaoHanhThang' in truoc.hang[0])) for (const h of x.hang) { if (h.BaoHanhThang === '' || h.BaoHanhThang === null) delete h.BaoHanhThang; }
};
boMoi(sau);
for (const k of Object.keys(truoc)) ok(JSON.stringify(truoc[k]) === JSON.stringify(sau[k]), `"${k}" giống hệt trước khi nâng cấp`, { truoc: truoc[k], sau: sau[k] });
for (const [bang, act, tt] of [['XuatBan', 'getXuatBanList', 'XB'], ['NhapKho', 'getNhapKhoList', 'NK'], ['SoQuy', 'getSoQuyList', 'P[TC]']]) {
  const ds = await api(act), nam = {}; ds.forEach(x => { const k = x.Ngay.slice(2, 4) + (x.Loai || ''); (nam[k] = nam[k] || []).push(x); });
  const dung = Object.entries(nam).every(([k, l]) => l.sort((a, b) => a.SoCT < b.SoCT ? -1 : 1).every((x, i) => new RegExp(`^${tt}${k.slice(0, 2)}-${String(i + 1).padStart(4, '0')}$`).test(x.SoCT) && (!i || l[i - 1].Ngay <= x.Ngay)));
  ok(ds.length && dung, `${bang}: phiếu cũ được đánh số liền nhau theo ngày trong từng năm`, ds.map(x => [x.Ngay, x.SoCT]));
}
ok((await api('getKhoaSo')).ngayKhoa === '' && (await api('getTraHangList')).length === 0, 'mặc định chưa khoá sổ, chưa có phiếu trả');
const ex = await api('exportTable', { table: 'XuatBan' });
ok(ex.cols.includes('TienTraLai') && ex.cols.includes('HanThanhToan') && ex.rows.every(r => r.HanThanhToan === ''), 'cột mới có thật, dòng cũ để trống', ex.rows[0]);
const soTruoc = (await api('getXuatBanList')).map(x => x.SoCT).join();
const goc = sau.xb.find(x => x.TongTien > 0), ct = await api('getPhieuDeTra', { loai: 'TraBan', idPhieu: goc.IDPhieu });
const t = await api('saveTraHang', { data: { Loai: 'TraBan', IDPhieuGoc: goc.IDPhieu, items: ct.items.map(x => ({ IDCT: x.ID, SoLuong: x.ConTraDuoc })) } });
ok(Math.abs(t.phieuGoc.TienTraLai - goc.TongTien) < 1, 'lập được phiếu trả cho phiếu có từ bản cũ', t.phieu);
await api('xoaTraHang', { idPhieu: t.idPhieu });
const cuoi = await chup();
if (truoc.bc.giaVonVatTu === undefined) { cuoi.bc.loiNhuanGop += cuoi.bc.giaVonVatTu || 0; delete cuoi.bc.giaVonVatTu; }
boMoi(cuoi);
ok(JSON.stringify(cuoi.hang) === JSON.stringify(truoc.hang) && JSON.stringify(cuoi.bc) === JSON.stringify(truoc.bc), 'xoá phiếu trả: mọi số về như cũ');
await chay(TMP + '/moi.toml');
token = (await goi({ action: 'login', tenDangNhap: 'admin', password: 'phuonglinh2026' })).token;
ok(token && (await api('getXuatBanList')).map(x => x.SoCT).join() === soTruoc, 'khởi động lại lần nữa: không lỗi, số chứng từ giữ nguyên');
dung();
console.log(`\nKẾT QUẢ NÂNG CẤP CSDL: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
