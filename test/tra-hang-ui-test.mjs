// Đi qua màn hình Trả hàng + Khoá sổ bằng Chromium thật (máy tính, giao diện tối, điện thoại), chụp ảnh từng bước.
// Chạy SAU api-test trên cùng D1: node test/api-test.mjs && node test/tra-hang-ui-test.mjs (cần PL_PLAYWRIGHT, PL_CHROME, PL_SHOTS)
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PL_PLAYWRIGHT)('playwright');
const S=(process.env.PL_SHOTS||'/tmp')+'/tra-hang/'; import { mkdirSync } from 'node:fs'; mkdirSync(S,{recursive:true});
const API='http://localhost:8787',WEB='http://localhost:8000';
let loi=[],pass=0,fail=0; const ok=(d,t,c)=>{ if(d){pass++;console.log('  ✓',t);} else {fail++;console.log('  ✗',t,c!==undefined?JSON.stringify(c).slice(0,300):'');} };
const br=await chromium.launch({executablePath:process.env.PL_CHROME});
async function mo(vp){ const ctx=await br.newContext({viewport:vp});
 await ctx.route('**/js/config.js*',r=>r.fulfill({contentType:'application/javascript',body:`window.PL_CONFIG={API_URL:'${API}'};`}));
 await ctx.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 const p=await ctx.newPage(); p.on('pageerror',e=>loi.push(e.message)); p.on('console',m=>{if(m.type()==='error'&&!/Failed to load/.test(m.text()))loi.push(m.text());});
 await p.goto(WEB+'/index.html'); await p.fill('#userInput','admin'); await p.fill('#pwInput','phuonglinh2026'); await p.click('#btnLogin'); await p.waitForSelector('#dashCards .kpi .val'); return p; }
const cho=ms=>new Promise(r=>setTimeout(r,ms));
const p=await mo({width:1440,height:900});
const ap=(a,x)=>p.evaluate(([a,x])=>apiCall(a,x),[a,x]);
const ngay=n=>new Date(Date.now()+7*36e5-n*864e5).toISOString().slice(0,10);
// dữ liệu
const hh=(await ap('saveHangHoa',{data:{TenHH:'Máy in HP LaserJet M211dw chính hãng',Loai:'HangHoa',DVT:'Cái',GiaBan:4500000}})).maHH;
const hh2=(await ap('saveHangHoa',{data:{TenHH:'Hộp mực HP 136A',Loai:'HangHoa',DVT:'Hộp',GiaBan:1650000}})).maHH;
const kh=(await ap('saveKhachHang',{data:{TenKH:'Công ty TNHH Thương mại Đại Nam',MST:'0315555555',DiaChi:'12 Kha Vạn Cân, TP. Hồ Chí Minh'}})).id;
const ncc=(await ap('saveNhaCungCap',{data:{TenNCC:'Công ty CP Phân phối Tân Phú',MST:'0316666666'}})).id;
const nk=(await ap('saveNhapKho',{data:{Ngay:ngay(50),MaNCC:ncc,TenNCC:'Công ty CP Phân phối Tân Phú',SoHDMuaVao:'4521',items:[{MaHH:hh,SoLuong:10,DonGia:3600000,ThueSuat:'8',DVT:'Cái'},{MaHH:hh2,SoLuong:20,DonGia:1200000,ThueSuat:'8',DVT:'Hộp'}]}})).idPhieu;
const xb=(await ap('saveXuatBan',{data:{Ngay:ngay(40),MaKH:kh,TenKH:'Công ty TNHH Thương mại Đại Nam',MSTKhachHang:'0315555555',items:[{MaHH:hh,SoLuong:3,DonGia:4500000,ThueSuat:'8',DVT:'Cái'},{MaHH:hh2,SoLuong:4,DonGia:1650000,ThueSuat:'8',DVT:'Hộp'}]}})).idPhieu;
await ap('capNhatHoaDonXuatBan',{idPhieu:xb,soHDDT:'00000152',kyHieuHD:'1C26TPL'});
await ap('capNhatDaThuKH',{idPhieu:xb,soTien:21708000,phuongThuc:'ChuyenKhoan'});
const tab=async(pg,t)=>{ await pg.evaluate(t=>switchTab(t),t); await cho(700); };
// 1 trả hàng
await tab(p,'trahang'); await p.screenshot({path:S+'1-rong.png'});
await p.click('#btnKhachTra'); await p.waitForSelector('.dsMuc'); await p.fill('#timPhieuGoc','dai nam'); await cho(900);
ok(await p.locator('.dsMuc').count()===1,'tìm không dấu ra đúng 1 phiếu'); await p.screenshot({path:S+'2-chon.png'});
await p.click('.dsMuc'); await p.waitForSelector('.oSLTra'); 
await p.click('#btnLuuTra'); ok(await p.locator('.loiO').count()>0,'chưa nhập số lượng thì báo lỗi ngay ô');
await p.locator('.oSLTra').nth(0).fill('9'); await p.click('#btnLuuTra'); ok(/Chỉ còn trả được 3/.test(await p.innerText('#modalCard')),'nhập quá thì báo lỗi ngay ô');
await p.locator('.oSLTra').nth(0).fill('1'); await p.locator('.oSLTra').nth(1).fill('2'); await p.fill('#fLyDoTra','Máy in lỗi kéo giấy'); await p.screenshot({path:S+'3-form.png'});
ok(/8\.424\.000/.test(await p.innerText('#tongTra')),'tính đúng 8.424.000 (4.860.000 + 3.564.000)',await p.innerText('#tongTra'));
await p.click('#btnLuuTra'); await p.waitForSelector('#traHangTableWrap table'); await cho(700); await p.screenshot({path:S+'4-ds.png'});
ok(/hoàn tiền cho khách/.test(await p.innerText('#toast')),'nhắc phải hoàn tiền'); await p.click('#toast .tNut'); await p.waitForSelector('#btnHoanTien'); await p.screenshot({path:S+'5-hoan.png'});
await p.fill('#fSoTienTT','99999999'); await p.click('#btnHoanTien'); await cho(600); const tt=await p.innerText('#toast'); ok(/^Lỗi: Chỉ còn phải hoàn/.test(tt),'lỗi hiện chữ thường, không hiện mã',tt);
await p.keyboard.press('Escape'); await cho(300); if(await p.locator('.xnCard').count()) await p.click('.xnCard [data-xn=ok]'); await cho(300);
await tab(p,'congno'); await p.click('.pillTabs[data-nhom=congno] button[data-pane=tra]'); await cho(300); await p.screenshot({path:S+'6-congno.png'});
await p.click('#hoanKhachWrap button'); await p.waitForSelector('#btnHoanTien'); await p.selectOption('#fPhuongThucTT','ChuyenKhoan'); await p.click('#btnHoanTien'); await cho(900);
ok(!(await p.innerText('#hoanKhachWrap')).trim(),'hoàn xong thì khung "Phải hoàn" biến mất');
await tab(p,'soquy'); await p.screenshot({path:S+'7-soquy.png'}); ok(/Hoàn tiền khách trả hàng/.test(await p.innerText('#soQuyTableWrap')),'Sổ quỹ có dòng hoàn tiền');
await tab(p,'xuatban'); await p.screenshot({path:S+'8-banhang.png'});
await p.click(`button[title="Xoá"][onclick*="${xb}"]`); await p.click('.xnCard [data-xn=ok]'); await cho(700); ok(/phiếu trả hàng/.test(await p.innerText('.xnCard')),'xoá phiếu có hàng trả: hộp giải thích'); await p.screenshot({path:S+'9-chanxoa.png'}); await p.click('.xnCard [data-xn=ok]');
await p.click(`button[title="Cập nhật hoá đơn"][onclick*="${xb}"]`); await cho(300); await p.screenshot({path:S+'10-hd.png'}); ok(!/huỷ hoặc/.test(await p.innerText('#modalCard')),'lời nhắc hoá đơn mới'); await p.evaluate(()=>closeModal());
// trả NCC
await tab(p,'nhapkho'); await p.evaluate(id=>viewPhieuNhapXuat('nhap',id),nk); await p.waitForSelector('#modalCard table'); await p.screenshot({path:S+'11-nhap.png'}); await p.click('#modalCard button:has-text("Trả nhà cung cấp")'); await p.waitForSelector('.oSLTra');
await p.click('button:has-text("Trả toàn bộ")'); await p.click('#btnLuuTra'); await cho(900); ok(/chỉ còn/i.test(await p.innerText('#toast')),'trả NCC quá tồn kho bị chặn',await p.innerText('#toast'));
await p.locator('.oSLTra').nth(0).fill('0'); await p.locator('.oSLTra').nth(1).fill('5'); await p.click('#btnLuuTra'); await cho(1000);
await tab(p,'trahang'); await p.screenshot({path:S+'12-ds2.png'}); const id=await p.evaluate(()=>STATE.traHangList.find(t=>t.Loai==='TraBan').IDPhieu);
await p.click(`button[title="Cập nhật hoá đơn"][onclick*="${id}"]`); await p.fill('#fSoHDTra','00000161'); await p.click('#modalCard .btn:not(.secondary)'); await cho(700);
await p.evaluate(id=>inBienBanTraHang(id),id); await p.waitForSelector('#khungIn'); await cho(1200);
const html=await p.evaluate(()=>htmlBanIn()); const pi=await p.context().newPage(); await pi.setContent(html); await cho(500); await pi.pdf({path:S+'bienban.pdf',preferCSSPageSize:true}); await pi.close(); await p.evaluate(()=>closeModal());
// báo cáo
await tab(p,'baocao'); await p.fill('#baocaoTuNgay',ngay(60)); await p.click('#btnXemBaoCao'); await cho(900); await p.screenshot({path:S+'13-baocao.png',fullPage:true});
await p.click('.pillTabs[data-nhom=baocao] button[data-pane=khoaso]'); await cho(500); await p.screenshot({path:S+'14-ks.png'});
ok(await p.isDisabled('#btnKhoaSo'),'chưa soát thì chưa khoá được'); await p.fill('#ksNgay',ngay(10)); await p.click('#btnSoatKhoa'); await p.waitForSelector('#ksKetQua .miniStat'); await cho(300);
const ds=p.locator('.ksMuc'); if(await ds.count()) await ds.first().locator('summary').click(); await p.screenshot({path:S+'15-soat.png',fullPage:true});
await p.click('#btnKhoaSo'); await cho(300); await p.screenshot({path:S+'16-xacnhan.png'}); await p.click('.xnCard [data-xn=ok]'); await cho(1200); await p.screenshot({path:S+'17-dakhoa.png',fullPage:true}); ok(/Đã khoá sổ đến hết ngày/.test(await p.innerText('#ksTrangThai')),'khoá xong hiện trạng thái');
await p.click('button:has-text("Kiểm lại số liệu")'); await p.waitForSelector('#modalCard table'); await p.screenshot({path:S+'18-kiemlai.png'}); ok(/Khớp/.test(await p.innerText('#modalCard')),'kiểm lại khớp'); await p.evaluate(()=>closeModal());
await tab(p,'xuatban'); await p.screenshot({path:S+'19-bankhoa.png'}); ok(await p.locator('#xuatTableWrap .oKhoaSo').count()>0,'phiếu kỳ khoá hiện ổ khoá');
await tab(p,'danhmuc'); await tab(p,'xuatban'); await p.click('#btnAddXuat'); await p.waitForSelector('#fNgay'); await p.fill('#fNgay',ngay(20)); await p.fill('.itemHHSearch','hop muc'); await cho(300); await p.locator('.hhComboItem').first().dispatchEvent('mousedown'); await cho(200); await p.click('#modalCard .btn:has-text("Lưu phiếu")'); await cho(900);
ok(/Kỳ này đã khoá sổ/.test(await p.innerText('.xnCard')),'lập phiếu lùi ngày: hộp giải thích'); await p.screenshot({path:S+'20-chankhoa.png'}); await p.click('.xnCard [data-xn=ok]'); ok(await p.isVisible('#fNgay'),'phiếu đang nhập vẫn còn nguyên'); await p.evaluate(()=>closeModal());
await tab(p,'baocao'); await p.click('button:has-text("Mở khoá")'); await p.waitForSelector('#fLyDoMo'); await p.click('#modalCard .btn:not(.secondary)'); ok(await p.locator('.loiO').count()>0,'mở khoá thiếu lý do báo lỗi'); await p.fill('#fLyDoMo','Bổ sung phiếu nhập bị sót'); await p.screenshot({path:S+'21-mo.png'}); await p.click('#modalCard .btn:not(.secondary)'); await cho(900); await p.screenshot({path:S+'22-lichsu.png',fullPage:true});
// tối
await p.evaluate(()=>{document.documentElement.dataset.theme='dark';}); await tab(p,'trahang'); await p.screenshot({path:S+'23-toi.png'}); await p.evaluate(x=>openTraHangForm('TraBan',x),xb); await p.waitForSelector('.oSLTra'); await p.screenshot({path:S+'24-toi-form.png'});
// điện thoại
const m=await mo({width:390,height:844}); const rong=async t=>{ const w=await m.evaluate(()=>document.documentElement.scrollWidth); ok(w<=391,'điện thoại không tràn ngang: '+t,w); };
await tab(m,'trahang'); await m.screenshot({path:S+'m1.png'}); await rong('Trả hàng');
await m.click('#btnKhachTra'); await m.waitForSelector('.dsMuc'); await cho(300); await m.screenshot({path:S+'m2.png'}); await m.evaluate(x=>openTraHangForm('TraBan',x),xb); await m.waitForSelector('.oSLTra'); await cho(200); await m.screenshot({path:S+'m3.png'}); await rong('form trả'); 
ok(await m.evaluate(()=>{const c=document.getElementById('modalCard');return c.scrollWidth<=c.clientWidth+1;}),'form trả không tràn trong popup'); await m.evaluate(()=>closeModal());
await tab(m,'baocao'); await m.evaluate(()=>document.querySelector('button[data-pane=khoaso]').click()); await cho(300); await m.click('#btnSoatKhoa'); await m.waitForSelector('#ksKetQua .miniStat'); await m.screenshot({path:S+'m4.png',fullPage:true}); await rong('Khoá sổ');
for (const t of ['dashboard','baogia','xuatban','nhapkho','kiemke','suachua','giacong','soquy','congno','danhmuc','doitac','dongbohd','caidat']) { await tab(m,t); await rong(t); await tab(p,t); }
ok(!loi.length,'không lỗi JS',loi); console.log(`\nKẾT QUẢ GIAO DIỆN TRẢ HÀNG + KHOÁ SỔ: ${pass} đạt, ${fail} lỗi`); await br.close(); process.exit(fail ? 1 : 0);
