// =====================================================
// PENGATURAN TEMA WARNA CEJE PRINT
// =====================================================
function setTheme(themeName) {
  const temaDiizinkan = ['luxury-light', 'luxury-dark'];
  if (!temaDiizinkan.includes(themeName)) themeName = 'luxury-light';

  document.documentElement.setAttribute('data-theme', themeName);
  const selector = document.getElementById('themeSelect');
  if (selector) selector.value = themeName;

  try {
    localStorage.setItem('ceje_theme', themeName);
  } catch (err) {
    console.warn('Tema diterapkan, tetapi tidak dapat disimpan di browser:', err);
  }
}

function loadSavedTheme() {
  let temaTersimpan = 'luxury-light';
  try {
    temaTersimpan = localStorage.getItem('ceje_theme') || 'luxury-light';
  } catch (err) {
    console.warn('Tidak dapat membaca tema tersimpan:', err);
  }
  // Migrasi otomatis dari pilihan tema versi lama.
  const migrasi = { default: 'luxury-light', dark: 'luxury-dark', purple: 'luxury-light', orange: 'luxury-light', 'premium-blue': 'luxury-light', emerald: 'luxury-light' };
  setTheme(migrasi[temaTersimpan] || temaTersimpan);
}

loadSavedTheme();

const state={data:null,page:'dashboard',editing:null,search:'',report:null,refreshing:false,saving:false,token:'',user:null,branchId:'ALL',modulePages:{},loadedModules:{},currentReceiptData:null,dashboardStale:false,dashboardRefreshing:false};
try{
  state.token=localStorage.getItem('ceje_session_token')||'';
  state.branchId=localStorage.getItem('ceje_owner_branch')||'ALL';
}catch(e){}
let dashboardView='monthly';
let dashboardMoneyHidden=false;
const $=id=>document.getElementById(id);
const rupiah=n=>'Rp '+Number(n||0).toLocaleString('id-ID');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const currentMonth=()=>today().slice(0,7);
let dashboardMonth=currentMonth();
function isOwner(){return state.user&&state.user.role==='OWNER';}
function showLoginScreen(msg){
  $('mainApp').classList.add('hidden');
  $('loginScreen').classList.remove('hidden');
  const errEl=$('loginError');
  if(msg&&errEl){errEl.textContent=msg;errEl.classList.remove('hidden');}
  else if(errEl){errEl.textContent='';errEl.classList.add('hidden');}
}
function showAppScreen(){
  $('loginScreen').classList.add('hidden');
  $('mainApp').classList.remove('hidden');
}
function clearSession(){
  state.token='';state.user=null;state.data=null;
  try{localStorage.removeItem('ceje_session_token');}catch(e){}
}
function call(action,payload={}){
  const req=Object.assign({},payload||{});
  if(action!=='login'){
    if(state.token && !req.token) req.token=state.token;
    if(state.branchId && !req.branchId) req.branchId=state.branchId;
  }
  try{if(localStorage.getItem('ceje_perf_debug')==='1')req.debugPerf=true;}catch(e){}
  const started=performance.now();
  const logDuration=status=>{
    try{
      if(localStorage.getItem('ceje_perf_debug')==='1')console.info('[CEJE perf] '+action+' '+Math.round(performance.now()-started)+' ms '+status);
    }catch(e){}
  };
  return new Promise((resolve,reject)=>google.script.run
    .withSuccessHandler(res=>{
      logDuration('ok');
      if(res && res.code==='AUTH_REQUIRED' && action!=='login' && action!=='checkSession'){
        clearSession();
        showLoginScreen(res.message||'Sesi berakhir. Silakan login kembali.');
        reject(new Error(res.message||'Sesi berakhir.'));
        return;
      }
      resolve(res);
    })
    .withFailureHandler(e=>{logDuration('failed');reject(e);})['api'](action,req));
}
function makeRequestId(){
  if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  return 'ceje-' + Date.now() + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}
function toast(msg,ok=true){let el=document.createElement('div');el.textContent=msg;el.style.cssText='position:fixed;right:18px;bottom:18px;z-index:50;background:'+(ok?'#123d32':'#8d2929')+';color:white;padding:13px 17px;border-radius:10px;box-shadow:0 8px 30px #0003;max-width:90vw';document.body.appendChild(el);setTimeout(()=>el.remove(),3200);}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function normStatus(s){return String(s||'').replace(/\s/g,'_');}

async function submitLogin(e){
  e.preventDefault();
  const btn=$('loginBtn');
  const errEl=$('loginError');
  if(errEl){errEl.classList.add('hidden');errEl.textContent='';}
  const username=($('loginUsername').value||'').trim();
  const password=$('loginPassword').value||'';
  if(btn){btn.disabled=true;btn.innerHTML='<span class="spinner"></span>Memeriksa...';}
  try{
    const r=await call('login',{username,password});
    if(!r||!r.success) throw new Error(r&&r.message?r.message:'Login gagal.');
    state.token=r.token;
    state.user=r.user;
    state.branchId=r.user.role==='OWNER'?(localStorage.getItem('ceje_owner_branch')||'ALL'):(r.user.cabangId||'CABANG_1');
    try{localStorage.setItem('ceje_session_token',r.token);}catch(err){}
    $('loginPassword').value='';
    showAppScreen();
    await refresh();
  }catch(err){
    if(errEl){errEl.textContent=err.message||String(err);errEl.classList.remove('hidden');}
  }finally{
    if(btn){btn.disabled=false;btn.textContent='Masuk ke Dashboard';}
  }
}

async function doLogout(){
  try{await call('logout',{token:state.token});}catch(e){}
  clearSession();
  state.page='dashboard';
  showLoginScreen('');
}

function openChangePasswordModal(){
  openModal('Ganti Password Saya',`
    <form id="changePassForm">
      <div class="formgrid" style="grid-template-columns:1fr">
        <div class="field"><label>Password Lama *</label><input name="oldPassword" type="password" required></div>
        <div class="field"><label>Password Baru (min. 6 karakter) *</label><input name="newPassword" type="password" minlength="6" required></div>
        <div class="field"><label>Ulangi Password Baru *</label><input name="confirmPassword" type="password" minlength="6" required></div>
      </div>
      <div class="formactions">
        <button type="button" class="btn" onclick="closeModal()">Batal</button>
        <button type="submit" class="btn primary">Simpan Password</button>
      </div>
    </form>`);
  $('changePassForm').onsubmit=async e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(e.currentTarget).entries());
    if(d.newPassword!==d.confirmPassword){toast('Konfirmasi password baru tidak sama.',false);return;}
    try{
      const r=await call('changeMyPassword',{oldPassword:d.oldPassword,newPassword:d.newPassword});
      if(!r||!r.success) throw new Error(r&&r.message?r.message:'Gagal mengganti password.');
      toast(r.message);
      closeModal();
    }catch(err){toast(err.message||String(err),false);}
  };
}

function applyBrandMark(el,logoUrl,fallback){
  if(!el) return;
  const url=String(logoUrl||'').trim();
  if(url){
    el.classList.add('has-logo');
    el.innerHTML=`<img src="${esc(url)}" alt="Logo">`;
  }else{
    el.classList.remove('has-logo');
    el.textContent=fallback||'CJ';
  }
}

function activeBranchObject(){
  const branches=(state.data&&state.data.branches)||[];
  if(!branches.length) return null;
  const bid=(state.branchId && state.branchId!=='ALL')?state.branchId:(state.user&&state.user.cabangId?state.user.cabangId:'');
  if(!bid) return null;
  return branches.find(b=>String(b.ID)===String(bid))||null;
}

function applyBrandingUI(){
  const b=state.branding||(state.data&&state.data.branding)||{appTitle:'CEJE PRINT',appSubtitle:'PRINTING MANAGEMENT',appLogo:''};
  state.branding=b;
  applyBrandMark($('loginBrandMark'),b.appLogo,'CJ');
  if($('loginBrandTitle')) $('loginBrandTitle').textContent=b.appTitle||'CEJE PRINT';
  if($('loginBrandSub')) $('loginBrandSub').textContent=b.appSubtitle||'Masuk sebagai Owner atau Admin Toko';

  const branch=activeBranchObject();
  const sideLogo=(branch&&branch.Logo)?branch.Logo:b.appLogo;
  const sideTitle=(branch&&branch.Nama)?branch.Nama:(b.appTitle||'CEJE PRINT');
  const sideSub=branch?(branch.Kode||'CABANG'):(b.appSubtitle||'PRINTING MANAGEMENT');
  applyBrandMark($('sideBrandMark'),sideLogo,'CJ');
  if($('sideBrandTitle')) $('sideBrandTitle').textContent=sideTitle;
  if($('sideBrandSub')) $('sideBrandSub').textContent=sideSub;
}

async function loadPublicBranding(){
  try{
    const r=await call('getPublicBranding',{});
    if(r && r.success){
      state.branding={appTitle:r.appTitle,appSubtitle:r.appSubtitle,appLogo:r.appLogo};
      applyBrandingUI();
    }
  }catch(e){}
}

function compressLogoFile(file){
  return new Promise((resolve,reject)=>{
    if(!file) return reject(new Error('Pilih file gambar terlebih dahulu.'));
    if(file.size>5000000) return reject(new Error('Ukuran file maksimal 5 MB.'));
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error('Gagal membaca file gambar.'));
    reader.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error('File bukan gambar yang valid.'));
      img.onload=()=>{
        const tryEncode=(maxDim,mime,quality)=>{
          const ratio=Math.min(maxDim/img.width,maxDim/img.height,1);
          const w=Math.max(1,Math.round(img.width*ratio));
          const h=Math.max(1,Math.round(img.height*ratio));
          const c=document.createElement('canvas');
          c.width=w;c.height=h;
          const ctx=c.getContext('2d');
          if(mime==='image/jpeg'){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);}
          ctx.drawImage(img,0,0,w,h);
          return c.toDataURL(mime,quality);
        };
        const candidates=[
          tryEncode(220,'image/png',1),
          tryEncode(160,'image/png',1),
          tryEncode(220,'image/webp',0.85),
          tryEncode(220,'image/jpeg',0.85),
          tryEncode(160,'image/jpeg',0.72),
          tryEncode(120,'image/jpeg',0.6)
        ];
        const ok=candidates.find(u=>u && u.length<=42000);
        if(!ok) return reject(new Error('Gambar terlalu kompleks untuk disimpan. Gunakan logo yang lebih sederhana/kecil.'));
        resolve(ok);
      };
      img.src=reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function buildLogoPickerHtml(inputName,currentLogo,labelText){
  const val=String(currentLogo||'').trim();
  return `<div class="field full">
    <label>${esc(labelText||'Logo (PNG/JPG, otomatis dikompres)')}</label>
    <input type="hidden" name="${esc(inputName)}" value="${esc(val)}">
    <div class="logo-picker">
      <div class="logo-preview-box" data-logo-preview="${esc(inputName)}">${val?`<img src="${esc(val)}" alt="Logo">`:'CJ'}</div>
      <div style="display:grid;gap:6px;flex:1;min-width:200px">
        <input type="file" accept="image/png,image/jpeg,image/webp" data-logo-file="${esc(inputName)}">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn small" data-logo-clear="${esc(inputName)}">Pakai Inisial CJ</button>
          <span class="muted" style="font-size:11px;align-self:center">Tersimpan di Google Spreadsheet</span>
        </div>
      </div>
    </div>
  </div>`;
}

function wireLogoPicker(formEl,inputName){
  if(!formEl) return;
  const hidden=formEl.querySelector(`input[name="${inputName}"]`);
  const fileInput=formEl.querySelector(`[data-logo-file="${inputName}"]`);
  const preview=formEl.querySelector(`[data-logo-preview="${inputName}"]`);
  const clearBtn=formEl.querySelector(`[data-logo-clear="${inputName}"]`);
  const renderPrev=val=>{
    if(hidden) hidden.value=val||'';
    if(preview) preview.innerHTML=val?`<img src="${esc(val)}" alt="Logo">`:'CJ';
  };
  if(fileInput){
    fileInput.onchange=async e=>{
      const f=e.target.files&&e.target.files[0];
      if(!f) return;
      try{
        const dataUrl=await compressLogoFile(f);
        renderPrev(dataUrl);
        toast('Logo siap disimpan.');
      }catch(err){toast(err.message||String(err),false);}
    };
  }
  if(clearBtn) clearBtn.onclick=()=>renderPrev('');
}

function applyRoleAndBranchUI(){
  if(!state.data || !state.data.user) return;
  state.user=state.data.user;
  if(state.data.branding) state.branding=state.data.branding;
  const owner=isOwner();
  document.querySelectorAll('[data-owner-only="1"]').forEach(el=>el.classList.toggle('hidden',!owner));
  if(!owner && ['laporan','analisis','admin_users'].includes(state.page)){
    state.page='dashboard';
  }
  document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===state.page));

  const chip=$('topUserChip');
  if(chip) chip.innerHTML=`${esc(state.user.nama)} <span class="role-badge">${esc(state.user.role)}</span>`;
  const sideInfo=$('sideUserInfo');
  if(sideInfo) sideInfo.innerHTML=`${esc(state.user.nama)} <span class="role-badge">${esc(state.user.role)}</span><div style="font-weight:500;font-size:11px;margin-top:3px;opacity:.85">${esc(state.user.cabangName||'')}</div>`;

  const sel=$('branchSelect'), locked=$('branchLockedLabel');
  const branches=(state.data.branches||[]).filter(b=>String(b.Aktif||'Ya').toLowerCase()==='ya'||String(b.ID)===String(state.branchId));
  if(owner){
    if(sel){
      sel.classList.remove('hidden');
      sel.innerHTML=`<option value="ALL">Semua Toko (Gabungan)</option>`+branches.map(b=>`<option value="${esc(b.ID)}">${esc(b.Nama)}</option>`).join('');
      sel.value=state.data.activeBranchId||'ALL';
      state.branchId=sel.value;
    }
    if(locked) locked.classList.add('hidden');
  }else{
    if(sel) sel.classList.add('hidden');
    if(locked){locked.classList.remove('hidden');locked.textContent=state.user.cabangName||'Cabang';}
    state.branchId=state.user.cabangId||'CABANG_1';
  }
  applyBrandingUI();
}

async function changeActiveBranch(branchId){
  if(!isOwner()) return;
  state.branchId=branchId||'ALL';
  try{localStorage.setItem('ceje_owner_branch',state.branchId);}catch(e){}
  await refresh();
}

async function refresh(){
  if(state.refreshing || !state.token) return;
  state.refreshing=true;
  const btn=$('refreshBtn');
  const oldText=btn?btn.innerHTML:'↻ Refresh';
  if(btn){btn.disabled=true;btn.innerHTML='<span class="spinner"></span>Memuat data...';}
  try{
    const r=await call('bootstrap',{branchId:state.branchId});
    if(!r||!r.success) throw Error(r&&r.message?r.message:'Gagal memuat data.');
    state.data=r;
    state.dashboardStale=false;
    state.modulePages={};
    state.loadedModules={};
    applyRoleAndBranchUI();
    await loadPageData(state.page,true);
    render();
  }catch(e){toast(e.message||String(e),false);}
  finally{
    state.refreshing=false;
    if(btn){btn.disabled=false;btn.innerHTML=oldText;}
  }
}

function toggleMenu(){ $('sidebar').classList.toggle('open');$('sidebarback').classList.toggle('show');}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>{
  if(b.getAttribute('data-owner-only')==='1' && !isOwner()){toast('Menu ini hanya untuk Owner.',false);return;}
  state.search='';
  $('sidebar').classList.remove('open');$('sidebarback').classList.remove('show');
  go(b.dataset.page);
}));
function pageTitle(){const map={dashboard:'Dashboard',transaksi:'Transaksi',pembayaran:'Riwayat Pembayaran',pengeluaran:'Pengeluaran & Kas',setoran:'Setoran Owner',stok:'Stok Bahan',pembelian:'Pembelian Bahan',supplier:'Supplier',jenis:'Jenis Cetakan',produksi:'Produksi',laporan:'Laporan Harian & Bulanan',analisis:'Analisis Cetakan & Stok',admin_users:'Kelola Cabang & Akun User'};return map[state.page]||'CEJE PRINT';}

function formatTanggalID(value, withDayName){
  if(value===null || value===undefined || value==='') return '';
  var s=String(value).trim(), m=s.match(/^(\d{4})-(\d{2})-(\d{2})/), d;
  if(m) d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12,0,0);
  else { d=new Date(s); if(isNaN(d.getTime())) return s; }
  var opts=withDayName?{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'}:{day:'2-digit',month:'2-digit',year:'numeric'};
  return d.toLocaleDateString('id-ID',opts);
}

function render(){if(!state.data)return;$('topTitle').textContent=pageTitle();$('todayText').textContent=formatTanggalID(new Date(),true);const p=state.page; if(p==='dashboard')renderDashboard();else if(p==='pembayaran')renderPayments();else if(p==='laporan')renderReport();else if(p==='analisis')renderAnalysis();else if(p==='admin_users')renderAdminUsers();else renderModule(p);}
function statCard(label,value,hint){return `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="hint">${hint||''}</div></div>`;}
function toggleDashboardMoney(){
  dashboardMoneyHidden=!dashboardMoneyHidden;
  renderDashboard();
}
function dashboardMoney(value){
  return dashboardMoneyHidden ? 'Rp •••••••' : rupiah(value);
}
function setDashboardView(view){
  dashboardView=view==='all'?'all':'monthly';
  renderDashboard();
}
function dashboardTrendSeries(){
  return (state.data.dashboard.trendSeries||[]).map(item=>Object.assign({},item,{
    label:new Date(item.key+'-01T12:00:00').toLocaleDateString('id-ID',{month:'short'})
  }));
}
function dashboardCompactAmount(value){
  const amount=Number(value)||0;
  if(amount>=1000000000)return 'Rp '+(amount/1000000000).toLocaleString('id-ID',{maximumFractionDigits:1})+' M';
  if(amount>=1000000)return 'Rp '+(amount/1000000).toLocaleString('id-ID',{maximumFractionDigits:1})+' jt';
  if(amount>=1000)return 'Rp '+(amount/1000).toLocaleString('id-ID',{maximumFractionDigits:1})+' rb';
  return 'Rp '+amount.toLocaleString('id-ID',{maximumFractionDigits:0});
}
function dashboardTrendChart(series){
  const width=720,height=270,left=62,right=18,top=18,bottom=42;
  const plotWidth=width-left-right,plotHeight=height-top-bottom;
  const maxValue=Math.max(1,...series.flatMap(m=>[m.orders,m.payments]));
  const point=(index,value)=>({x:left+index*plotWidth/(series.length-1),y:top+plotHeight-(value/maxValue)*plotHeight});
  const line=(field)=>series.map((m,i)=>{const p=point(i,m[field]);return p.x+','+p.y;}).join(' ');
  const grid=[0,1,2,3].map(step=>{
    const y=top+plotHeight-step*plotHeight/3;
    const label=dashboardMoneyHidden?'•••':dashboardCompactAmount(maxValue*step/3);
    return `<line class="chart-grid" x1="${left}" y1="${y}" x2="${width-right}" y2="${y}"/><text x="${left-10}" y="${y+4}" text-anchor="end">${esc(label)}</text>`;
  }).join('');
  const labels=series.map((m,i)=>{const p=point(i,0);return `<text x="${p.x}" y="${height-12}" text-anchor="middle">${esc(m.label)}</text>`;}).join('');
  const dots=(field,className)=>series.map((m,i)=>{const p=point(i,m[field]);const title=dashboardMoneyHidden?m.label+': nominal disembunyikan':m.label+': '+dashboardCompactAmount(m[field]);return `<circle class="${className}" cx="${p.x}" cy="${p.y}" r="4"><title>${esc(title)}</title></circle>`;}).join('');
  return `<svg class="dashboard-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik tren nilai order dan pembayaran enam bulan terakhir">${grid}<polyline class="chart-line chart-order" points="${line('orders')}"/><polyline class="chart-line chart-payment" points="${line('payments')}"/>${dots('orders','chart-order')}${dots('payments','chart-payment')}${labels}</svg>`;
}
async function changeDashboardMonth(value){
  if(!value) return;
  dashboardMonth=value;
  try{
    const r=await call('dashboard',{month:dashboardMonth});
    if(!r || r.success===false) throw new Error(r&&r.message?r.message:'Gagal memuat dashboard bulan tersebut.');
    state.data.dashboard=r;
    state.dashboardStale=false;
    renderDashboard();
  }catch(e){
    toast(e.message||String(e),false);
  }
}
async function refreshDashboardIfStale(){
  if(!state.dashboardStale||state.dashboardRefreshing||!state.token)return;
  state.dashboardRefreshing=true;
  const requestedMonth=dashboardMonth;
  try{
    const r=await call('dashboard',{month:requestedMonth});
    if(!r||r.success===false)throw new Error(r&&r.message?r.message:'Gagal memperbarui dashboard.');
    if(requestedMonth===dashboardMonth){
      state.data.dashboard=r;
      state.dashboardStale=false;
      if(state.page==='dashboard')renderDashboard();
    }
  }catch(e){
    toast(e.message||String(e),false);
  }finally{
    state.dashboardRefreshing=false;
  }
}
function shiftDashboardMonth(step){
  const parts=dashboardMonth.split('-').map(Number);
  const d=new Date(parts[0],parts[1]-1+step,1);
  const value=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  changeDashboardMonth(value);
}
function renderDashboard(){
  const d=state.data.dashboard||{};
  const isAll=dashboardView==='all';
  const recent=isAll?(d.recentOrdersAll||[]):(d.recentOrders||[]);
  const totalOrder=isAll?d.totalOrderAll:d.totalOrder;
  const totalReceived=isAll?d.totalReceivedAll:d.totalReceived;
  const totalExpense=isAll?d.totalExpenseAll:d.totalExpense;
  const cashBalance=isAll?d.cashBalanceAll:d.cashBalance;
  const bankBalance=isAll?d.bankBalanceAll:d.bankBalance;
  const orderCount=isAll?d.orderCountAll:d.orderCount;
  const totalSetoran=isAll?d.totalSetoranAll:d.totalSetoran;
  const setoranCash=isAll?d.setoranCashAll:d.setoranCash;
  const setoranTransfer=isAll?d.setoranTransferAll:d.setoranTransfer;
  const setoranDiterima=isAll?d.setoranDiterimaAll:d.setoranDiterima;
  const setoranPending=isAll?d.setoranPendingAll:d.setoranPending;
  const monthText=new Date(dashboardMonth+'-01T12:00:00').toLocaleDateString('id-ID',{month:'long',year:'numeric'});
  const periodLabel=isAll?'Akumulasi seluruh data sejak awal':'Ringkasan aktivitas '+monthText;
  const trendSeries=dashboardTrendSeries();
  const trendChart=dashboardTrendChart(trendSeries);
  const workCounts=d.productionWorkload||['Antrian','Proses','Finishing'].map(status=>({status,count:0}));
  const activeWork=workCounts.reduce((sum,item)=>sum+item.count,0);
  $('content').innerHTML=`
    <div class="pagehead">
      <div><h2>Ringkasan Usaha</h2><p>${periodLabel}</p></div>
      <div class="toolbar">
        <button class="btn" type="button" onclick="toggleDashboardMoney()">${dashboardMoneyHidden?'◉ Tampilkan Nominal':'◎ Sembunyikan Nominal'}</button>
        <button class="btn primary" onclick="newRecord('transaksi')">＋ Transaksi Baru</button>
      </div>
    </div>
    <div class="toolbar" style="margin-bottom:16px;gap:8px;flex-wrap:wrap">
      <button class="btn ${!isAll?'primary':''}" onclick="setDashboardView('monthly')">Dashboard Bulan Ini</button>
      <button class="btn ${isAll?'primary':''}" onclick="setDashboardView('all')">Dashboard Akumulasi</button>
      ${!isAll?`
        <span style="font-weight:700;color:var(--muted);margin-left:8px">PILIH BULAN</span>
        <button class="btn" type="button" onclick="shiftDashboardMonth(-1)" aria-label="Bulan sebelumnya">‹</button>
        <input id="dashboardMonthPicker" type="month" value="${dashboardMonth}" onchange="changeDashboardMonth(this.value)" style="max-width:180px">
        <button class="btn" type="button" onclick="shiftDashboardMonth(1)" aria-label="Bulan berikutnya">›</button>
      `:''}
    </div>
    <div class="cards">
      ${statCard(isAll?'TOTAL ORDER KESELURUHAN':'TOTAL ORDER '+monthText.toLocaleUpperCase('id-ID'),dashboardMoney(totalOrder),orderCount+' transaksi')}
      ${statCard(isAll?'TOTAL PEMBAYARAN KESELURUHAN':'PEMBAYARAN DITERIMA',dashboardMoney(totalReceived),isAll?'Seluruh pembayaran tercatat':'Pembayaran masuk '+monthText)}
      ${statCard('TOTAL PIUTANG',dashboardMoney(d.receivable),d.unpaidCount+' transaksi belum lunas')}
      ${statCard(isAll?'TOTAL PENGELUARAN KESELURUHAN':'PENGELUARAN '+monthText.toLocaleUpperCase('id-ID'),dashboardMoney(totalExpense),'Biaya operasional')}
    </div>
    <div class="cards">
      ${statCard('SALDO KAS CASH',dashboardMoney(cashBalance),isAll?'Akumulasi cash masuk dikurangi pengeluaran cash':'Cash masuk dikurangi pengeluaran cash '+monthText)}
      ${statCard('SALDO BANK',dashboardMoney(bankBalance),isAll?'Akumulasi transfer masuk dikurangi transfer keluar':'Transfer masuk dikurangi transfer keluar '+monthText)}
      ${statCard('BAHAN STOK MENIPIS',d.lowStock+' item','Perlu pemeriksaan stok')}
      ${statCard(isAll?'TOTAL ORDER KESELURUHAN':'JUMLAH ORDER '+monthText.toLocaleUpperCase('id-ID'),orderCount,'Jumlah pesanan')}
    </div>
    <section class="panel">
      <div class="panelhead"><div><h3>Setoran ke Owner</h3><span class="muted">Dikelompokkan menurut Periode; saldo kas/bank memakai Tanggal setor</span></div><button class="btn small ghost" onclick="go('setoran')">Kelola setoran</button></div>
      <div class="panelbody" style="display:flex;gap:32px;flex-wrap:wrap;align-items:center">
        <div><div class="label">TOTAL DISETORKAN</div><strong>${dashboardMoney(totalSetoran)}</strong></div>
        <div><div class="label">CASH</div><strong>${dashboardMoney(setoranCash)}</strong></div>
        <div><div class="label">TRANSFER</div><strong>${dashboardMoney(setoranTransfer)}</strong></div>
        <div><div class="label">DITERIMA OWNER</div><strong>${dashboardMoney(setoranDiterima)}</strong></div>
        <div><div class="label">MENUNGGU KONFIRMASI</div><strong>${dashboardMoney(setoranPending)}</strong></div>
      </div>
    </section>
    <div class="dashboard-insights">
      <section class="panel">
        <div class="panelhead"><div><h3>Tren Usaha</h3><span class="muted">Order dan pembayaran · 6 bulan terakhir</span></div></div>
        <div class="panelbody">
          <div class="dashboard-legend"><span><i></i>Nilai order</span><span><i class="payment-dot"></i>Pembayaran diterima</span></div>
          ${trendChart}
        </div>
      </section>
      <section class="panel">
        <div class="panelhead"><div><h3>Beban Produksi</h3><span class="muted">Pekerjaan yang belum selesai</span></div><button class="btn small ghost" onclick="go('produksi')">Lihat antrean</button></div>
        <div class="panelbody">
          <div class="workload-total"><strong>${activeWork}</strong><span>pekerjaan aktif</span></div>
          <div class="workload-list">${workCounts.map(item=>`<div class="workload-row"><div class="workload-label"><span>${item.status}</span><span>${item.count}</span></div><div class="workload-track"><div class="workload-fill" style="width:${activeWork?Math.round(item.count/activeWork*100):0}%"></div></div></div>`).join('')}</div>
        </div>
      </section>
    </div>
    <section class="panel dashboard-recent-panel">
      <div class="panelhead"><h3>Transaksi ${isAll?'Terakhir':monthText}</h3><button class="btn small ghost" onclick="go('transaksi')">Lihat semua</button></div>
      <div class="tablewrap dashboard-recent-scroll"><table><thead><tr><th>No Nota</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>
        ${recent.length?recent.map(o=>`<tr><td><b>${esc(o['No Nota'])}</b></td><td>${esc(o.Customer)}</td><td>${dashboardMoney(o.Total)}</td><td><span class="status ${normStatus(o.Status)}">${esc(o.Status)}</span></td></tr>`).join(''):`<tr><td colspan="4" class="empty">Belum ada transaksi pada periode ini</td></tr>`}
      </tbody></table></div>
    </section>
    `;
}

const MODULE_PAGE_SIZE=50;
async function loadModulePage(key,append,limit){
  if(key==='produksi')return refreshProductionView(append?((state.modulePages.produksi||{}).nextOffset||0):0,!!append);
  const current=state.modulePages[key]||{};
  const offset=append?(current.nextOffset||0):0;
  const response=await call('modulePage',{module:key,offset:offset,limit:limit||MODULE_PAGE_SIZE});
  if(!response||!response.success)throw Error(response&&response.message||'Gagal memuat data '+key+'.');
  const oldRows=key==='pembayaran'?(state.data.modules.pembayaran||[]):((state.data.modules[key]||{}).rows||[]);
  const rows=append?oldRows.concat(response.rows||[]):(response.rows||[]);
  if(key==='pembayaran')state.data.modules.pembayaran=rows;
  else state.data.modules[key].rows=rows;
  state.modulePages[key]=response;
  state.loadedModules[key]=true;
  return response;
}
async function loadAllModulePages(key){
  let page=state.loadedModules[key]?state.modulePages[key]:await loadModulePage(key,false,500);
  while(page.hasMore)page=await loadModulePage(key,true,500);
}
async function loadPageData(page,force){
  if(!state.data)return;
  const dependencies={
    transaksi:['transaksi'],pembayaran:['pembayaran'],pengeluaran:['pengeluaran'],setoran:['setoran'],stok:['stok'],
    pembelian:['pembelian'],supplier:['supplier'],jenis:['jenis']
  };
  if(page==='produksi'){
    await loadAllModulePages('stok');
    await refreshProductionView(0,false);
    return;
  }
  const keys=dependencies[page]||[];
  await Promise.all(keys.map(async key=>{
    if(force||!state.loadedModules[key])await loadModulePage(key,false);
  }));
  if(page==='pembelian')await Promise.all([loadAllModulePages('stok'),loadAllModulePages('supplier')]);
}
async function go(p){
  state.page=p;
  document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===p));
  if(['dashboard','laporan','analisis','admin_users'].includes(p)){
    render();
    if(p==='dashboard')refreshDashboardIfStale();
    return;
  }
  $('topTitle').textContent=pageTitle();
  $('content').innerHTML='<div class="panel"><div class="panelbody muted">Memuat data...</div></div>';
  try{
    await loadPageData(p,false);
    if(state.page===p)render();
  }catch(e){$('content').innerHTML='<div class="panel"><div class="panelbody" style="color:var(--red)">'+esc(e.message||String(e))+'</div></div>';}
}
function moduleInfo(key){return state.data.modules[key];}
function isBranchModule(key){return ['transaksi','pengeluaran','setoran','stok','pembelian','produksi'].includes(key);}
function modulePaginationHtml(key){
  const page=state.modulePages[key];
  if(!page)return '';
  const shown=key==='pembayaran'?(state.data.modules.pembayaran||[]).length:((state.data.modules[key]||{}).rows||[]).length;
  return `<div class="toolbar" style="justify-content:center;padding:12px 0"><span class="muted">Menampilkan ${shown} dari ${page.total} data</span>${page.hasMore?`<button class="btn small" type="button" onclick="loadMoreModuleRows('${key}')">Muat 100 data berikutnya</button>`:''}</div>`;
}
async function loadMoreModuleRows(key){
  const page=state.modulePages[key];
  if(!page||!page.hasMore)return;
  const button=document.querySelector('#modulePagination button');
  if(button){button.disabled=true;button.textContent='Memuat...';}
  try{
    if(key==='produksi'){
      await refreshProductionView(page.nextOffset,true);
      return;
    }
    await loadModulePage(key,true);
    if(state.page!==key)return;
    if(key==='pembayaran'){
      const rows=state.data.modules.pembayaran||[];
      $('paymentTableBody').innerHTML=paymentBodyHtml(rows,[]);
      $('paymentCount').textContent=rows.length+' dari '+state.modulePages[key].total+' pembayaran';
      $('modulePagination').innerHTML=modulePaginationHtml(key);
    }else{
      const rows=state.data.modules[key].rows||[];
      $('moduleTableBody').innerHTML=moduleBodyHtml(key,moduleHeaders(key),rows);
      $('moduleCount').textContent=rows.length+' dari '+state.modulePages[key].total+' data';
      $('modulePagination').innerHTML=modulePaginationHtml(key);
    }
  }catch(e){toast(e.message||String(e),false);if(button){button.disabled=false;button.textContent='Muat 100 data berikutnya';}}
}
function branchSelectFieldHtml(selectedId,labelText){
  if(!isOwner()) return '';
  const branches=(state.data.branches||[]).filter(b=>String(b.Aktif||'Ya').toLowerCase()==='ya'||String(b.ID)===String(selectedId));
  const defId=(selectedId && selectedId!=='ALL')?selectedId:(state.branchId && state.branchId!=='ALL'?state.branchId:(branches[0]?branches[0].ID:'CABANG_1'));
  return `<div class="field"><label>${esc(labelText||'Cabang Toko')} *</label><select name="CabangID" required>${branches.map(b=>`<option value="${esc(b.ID)}" ${String(b.ID)===String(defId)?'selected':''}>${esc(b.Nama)} (${esc(b.Kode)})</option>`).join('')}</select></div>`;
}
function moduleHeaders(key){
  const showBranch=isOwner() && state.branchId==='ALL' && isBranchModule(key);
  const cols=key==='transaksi'?['Tanggal','No Nota','Customer','Uraian','Total','Total Bayar','Sisa Tagihan','Status']:
    key==='stok'?['Nama','Kategori','Satuan','Stok Akhir','Stok Minimum','Harga Rata-rata']:
    key==='pembelian'?['Tanggal','No Pembelian','Supplier','Nama Bahan','Qty','Total','Metode']:
    key==='pengeluaran'?['Tanggal','Kategori','Deskripsi','Metode','Jumlah']:
    key==='setoran'?['Periode','Tanggal','Metode','Jumlah','Status','Referensi']:
    key==='supplier'?['Nama','Kontak','Telepon','Alamat','Aktif']:
    key==='jenis'?['Nama','Satuan','Harga Default','Aktif']:
    key==='produksi'?['No Nota','Customer','Uraian Pekerjaan','Qty','Status','Mesin','Operator','Mulai','Selesai']:
    ['No Nota','Status','Mesin','Operator','Mulai','Selesai'];
  return showBranch?['Cabang'].concat(cols):cols;
}
function rollEquivalentLabel(quantity,unit){
  const normalized=String(unit||'').trim().toLowerCase().replace(/²/g,'2').replace(/\s+/g,'');
  if(!['m2','mpersegi','meterpersegi'].includes(normalized))return '';
  const area=Number(quantity);
  if(!Number.isFinite(area)||area<=0)return '';
  const rolls=(area/190).toLocaleString('id-ID',{maximumFractionDigits:2});
  return `<span class="muted" title="Perkiraan berdasarkan 190 m² per roll; luas aktual mengikuti panjang dan lebar efektif roll.">(${rolls} roll)</span>`;
}
async function changeSetoranOwnerStatus(id,status,branchId){
  const prompt=status==='Diterima'?'Tandai setoran ini sudah diterima Owner?':'Batalkan pencatatan setoran? Nominal tidak lagi mengurangi saldo toko; pastikan dana masih berada di toko.';
  if(!confirm(prompt))return;
  try{
    const result=await call('updateSetoranOwnerStatus',{id:id,status:status,branchId:branchId});
    if(!result||!result.success)throw Error(result&&result.message||'Status setoran gagal diperbarui.');
    toast(result.message||'Status setoran diperbarui.');
    await refreshSetoranPageAndDashboard();
  }catch(e){toast(e.message||String(e),false);}
}
async function refreshSetoranPageAndDashboard(){
  const results=await Promise.all([
    call('dashboard',{month:dashboardMonth}),
    call('modulePage',{module:'setoran',offset:0,limit:MODULE_PAGE_SIZE})
  ]);
  const dashboard=results[0],page=results[1];
  if(!dashboard||!dashboard.success)throw Error(dashboard&&dashboard.message||'Gagal memperbarui ringkasan dashboard.');
  if(!page||!page.success)throw Error(page&&page.message||'Gagal memperbarui daftar setoran.');
  state.data.dashboard=dashboard;
  state.data.modules.setoran.rows=page.rows||[];
  state.modulePages.setoran=page;
  state.loadedModules.setoran=true;
  if(state.page==='setoran')render();
}
function moduleBodyHtml(key,headers,rows){
  const owner=isOwner();
  if(key==='setoran')return rows.map(function(row){
    const actions=`<button class="btn small" onclick="editRecord('setoran','${esc(row.ID)}')">Edit</button>${owner&&String(row.Status||'Menunggu')==='Menunggu'?` <button class="btn small primary" onclick="changeSetoranOwnerStatus('${esc(row.ID)}','Diterima','${esc(row.CabangID||'')}')">Terima</button> <button class="btn small danger" onclick="changeSetoranOwnerStatus('${esc(row.ID)}','Dibatalkan','${esc(row.CabangID||'')}')">Batalkan</button>`:''}`;
    const cells=headers.map(function(header){
      if(header==='Cabang')return `<td><span class="branch-badge">${esc(row.CabangNama||row.CabangID||'')}</span></td>`;
      if(header==='Jumlah')return `<td>${rupiah(row.Jumlah)}</td>`;
      if(header==='Status')return `<td><span class="status ${normStatus(row.Status)}">${esc(row.Status||'Menunggu')}</span></td>`;
      return `<td>${esc(row[header]||'')}</td>`;
    }).join('');
    return `<tr>${cells}<td><div class="actions">${actions}</div></td></tr>`;
  }).join('');
  return rows.map(r=>`<tr>${headers.map(h=>{
    if(h==='Cabang') return `<td><span class="branch-badge">${esc(r.CabangNama||r.CabangID||'Toko 1')}</span></td>`;
    if(key==='stok'&&h==='Stok Akhir') return `<td>${esc(r[h])} ${rollEquivalentLabel(r[h],r.Satuan)}</td>`;
    if(key==='produksi'){
      var tr=productionTransaction(r);
      if(h==='Customer') return `<td>${esc(tr.Customer||'')}</td>`;
      if(h==='Uraian Pekerjaan') return `<td>${esc(tr.Uraian||'')}</td>`;
      if(h==='Qty') return `<td>${esc(tr.Qty||'')} ${esc(tr.Satuan||'')}</td>`;
    }
    return `<td>${h==='Total'||h==='Total Bayar'||h==='Sisa Tagihan'||h==='Jumlah'||h==='Harga Default'||h==='Harga Rata-rata'?rupiah(r[h]):h==='Status'?`<span class="status ${normStatus(r[h])}">${esc(r[h])}</span>`:esc(r[h])}</td>`;
  }).join('')}<td><div class="actions">${key==='transaksi'?`<button class="btn small" onclick="openReceipt('${esc(r['No Nota'])}')">Nota</button><button class="btn small ghost" onclick="editRecord('transaksi','${r.ID}')">Edit</button><button class="btn small primary" onclick="paymentFor('${r.ID}')">Bayar</button>${owner?`<button class="btn small danger" onclick="removeRecord('transaksi','${r.ID}')">Hapus</button>`:''}`:key==='stok'?`<button class="btn small ghost" onclick="stockFor('${r.ID}')">Mutasi</button><button class="btn small" onclick="editRecord('stok','${r.ID}')">Edit</button>${owner?`<button class="btn small danger" onclick="removeRecord('stok','${r.ID}')">Hapus</button>`:''}`:key==='pembelian'?`<span class="muted">Otomatis menambah stok</span>`:key==='produksi'?productionActionsHtml(r):`<button class="btn small" onclick="editRecord('${key}','${r.ID}')">Edit</button>${owner?`<button class="btn small danger" onclick="removeRecord('${key}','${r.ID}')">Hapus</button>`:''}`}</div></td></tr>`).join('');
}
function productionTransaction(r){
  if(r.TransaksiData)return r.TransaksiData;
  return (state.data.modules.transaksi.rows||[]).find(function(o){
    return String(o.ID)===String(r.TransaksiID);
  }) || {};
}
function productionActionsHtml(r){
  var status=String(r.Status||'Antrian');
  var id=esc(r.ID);
  if(status==='Selesai') return '<span class="muted">Produksi selesai</span><button class="btn small ghost" onclick="correctFinishedProduction(\''+id+'\')">✎ Edit Alokasi</button>';
  if(status==='Dibatalkan') return '<button class="btn small primary" onclick="reopenProduction(\''+id+'\')">Buka Kembali</button>';
  var hasAlloc=!!(state.productionAllocations && state.productionAllocations[String(r.ID)]);
  var allocLabel=hasAlloc?'✓ Alokasi Tersimpan':'Alokasi';
  var allocClass=hasAlloc?'btn small allocation-done':'btn small ghost';
  var html='<button class="'+allocClass+'" onclick="openProductionAllocation(\''+id+'\')">'+allocLabel+'</button>';
  if(status==='Antrian' && hasAlloc) html+='<button class="btn small" onclick="startProduction(\''+id+'\')">Mulai</button>';
  else if(status==='Antrian') html+='<button class="btn small" disabled title="Simpan alokasi bahan terlebih dahulu">Mulai</button>';
  if(status==='Proses') html+='<button class="btn small primary" onclick="openProductionFinish(\''+id+'\',false)">Selesaikan</button>';
  html+='<button class="btn small danger" onclick="openProductionFinish(\''+id+'\',true)">Batalkan</button>';
  return html;
}
function productionOrder(productionId){
  var list=state.data.modules.produksi.rows||[];
  return list.find(function(x){return String(x.ID)===String(productionId);});
}
function materialOptions(selected, branchId){
  return (state.data.modules.stok.rows||[]).filter(function(s){
    return !branchId || String(s.CabangID||'CABANG_1')===String(branchId);
  }).map(function(s){
    return '<option value="'+esc(s.ID)+'" '+(String(s.ID)===String(selected)?'selected':'')+'>'+esc(s.Nama)+' ('+esc(s.Satuan)+')</option>';
  }).join('');
}
function allocationRollDetails(value){
  if(Array.isArray(value))return value;
  if(!value)return [];
  try{var parsed=JSON.parse(value);return Array.isArray(parsed)?parsed:[];}catch(e){return [];}
}
function addAllocationRow(materialId,qty,rollDetails,branchId){
  var host=$('allocationRows'); if(!host)return;
  var prodBranch=branchId || host.getAttribute('data-branch') || '';
  var row=document.createElement('div'); row.className='allocation-row';
  row.style.cssText='padding:12px;border:1px solid var(--line);border-radius:12px;margin:10px 0;background:var(--panel);';
  row.innerHTML='<div class="formgrid">'+
    '<div class="field"><label>Bahan</label><select class="alloc-material">'+materialOptions(materialId||'', prodBranch)+'</select></div>'+
    '<div class="field"><label>Jumlah alokasi (m²)</label><input class="alloc-qty" type="number" min="0.0001" step="any" value="'+esc(qty||'')+'" placeholder="Masukkan kebutuhan m²"></div>'+
    '<div class="field full alloc-roll-wrap hidden"><div class="note" style="margin-top:0">Masukkan kebutuhan dalam m². Pilih satu roll; panjang yang dipotong akan dihitung otomatis berdasarkan lebar efektif roll.</div><div class="alloc-roll-list"></div><div class="muted alloc-roll-total" style="margin-top:8px">Panjang potong otomatis: —</div></div>'+
    '<div class="field full"><button type="button" class="btn small danger alloc-remove">Hapus bahan</button></div></div>';
  host.appendChild(row);
  row.__savedRolls=allocationRollDetails(rollDetails);
  row.querySelector('.alloc-remove').onclick=function(){row.remove();};
  row.querySelector('.alloc-material').addEventListener('change',function(){
    row.__allocationReady=loadAllocationRollEditor(row,[],true);
  });
  row.querySelector('.alloc-qty').addEventListener('input',function(){updateAllocationRollSummary(row);});
  row.__allocationReady=loadAllocationRollEditor(row,row.__savedRolls,false);
}
function addAllocationRollRow(row,rolls,selected){
  var host=row.querySelector('.alloc-roll-list');
  var options=(rolls||[]).map(function(r){
    return '<option value="'+esc(r.ID)+'" data-width="'+esc(r['Lebar Efektif'])+'" data-remaining="'+esc(r['Panjang Sisa'])+'" '+(selected&&String(selected.RollID)===String(r.ID)?'selected':'')+'>'+esc(r['No Pembelian']||r.ID)+' · sisa '+esc(r['Panjang Sisa'])+' m · lebar efektif '+esc(r['Lebar Efektif'])+' m</option>';
  }).join('');
  var item=document.createElement('div');item.className='formgrid alloc-roll-row';item.style.cssText='padding:8px 0;border-top:1px solid var(--line);';
  item.innerHTML='<div class="field"><label>Pilih satu roll</label><select class="alloc-roll-id">'+options+'</select></div>'+
    '<div class="field"><label>Panjang yang dipotong (otomatis, meter)</label><input class="alloc-roll-length" type="number" min="0" step="0.000001" readonly></div>'+
    '<div class="field full"><div class="muted alloc-roll-calc">Masukkan jumlah alokasi m² untuk menghitung panjang potong.</div></div>';
  host.appendChild(item);
  item.querySelector('.alloc-roll-id').addEventListener('change',function(){updateAllocationRollSummary(row);});
  updateAllocationRollSummary(row);
}
function updateAllocationRollSummary(row){
  var wrap=row.querySelector('.alloc-roll-wrap');
  if(!wrap||wrap.classList.contains('hidden'))return;
  var qty=finishNum(row.querySelector('.alloc-qty').value);
  var item=row.querySelector('.alloc-roll-row');
  var valid=false,totalLength=0,area=0;
  if(item){
    var sel=item.querySelector('.alloc-roll-id'),input=item.querySelector('.alloc-roll-length');
    var opt=sel&&sel.options[sel.selectedIndex];
    var width=finishNum(opt&&opt.getAttribute('data-width'));
    var remain=finishNum(opt&&opt.getAttribute('data-remaining'));
    var length=width>0&&qty>0?qty/width:0;
    input.value=length>0?length.toFixed(6):'';
    area=length*width;totalLength=length;
    valid=!!(sel&&sel.value&&qty>0&&width>0&&length>0&&length<=remain+0.000001);
    var calc=item.querySelector('.alloc-roll-calc');
    if(calc){
      calc.textContent=width>0
        ? 'Kebutuhan '+qty.toLocaleString('id-ID',{maximumFractionDigits:3})+' m² ÷ lebar efektif '+width.toLocaleString('id-ID')+' m = potong '+length.toLocaleString('id-ID',{maximumFractionDigits:6})+' meter. Sisa roll '+remain.toLocaleString('id-ID')+' m.'
        : 'Pilih roll untuk menghitung panjang potong otomatis.';
      calc.style.color=length>remain?'#b42318':'';
    }
  }
  row.dataset.rollValid=valid?'1':'0';
  var label=row.querySelector('.alloc-roll-total');
  if(label){
    label.textContent='Panjang yang akan dipotong: '+(totalLength>0?totalLength.toLocaleString('id-ID',{maximumFractionDigits:6})+' meter':'—')+' · Alokasi: '+qty.toLocaleString('id-ID',{maximumFractionDigits:3})+' m²';
    label.style.color=item&&totalLength>0&&!valid?'#b42318':'';
  }
}
async function loadAllocationRollEditor(row,savedRolls,reset){
  var materialId=row.querySelector('.alloc-material').value;
  var wrap=row.querySelector('.alloc-roll-wrap'),list=row.querySelector('.alloc-roll-list');
  wrap.classList.add('hidden');list.innerHTML='';row.__availableRolls=[];row.dataset.rollMode='0';
  if(!materialId)return;
  try{
    var opt=await call('getProductionFinishOptions',{BahanIDs:[materialId]});
    var cfg=(opt&&opt.configs&&opt.configs[String(materialId)])||{};
    var stock=(state.data.modules.stok.rows||[]).find(function(s){return String(s.ID)===String(materialId);})||{};
    var tracked=!!(opt&&opt.hasRolls&&opt.hasRolls[String(materialId)]&&String(cfg['Tipe Stok']||'').toUpperCase()==='LARGE'&&String(stock.Satuan||'').toLowerCase().replace('²','2')==='m2');
    if(!tracked)return;
    wrap.classList.remove('hidden');row.dataset.rollMode='1';
    row.__availableRolls=(opt.rolls&&opt.rolls[String(materialId)])||[];
    if(!row.__availableRolls.length){
      list.innerHTML='<div class="note">Tidak ada roll tersedia untuk bahan ini. Periksa stok roll terlebih dahulu.</div>';
      row.dataset.rollValid='0';return;
    }
    var details=reset?[]:(savedRolls||[]);
    // Satu alokasi roll menggunakan satu roll. Jika data lama berisi beberapa roll,
    // jumlah luas lama dipertahankan dan pengguna memilih satu roll untuk koreksi.
    var selected=details.length?details[0]:null;
    if(details.length>1){
      var oldArea=details.reduce(function(sum,d){
        var found=row.__availableRolls.find(function(r){return String(r.ID)===String(d.RollID);});
        return sum+(found?finishNum(found['Lebar Efektif'])*finishNum(d.Panjang):0);
      },0);
      if(oldArea>0)row.querySelector('.alloc-qty').value=oldArea.toFixed(3);
    }
    addAllocationRollRow(row,row.__availableRolls,selected);
    updateAllocationRollSummary(row);
  }catch(e){toast('Gagal memuat data roll: '+(e.message||e),false);}
}
async function openProductionAllocation(id){
  var p=productionOrder(id); if(!p)return;
  var trx=productionTransaction(p);
  var jobInfo='<div class="panel" style="padding:12px;margin-bottom:12px"><b>Detail Pekerjaan</b><div style="margin-top:8px">Uraian: <b>'+esc(trx.Uraian||'-')+'</b></div><div>Qty: <b>'+esc(trx.Qty||0)+' '+esc(trx.Satuan||'')+'</b></div><div>Customer: '+esc(trx.Customer||'-')+'</div></div>';
  openModal('Alokasi Bahan - '+esc(p['No Nota']),jobInfo+'<div class="note">Tentukan jumlah bahan dan, khusus bahan roll, pilih roll serta panjang yang dialokasikan di sini. Saat klik Selesaikan, pemakaian akan mengikuti alokasi ini otomatis.</div>'+
    '<form id="allocationForm"><input type="hidden" name="ProduksiID" value="'+esc(id)+'"><div id="allocationRows" data-branch="'+esc(p.CabangID||'')+'"><div class="muted">Memuat alokasi...</div></div>'+ 
    '<button type="button" id="allocationAddButton" class="btn small ghost" onclick="addAllocationRow()" disabled>+ Tambah Bahan</button>'+ 
    '<div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button id="allocationSaveButton" class="btn primary" type="submit" disabled>Simpan Alokasi</button></div></form>');
  try{
  var existing=await call('getProductionAllocationData',{ProduksiID:id});
  if(!existing||!existing.success)throw Error(existing&&existing.message||'Gagal memuat alokasi.');
  var allocations=existing.allocations||[];
  var allocationHost=$('allocationRows');
  if(!allocationHost)return;
  allocationHost.innerHTML='';
  if(allocations.length) allocations.forEach(function(a){addAllocationRow(a.BahanID,a['Qty Alokasi'],allocationRollDetails(a['Detail Roll']),p.CabangID||'');});
  else addAllocationRow('','','',p.CabangID||'');
  $('allocationAddButton').disabled=false;
  $('allocationSaveButton').disabled=false;
  $('allocationForm').onsubmit=async function(e){
    e.preventDefault(); if(state.saving)return;
    var rows=Array.from(document.querySelectorAll('.allocation-row'));
    await Promise.all(rows.map(function(row){return row.__allocationReady||Promise.resolve();}));
    var items=[];
    for(var i=0;i<rows.length;i++){
      var row=rows[i],rolls=[];
      if(row.dataset.rollMode==='1'){
        if(row.dataset.rollValid!=='1'){toast('Masukkan jumlah alokasi m² dan pilih satu roll yang panjang sisanya mencukupi.',false);return;}
        var rollRow=row.querySelector('.alloc-roll-row');
        rolls=[{RollID:rollRow.querySelector('.alloc-roll-id').value,Panjang:Number(rollRow.querySelector('.alloc-roll-length').value||0)}];
      }
      items.push({BahanID:row.querySelector('.alloc-material').value,Qty:Number(row.querySelector('.alloc-qty').value||0),Rolls:rolls});
    }
    state.saving=true;
    try{
      var r=await call('saveProductionAllocation',{ProduksiID:id,items:items});
      if(!r||!r.success)throw Error(r&&r.message||'Alokasi gagal disimpan.');
      toast(r.message);$('modal').classList.remove('show');
      state.productionAllocations=state.productionAllocations||{};
      state.productionAllocations[String(id)]=true;
      var body=$('moduleTableBody');
      if(body&&state.page==='produksi')body.innerHTML=moduleBodyHtml('produksi',moduleHeaders('produksi'),state.data.modules.produksi.rows||[]);
    }catch(err){toast(err.message||String(err),false);}
    finally{state.saving=false;}
  };
  }catch(err){
    var allocationRows=$('allocationRows');
    if(allocationRows)allocationRows.innerHTML='<div class="muted">Gagal memuat alokasi. Tutup lalu coba lagi.</div>';
    toast(err.message||String(err),false);
  }
}

async function correctFinishedProduction(id){
  var p=productionOrder(id); if(!p || p.Status!=='Selesai')return;
  if(!confirm('Koreksi alokasi produksi '+(p['No Nota']||'ini')+'? Sistem akan mengembalikan stok dan panjang roll yang sebelumnya terpakai, lalu membuka kembali produksi ke status Proses agar alokasi bisa diedit.'))return;
  try{
    var r=await call('reopenFinishedProductionForCorrection',{ProduksiID:id});
    if(!r||!r.success)throw Error(r&&r.message||'Produksi gagal dibuka untuk koreksi.');
    toast(r.message);await refreshProductionView();
    await openProductionAllocation(id);
  }catch(e){toast(e.message||String(e),false);}
}

async function reopenProduction(id){
  if(!confirm('Buka kembali produksi ini ke status Antrian? Riwayat pembatalan tetap disimpan.'))return;
  try{
    var r=await call('reopenCancelledProduction',{ProduksiID:id});
    if(!r||!r.success)throw Error(r&&r.message||'Produksi gagal dibuka kembali.');
    toast(r.message);await refreshProductionView();
  }catch(e){toast(e.message||String(e),false);}
}
async function startProduction(id){
  if(!confirm('Mulai proses produksi ini?'))return;
  try{var r=await call('startProductionProcess',{ProduksiID:id});if(!r||!r.success)throw Error(r&&r.message||'Gagal memulai produksi.');toast(r.message);await refreshProductionView();}
  catch(e){toast(e.message||String(e),false);}
}
function finishNum(v){var n=Number(v);return Number.isFinite(n)?n:0;}
function updateFinishRollSummary(materialId){
  var host=document.querySelector('.finish-roll-list[data-material="'+materialId+'"]');
  if(!host)return;
  var total=0,hasPick=false,details=[];
  Array.from(host.querySelectorAll('.finish-roll-row')).forEach(function(row){
    var sel=row.querySelector('.finish-roll-id');
    var input=row.querySelector('.finish-roll-length');
    var opt=sel&&sel.options[sel.selectedIndex];
    var width=opt?finishNum(opt.getAttribute('data-width')):0;
    var remain=opt?finishNum(opt.getAttribute('data-remaining')):0;
    var length=finishNum(input&&input.value);
    var area=length*width;
    if(sel&&sel.value&&length>0){hasPick=true;total+=area;}
    var info=row.querySelector('.finish-roll-calc');
    if(info){
      info.textContent=width>0?'Luas terpakai: '+area.toLocaleString('id-ID',{maximumFractionDigits:3})+' m² · Lebar efektif '+width.toLocaleString('id-ID')+' m · Sisa panjang roll '+remain.toLocaleString('id-ID')+' m':'Pilih roll untuk menghitung luas pemakaian.';
      info.style.color=length>remain?'#b42318':'';
    }
    if(length>remain) row.classList.add('invalid'); else row.classList.remove('invalid');
  });
  var allocation=finishNum((window.__finishAllocations||{})[String(materialId)]);
  var totalEl=host.parentNode.querySelector('.finish-roll-total');
  if(totalEl){
    var left=allocation-total;
    totalEl.innerHTML='<b>Total pemakaian terhitung: '+total.toLocaleString('id-ID',{maximumFractionDigits:3})+' m²</b><br><span>Sisa dari alokasi '+allocation.toLocaleString('id-ID')+' m²: '+left.toLocaleString('id-ID',{maximumFractionDigits:3})+' m²</span>';
    totalEl.style.color=left < -0.000001?'#b42318':'';
  }
}
function addFinishRollRow(materialId,rolls){
  var host=document.querySelector('.finish-roll-list[data-material="'+materialId+'"]');
  if(!host)return;
  var options=(rolls||[]).map(function(r){
    return '<option value="'+esc(r.ID)+'" data-width="'+esc(r['Lebar Efektif'])+'" data-remaining="'+esc(r['Panjang Sisa'])+'">'+esc(r['No Pembelian']||r.ID)+' · sisa '+esc(r['Panjang Sisa'])+' m · lebar efektif '+esc(r['Lebar Efektif'])+' m</option>';
  }).join('');
  var row=document.createElement('div'); row.className='formgrid finish-roll-row';
  row.style.cssText='padding:8px 0;border-top:1px solid var(--line);';
  row.innerHTML='<div class="field"><label>Pilih roll</label><select class="finish-roll-id">'+options+'</select></div>'+
    '<div class="field"><label>Panjang ditarik dari roll (meter)</label><input class="finish-roll-length" type="number" min="0.001" step="0.001" placeholder="Isi panjang aktual"></div>'+
    '<div class="field full"><div class="muted finish-roll-calc">Pilih roll untuk menghitung luas pemakaian.</div></div>'+
    '<div class="field full"><button type="button" class="btn small danger" onclick="this.parentNode.parentNode.remove();updateFinishRollSummary(\''+esc(materialId)+'\')">Hapus roll ini</button></div>';
  host.appendChild(row);
  row.querySelector('.finish-roll-id').addEventListener('change',function(){updateFinishRollSummary(materialId);});
  row.querySelector('.finish-roll-length').addEventListener('input',function(){updateFinishRollSummary(materialId);});
  updateFinishRollSummary(materialId);
}
async function openProductionFinish(id,isCancel){
  var p=productionOrder(id); if(!p)return;
  if(!isCancel){
    if(state.saving)return;
    if(!confirm('Selesaikan produksi '+(p['No Nota']||'ini')+'? Sistem akan memakai seluruh jumlah bahan yang sudah dialokasikan, memperbarui stok, dan menutup produksi.'))return;
    state.saving=true;
    try{
      var done=await call('completeProductionWithUsage',{ProduksiID:id});
      if(!done||!done.success)throw Error(done&&done.message||'Produksi gagal diselesaikan.');
      toast(done.message);await refreshProductionView();
    }catch(err){toast(err.message||String(err),false);}
    finally{state.saving=false;}
    return;
  }
  var summary=await call('getProductionInventorySummary',{});
  var alloc=(summary&&summary.allocations||[]).filter(function(a){return String(a.ProduksiID)===String(id);});
  if(!alloc.length){
    if(isCancel && confirm('Produksi ini belum memiliki alokasi bahan. Batalkan produksi?')){
      try{
        var cancelResult=await call('cancelProductionAndRelease',{ProduksiID:id,items:[]});
        if(!cancelResult||!cancelResult.success)throw Error(cancelResult&&cancelResult.message||'Pembatalan gagal.');
        toast(cancelResult.message);await refreshProductionView();
      }catch(cancelError){toast(cancelError.message||String(cancelError),false);}
      return;
    }
    toast('Belum ada alokasi bahan.',false);return;
  }
  var optionResult=await call('getProductionFinishOptions',{BahanIDs:alloc.map(function(a){return a.BahanID;})});
  var configs=(optionResult&&optionResult.configs)||{};
  var rolls=(optionResult&&optionResult.rolls)||{};
  window.__finishAllocations={}; alloc.forEach(function(a){window.__finishAllocations[String(a.BahanID)]=Number(a['Qty Alokasi']||0);});
  var trx=productionTransaction(p);
  var title=isCancel?'Batalkan Produksi':'Selesaikan Produksi';
  var jobInfo='<div class="panel" style="padding:12px;margin-bottom:12px"><b>'+esc(trx.Uraian||'Pekerjaan')+'</b><div>Qty pesanan: '+esc(trx.Qty||0)+' '+esc(trx.Satuan||'')+'</div></div>';
  var rows=alloc.map(function(a){
    var cfg=configs[String(a.BahanID)]||{};
    var availableRolls=rolls[String(a.BahanID)]||[];
    var isTrackedRoll=String(cfg['Tipe Stok']||'').toUpperCase()==='LARGE' &&
      String(a.Satuan||'').toLowerCase().replace('²','2')==='m2' && availableRolls.length>0;
    if(isTrackedRoll){
      var first=availableRolls[0];
      return '<div class="panel finish-material-panel" style="padding:12px;margin:10px 0" data-id="'+esc(a.BahanID)+'">'+
        '<b>'+esc(a['Nama Bahan'])+'</b><div class="muted">Alokasi: '+esc(a['Qty Alokasi'])+' '+esc(a.Satuan)+'</div>'+
        '<div class="note">Isi panjang bahan yang benar-benar ditarik dari roll. Luas dihitung otomatis: panjang × lebar efektif. Seluruh bahan yang ditarik dihitung sebagai pemakaian, termasuk sisa potongan dan waste.</div>'+
        '<div class="muted">Lebar efektif roll contoh: '+esc(first['Lebar Efektif'])+' m</div>'+
        '<div class="finish-roll-list" data-material="'+esc(a.BahanID)+'"></div>'+
        '<div class="finish-roll-total note" style="margin-top:10px">Total pemakaian terhitung: 0 m²</div>'+
        '<button type="button" class="btn small ghost" onclick="addFinishRollRow(\''+esc(a.BahanID)+'\',window.__finishRolls[\''+esc(a.BahanID)+'\'])">+ Tambah roll lain</button>'+
        '<div class="muted" style="margin-top:6px">Bisa memilih beberapa roll untuk satu pekerjaan.</div></div>';
    }
    return '<div class="panel finish-material-panel" style="padding:12px;margin:10px 0" data-id="'+esc(a.BahanID)+'"><b>'+esc(a['Nama Bahan'])+'</b>'+
      '<div class="muted">Alokasi: '+esc(a['Qty Alokasi'])+' '+esc(a.Satuan)+'</div>'+
      '<div class="formgrid"><div class="field"><label>Pemakaian aktual ('+esc(a.Satuan)+')</label><input type="number" min="0" step="any" class="finish-actual" data-id="'+esc(a.BahanID)+'" value="'+esc(a['Qty Alokasi'])+'"></div>'+
      '<div class="field"><label>Waste / terbuang ('+esc(a.Satuan)+')</label><input type="number" min="0" step="any" class="finish-waste" data-id="'+esc(a.BahanID)+'" value="0"></div></div></div>';
  }).join('');
  window.__finishRolls=rolls;
  openModal(title+' - '+esc(p['No Nota']),jobInfo+'<div class="note">Periksa pemakaian sebelum menyimpan. Total pemakaian tidak boleh melebihi alokasi. Stok fisik dipotong saat proses ini dikonfirmasi.</div>'+
    '<form id="finishProductionForm">'+rows+'<div class="formactions"><button type="button" class="btn" onclick="closeModal()">Kembali</button><button type="submit" class="btn '+(isCancel?'danger':'primary')+'">'+(isCancel?'Batalkan & Catat Stok':'Selesaikan & Potong Stok')+'</button></div></form>');
  alloc.forEach(function(a){
    if((rolls[String(a.BahanID)]||[]).length &&
       String((configs[String(a.BahanID)]||{})['Tipe Stok']||'').toUpperCase()==='LARGE'){
      addFinishRollRow(String(a.BahanID),rolls[String(a.BahanID)]);
    }
  });
  $('finishProductionForm').onsubmit=async function(e){
    e.preventDefault();if(state.saving)return;
    var items=alloc.map(function(a){
      var host=document.querySelector('.finish-roll-list[data-material="'+a.BahanID+'"]');
      if(host){
        var picks=Array.from(host.querySelectorAll('.finish-roll-row')).map(function(row){
          return {RollID:row.querySelector('.finish-roll-id').value,Panjang:Number(row.querySelector('.finish-roll-length').value||0)};
        }).filter(function(x){return x.RollID && x.Panjang>0;});
        return {BahanID:a.BahanID,Rolls:picks,Aktual:0,Waste:0};
      }
      var actual=document.querySelector('.finish-actual[data-id="'+a.BahanID+'"]');
      var waste=document.querySelector('.finish-waste[data-id="'+a.BahanID+'"]');
      return {BahanID:a.BahanID,Aktual:Number(actual.value||0),Waste:Number(waste.value||0)};
    });
    for(var i=0;i<items.length;i++){
      var item=items[i];
      if(Array.isArray(item.Rolls)){
        if(!item.Rolls.length){toast('Pilih minimal satu roll dan isi panjang yang ditarik.',false);return;}
        var panel=document.querySelector('.finish-roll-list[data-material="'+item.BahanID+'"]');
        var rows=panel?Array.from(panel.querySelectorAll('.finish-roll-row')):[];
        var totalArea=0;
        for(var j=0;j<rows.length;j++){
          var sel=rows[j].querySelector('.finish-roll-id'),len=finishNum(rows[j].querySelector('.finish-roll-length').value);
          var opt=sel.options[sel.selectedIndex],remain=finishNum(opt&&opt.getAttribute('data-remaining'));
          var width=finishNum(opt&&opt.getAttribute('data-width'));
          if(!sel.value||len<=0){toast('Lengkapi pilihan roll dan panjang yang ditarik.',false);return;}
          if(len>remain+0.000001){toast('Panjang yang ditarik melebihi sisa roll.',false);return;}
          totalArea+=len*width;
        }
        var allocated=finishNum((window.__finishAllocations||{})[String(item.BahanID)]);
        if(totalArea>allocated+0.000001){toast('Total pemakaian '+totalArea.toFixed(3)+' m² melebihi alokasi '+allocated+' m².',false);return;}
      }
    }
    if(!confirm(isCancel?'Yakin membatalkan produksi dan mencatat pemakaian bahan?':'Yakin menyelesaikan produksi dan memotong stok?'))return;
    state.saving=true;
    try{
      var r=await call(isCancel?'cancelProductionAndRelease':'completeProductionWithUsage',{ProduksiID:id,items:items});
      if(!r||!r.success)throw Error(r&&r.message||'Proses gagal.');
      toast(r.message);$('modal').classList.remove('show');await refreshProductionView();
    }catch(err){toast(err.message||String(err),false);}
    finally{state.saving=false;}
  };
}

async function refreshProductionView(offset,append){
  try{
    const r=await call('productionQuickView',{offset:offset||0,limit:MODULE_PAGE_SIZE});
    if(!r||!r.success) throw Error(r&&r.message||'Gagal memperbarui data produksi.');
    const nextRows=r.production||[];
    const rows=append?(state.data.modules.produksi.rows||[]).concat(nextRows):nextRows;
    state.data.modules.produksi.rows=rows;
    state.productionAllocations={};
    (r.allocatedProductionIds||[]).forEach(function(id){state.productionAllocations[String(id)]=true;});
    state.modulePages.produksi=r.page||{offset:0,limit:MODULE_PAGE_SIZE,total:rows.length,nextOffset:rows.length,hasMore:false};
    state.loadedModules.produksi=true;
    if(state.page!=='produksi')return;
    const body=$('moduleTableBody');
    if(body) body.innerHTML=moduleBodyHtml('produksi',moduleHeaders('produksi'),rows);
    const count=$('moduleCount');
    if(count)count.textContent=rows.length+' dari '+state.modulePages.produksi.total+' data';
    const pagination=$('modulePagination');
    if(pagination)pagination.innerHTML=modulePaginationHtml('produksi');
  }catch(e){toast(e.message||String(e),false);}
}

function renderInventorySummaryFromData(r){
  if(!r||!r.success)return '';
  var rows=r.rows||[];
  return '<div class="panel"><div class="panelhead"><h3>Ringkasan Ketersediaan Bahan</h3><span class="muted">Stok fisik − stok dialokasikan = stok tersedia</span></div>'+
    '<div class="tablewrap"><table><thead><tr><th>Bahan</th><th>Stok Fisik</th><th>Dialokasikan</th><th>Stok Tersedia</th><th>Satuan</th></tr></thead><tbody>'+
    rows.map(function(x){return '<tr><td>'+esc(x.name)+'</td><td>'+Number(x.physical).toLocaleString('id-ID')+' '+rollEquivalentLabel(x.physical,x.unit)+'</td><td>'+Number(x.allocated).toLocaleString('id-ID')+'</td><td><b>'+Number(x.available).toLocaleString('id-ID')+'</b> '+rollEquivalentLabel(x.available,x.unit)+'</td><td>'+esc(x.unit)+'</td></tr>';}).join('')+
    '</tbody></table></div></div>';
}

async function renderInventorySummary(){ return renderInventorySummaryFromData(await call('getProductionInventorySummary',{})); }
function renderModule(key){
  const info=moduleInfo(key);if(!info)return;
  const headers=moduleHeaders(key);
  state.search='';
  const rows=info.rows||[];
  const page=state.modulePages[key];
  const body=moduleBodyHtml(key,headers,rows);
  const setoranNotice=key==='setoran'?'<div class="note">Setoran yang masih Menunggu tetap mengurangi saldo kas/bank toko. Jika benar-benar batal dan dana masih di toko, Owner dapat membatalkannya. Setoran tidak dicatat sebagai pendapatan atau biaya.</div>':'';
  $('content').innerHTML=`<div class="pagehead"><div><h2>${info.title}</h2><p>Kelola data ${info.title.toLowerCase()} tersimpan di Google Spreadsheet</p></div><button class="btn primary" onclick="newRecord('${key}')">＋ Tambah ${key==='transaksi'?'Transaksi':info.title}</button></div>
  ${setoranNotice}<div class="panel"><div class="panelhead"><h3>Daftar ${info.title}</h3><div class="toolbar"><input id="moduleSearch" class="search" placeholder="Cari data yang dimuat..." value="" oninput="filterModuleRows('${key}',this.value)"><span id="moduleCount" class="muted">${rows.length}${page?' dari '+page.total:''} data</span></div></div><div class="tablewrap" tabindex="0" title="Gulir untuk melihat data. Tarik sudut kanan bawah untuk mengubah tinggi daftar."><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}<th>Aksi</th></tr></thead><tbody id="moduleTableBody">${body||`<tr><td colspan="${headers.length+1}" class="empty">Belum ada data. Klik tombol Tambah untuk mulai.</td></tr>`}</tbody></table></div></div><div id="modulePagination">${modulePaginationHtml(key)}</div>`;
  if(key==='stok'){
    call('getProductionInventorySummary',{}).then(function(summary){
      if(!summary || !summary.success || state.page!==key) return;
      var host=document.createElement('div');host.innerHTML=renderInventorySummaryFromData(summary);
      $('content').insertBefore(host.firstChild,$('content').children[1]||null);
    }).catch(function(e){console.warn(e);});
  }
}
function filterModuleRows(key,value){
  state.search=String(value||'');
  const info=moduleInfo(key);if(!info)return;
  const q=state.search.trim().toLocaleLowerCase('id-ID');
  const rows=(info.rows||[]).filter(r=>!q||Object.values(r).some(v=>String(v??'').toLocaleLowerCase('id-ID').includes(q)));
  const headers=moduleHeaders(key);
  $('moduleTableBody').innerHTML=moduleBodyHtml(key,headers,rows)||`<tr><td colspan="${headers.length+1}" class="empty">Data yang dicari tidak ditemukan.</td></tr>`;
  $('moduleCount').textContent=`${rows.length} dari ${(info.rows||[]).length} data`;
}
function renderPayments(){
  const rows=state.data.modules.pembayaran||[];
  const page=state.modulePages.pembayaran;
  const showBranch=isOwner() && state.branchId==='ALL';
  state.search='';
  $('content').innerHTML=`<div class="pagehead"><div><h2>Riwayat Pembayaran</h2><p>Semua DP Cash, DP Transfer, dan pelunasan</p></div></div><div class="panel"><div class="panelhead"><h3>Riwayat Pembayaran</h3><div class="toolbar"><input id="paymentSearch" class="search" placeholder="Cari tanggal, nota, customer, metode..." oninput="filterPaymentRows(this.value)"><span id="paymentCount" class="muted">${rows.length}${page?' dari '+page.total:''} pembayaran</span></div></div><div class="tablewrap" tabindex="0" title="Gulir untuk melihat data. Tarik sudut kanan bawah untuk mengubah tinggi daftar."><table><thead><tr>${showBranch?'<th>Cabang</th>':''}<th>Tanggal</th><th>No Nota</th><th>Customer</th><th>Metode</th><th>Jumlah</th><th>Catatan</th><th>Aksi</th></tr></thead><tbody id="paymentTableBody">${paymentBodyHtml(rows,[])||`<tr><td colspan="${showBranch?8:7}" class="empty">Belum ada pembayaran</td></tr>`}</tbody></table></div></div><div id="modulePagination">${modulePaginationHtml('pembayaran')}</div>`;
}
function paymentBodyHtml(rows,orders){
  const showBranch=isOwner() && state.branchId==='ALL';
  const owner=isOwner();
  return rows.map(p=>{const o=orders.find(x=>String(x.ID)===String(p.TransaksiID))||{};return `<tr>${showBranch?`<td><span class="branch-badge">${esc(p.CabangNama||p.CabangID||'Toko 1')}</span></td>`:''}<td>${esc(formatTanggalID(p.Tanggal))}</td><td>${esc(p['No Nota'])}</td><td>${esc(p.Customer||o.Customer||'')}</td><td>${esc(p.Metode)}</td><td>${rupiah(p.Jumlah)}</td><td>${esc(p.Catatan)}</td><td><button class="btn small ghost" onclick="editPayment('${p.ID}','${p.CabangID||''}')">Edit</button>${owner?` <button class="btn small danger" onclick="removePayment('${p.ID}','${p.CabangID||''}')">Hapus</button>`:''}</td></tr>`;}).join('');
}
function editPayment(id,branchId){
  const p=(state.data.modules.pembayaran||[]).find(x=>String(x.ID)===String(id));
  if(!p){toast('Riwayat pembayaran tidak ditemukan.',false);return;}
  openModal('Edit Pembayaran - '+(p['No Nota']||''),`<form id="editPaymentForm">
    <input type="hidden" name="ID" value="${esc(p.ID)}">
    <div class="formgrid">
      ${fieldHtml(['Tanggal','date',true],String(p.Tanggal||'').slice(0,10))}
      ${fieldHtml(['Jenis Pembayaran','select:DP|Pelunasan',true],p['Jenis Pembayaran']||'DP')}
      ${fieldHtml(['Metode','select:Cash|Transfer',true],p.Metode||'Cash')}
      ${fieldHtml(['Jumlah','number',true],p.Jumlah)}
      ${fieldHtml(['Catatan','textarea',false],p.Catatan||'')}
    </div>
    <div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button type="submit" class="btn primary">Simpan Perubahan</button></div>
  </form>`);
  $('editPaymentForm').onsubmit=async e=>{
    e.preventDefault();
    if(state.saving||state.refreshing)return;
    const form=e.currentTarget,btn=form.querySelector('button[type="submit"]'),label=btn?btn.innerHTML:'';
    state.saving=true;
    form.querySelectorAll('button').forEach(b=>b.disabled=true);
    if(btn)btn.innerHTML='<span class="spinner"></span>Menyimpan...';
    try{
      const d=Object.fromEntries(new FormData(form).entries());
      const r=await call('editPayment',Object.assign({},d,{branchId:branchId||p.CabangID}));
      if(!r||!r.success)throw Error(r&&r.message?r.message:'Pembayaran gagal diperbarui.');
      toast(r.message||'Pembayaran berhasil diperbarui.');
      $('modal').classList.remove('show');
      await refresh();
    }catch(err){toast(err.message||String(err),false);}
    finally{
      state.saving=false;
      if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=label;}
      if(form.isConnected)form.querySelectorAll('button').forEach(b=>b.disabled=false);
    }
  };
}
function filterPaymentRows(value){
  state.search=String(value||'');
  const rows=state.data.modules.pembayaran||[],orders=state.data.modules.transaksi.rows||[];
  const showBranch=isOwner() && state.branchId==='ALL';
  const q=state.search.trim().toLocaleLowerCase('id-ID');
  const filtered=rows.filter(p=>{const o=orders.find(x=>String(x.ID)===String(p.TransaksiID))||{};return !q||[p.CabangNama,p.Tanggal,p['No Nota'],o.Customer,p.Metode,p.Jumlah,p.Catatan].join(' ').toLocaleLowerCase('id-ID').includes(q);});
  $('paymentTableBody').innerHTML=paymentBodyHtml(filtered,orders)||`<tr><td colspan="${showBranch?8:7}" class="empty">Data pembayaran yang dicari tidak ditemukan.</td></tr>`;
  $('paymentCount').textContent=`${filtered.length} dari ${rows.length} pembayaran`;
}
let analysisType='month';
let analysisValue=currentMonth();
let analysisSort='itemCount';
function analysisPeriodControls(){
  const now=new Date();
  const year=now.getFullYear();
  let field='';
  if(analysisType==='day') field=`<label>Tanggal <input id="analysisValue" type="date" value="${esc(analysisValue)}"></label>`;
  else if(analysisType==='month') field=`<label>Bulan <input id="analysisValue" type="month" value="${esc(analysisValue)}"></label>`;
  else if(analysisType==='year') field=`<label>Tahun <input id="analysisValue" type="number" min="2000" max="2100" value="${esc(analysisValue)}" style="width:110px"></label>`;
  return `<div class="reportline"><label>Periode <select id="analysisType" onchange="changeAnalysisType(this.value)"><option value="month" ${analysisType==='month'?'selected':''}>Bulanan</option><option value="day" ${analysisType==='day'?'selected':''}>Harian</option><option value="year" ${analysisType==='year'?'selected':''}>Tahunan</option><option value="all" ${analysisType==='all'?'selected':''}>Semua data</option></select></label>${field}<label>Urutkan <select id="analysisSort" onchange="analysisSort=this.value;loadAnalysis()"><option value="itemCount" ${analysisSort==='itemCount'?'selected':''}>Sering dipesan</option><option value="qty" ${analysisSort==='qty'?'selected':''}>Kuantitas terbanyak</option><option value="revenue" ${analysisSort==='revenue'?'selected':''}>Omzet tertinggi</option></select></label><button class="btn primary" onclick="loadAnalysis()">Tampilkan</button></div>`;
}
function changeAnalysisType(type){
  analysisType=type;
  if(type==='day') analysisValue=today();
  else if(type==='month') analysisValue=currentMonth();
  else if(type==='year') analysisValue=String(new Date().getFullYear());
  else analysisValue='';
  renderAnalysis();
}
function renderAnalysis(){
  $('content').innerHTML=`<div class="pagehead"><div><h2>Analisis Jenis Cetakan & Stok</h2><p>Analisis membaca transaksi lama tanpa mengubah isi data aslinya.</p></div><button class="btn" onclick="loadAnalysis()">↻ Refresh Analisis</button></div>
    <div class="panel"><div class="panelbody">${analysisPeriodControls()}</div></div>
    <details class="panel analysis-alias-panel">
      <summary class="panelhead"><h3>Penyamaan Nama Jenis Cetakan</h3><span class="muted">Alias analisis</span></summary>
      <div class="panelbody">
        <p class="muted" style="margin-top:0">Masukkan nama yang salah ketik dan nama standar. Penyamaan hanya berlaku pada analisis, bukan mengubah transaksi lama. Gramasi berbeda tetap dipisahkan.</p>
        <div class="reportline" style="align-items:end"><label>Nama alias / salah ketik <input id="typeAliasInput" type="text" placeholder="Contoh: OUTDOR/280" maxlength="80"></label><label>Nama standar <input id="typeCanonicalInput" type="text" placeholder="Contoh: Outdoor/280gr" maxlength="80"></label><button class="btn primary" onclick="saveAnalysisAlias()">＋ Simpan Penyamaan</button></div>
        <div id="analysisAliasList" class="muted">Memuat daftar penyamaan...</div>
      </div>
    </details>
    <div id="analysisResult"><div class="panel"><div class="panelbody muted">Memuat analisis...</div></div></div>`;
  loadAnalysis();
}
async function saveAnalysisAlias(){
  const alias=$('typeAliasInput')?.value.trim()||'';
  const canonical=$('typeCanonicalInput')?.value.trim()||'';
  if(!alias||!canonical){toast('Isi nama alias dan nama standar terlebih dahulu.',false);return;}
  try{const r=await call('saveTypeAlias',{alias,canonical});if(!r||!r.success)throw new Error(r?.message||'Gagal menyimpan penyamaan nama.');$('typeAliasInput').value='';$('typeCanonicalInput').value='';toast(r.message||'Penyamaan nama berhasil disimpan.');loadAnalysis();}
  catch(e){toast(e.message||String(e),false);}
}
async function deleteAnalysisAlias(alias){
  if(!confirm('Hapus penyamaan untuk "'+alias+'"? Transaksi lama tetap aman.'))return;
  try{const r=await call('deleteTypeAlias',{alias});if(!r||!r.success)throw new Error(r?.message||'Gagal menghapus penyamaan.');toast(r.message||'Penyamaan dihapus.');loadAnalysis();}
  catch(e){toast(e.message||String(e),false);}
}
function renderAnalysisAliases(aliases){
  const el=$('analysisAliasList');if(!el)return;const list=aliases||[];
  el.innerHTML=list.length?`<div class="tablewrap" tabindex="0" title="Gulir untuk melihat data. Tarik sudut kanan bawah untuk mengubah tinggi daftar."><table><thead><tr><th>Nama yang ditemukan</th><th>Nama standar analisis</th><th>Sumber</th><th>Aksi</th></tr></thead><tbody>${list.map(x=>`<tr><td>${esc(x.alias)}</td><td><b>${esc(x.canonical)}</b></td><td>${x.builtin?'Bawaan':'Manual'}</td><td>${x.builtin?'<span class="muted">Default</span>':`<button class="btn small danger" data-alias="${esc(x.alias)}" onclick="deleteAnalysisAlias(this.getAttribute('data-alias'))">Hapus</button>`}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Belum ada penyamaan nama tambahan.</p>';
}
async function loadAnalysis(){
  const typeEl=$('analysisType');
  if(typeEl) analysisType=typeEl.value;
  const valueEl=$('analysisValue');
  if(valueEl) analysisValue=valueEl.value;
  if(analysisType!=='all'&&!analysisValue){toast('Pilih periode analisis terlebih dahulu.',false);return;}
  const target=$('analysisResult');
  if(!target)return;
  target.innerHTML='<div class="panel"><div class="panelbody muted">Menghitung analisis...</div></div>';
  try{
    const r=await call('printStockAnalysis',{type:analysisType,value:analysisValue});
    if(!r||!r.success)throw new Error(r&&r.message?r.message:'Gagal memuat analisis.');
    renderAnalysisAliases(r.aliases||[]);
    const items=(r.items||[]).slice().sort((a,b)=>Number(b[analysisSort]||0)-Number(a[analysisSort]||0));
    const stock=r.stock||[],low=stock.filter(x=>x.low);
    const topItems=items.slice(0,6);
    const chartMax=Math.max(1,...topItems.map(x=>Number(x[analysisSort]||0)));
    const period=analysisType==='all'?'Seluruh data':analysisType==='day'?new Date(analysisValue+'T12:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):analysisType==='month'?new Date(analysisValue+'-01T12:00:00').toLocaleDateString('id-ID',{month:'long',year:'numeric'}):'Tahun '+analysisValue;
    target.innerHTML=`<div class="pagehead"><div><h2>Hasil Analisis</h2><p>Periode: ${esc(period)}</p></div></div>
      <div class="cards">${statCard('JUMLAH NOTA',Number(r.summary.invoiceCount||0).toLocaleString('id-ID'),'Nomor nota unik')}${statCard('ITEM CETAKAN',Number(r.summary.itemCount||0).toLocaleString('id-ID'),'Baris item transaksi')}${statCard('TOTAL KUANTITAS',Number(r.summary.totalQty||0).toLocaleString('id-ID'),'Penjumlahan Qty')}${statCard('TOTAL OMZET',rupiah(r.summary.totalRevenue),'Nilai seluruh item') }</div>
      <div class="panel"><div class="panelhead"><h3>Peringkat Jenis Cetakan</h3><span class="muted">${items.length} jenis</span></div><div class="tablewrap" tabindex="0" title="Gulir untuk melihat data. Tarik sudut kanan bawah untuk mengubah tinggi daftar."><table><thead><tr><th>Peringkat</th><th>Jenis Cetakan</th><th>Nota</th><th>Jumlah Item</th><th>Total Qty</th><th>Omzet</th></tr></thead><tbody>${items.map((x,i)=>`<tr><td><b>${i+1}</b></td><td>${esc(x.name)}</td><td>${Number(x.invoiceCount||0).toLocaleString('id-ID')}</td><td>${Number(x.itemCount||0).toLocaleString('id-ID')}</td><td>${Number(x.qty||0).toLocaleString('id-ID')}</td><td>${rupiah(x.revenue)}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Belum ada data jenis cetakan pada periode ini.</td></tr>'}</tbody></table></div></div>
      <div class="pagehead"><div><h2>Analisis Stok Bahan</h2><p>Daftar stok saat ini, tidak dibatasi periode laporan.</p></div></div>
      <div class="cards">${statCard('TOTAL BAHAN',stock.length,'Bahan terdaftar')}${statCard('STOK MENIPIS',low.length,'Stok akhir sama dengan atau di bawah minimum')}${statCard('STOK AMAN',stock.length-low.length,'Di atas batas minimum')}${statCard('PERLU DICEK',low.filter(x=>x.ending<=0).length,'Stok habis atau negatif')}</div>
      <div class="panel"><div class="panelhead"><h3>Daftar Stok & Peringatan</h3><span class="muted">${low.length} perlu perhatian</span></div><div class="tablewrap" tabindex="0" title="Gulir untuk melihat data. Tarik sudut kanan bawah untuk mengubah tinggi daftar."><table><thead><tr><th>Bahan</th><th>Kategori</th><th>Stok Akhir</th><th>Stok Minimum</th><th>Satuan</th><th>Lokasi</th><th>Kondisi</th></tr></thead><tbody>${stock.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.category||'-')}</td><td>${Number(x.ending||0).toLocaleString('id-ID')} ${rollEquivalentLabel(x.ending,x.unit)}</td><td>${Number(x.minimum||0).toLocaleString('id-ID')}</td><td>${esc(x.unit||'-')}</td><td>${esc(x.location||'-')}</td><td><span class="status ${x.low?'BELUM_LUNAS':'LUNAS'}">${x.low?(x.ending<=0?'HABIS':'MENIPIS'):'AMAN'}</span></td></tr>`).join('')||'<tr><td colspan="7" class="empty">Belum ada bahan terdaftar.</td></tr>'}</tbody></table></div></div>`;
    const resultPanels=target.querySelectorAll(':scope > .panel');
    const rankingPanel=resultPanels[0],stockPanel=resultPanels[1];
    if(rankingPanel&&topItems.length){
      const chart=document.createElement('div');
      const metricLabel=analysisSort==='revenue'?'Omzet':analysisSort==='qty'?'Kuantitas':'Jumlah item';
      chart.className='panel';
      chart.innerHTML=`<div class="panelhead"><h3>${metricLabel} tertinggi</h3><span class="muted">${topItems.length} teratas</span></div><div class="panelbody"><div class="analysis-rank-list">${topItems.map((item,index)=>{const value=Number(item[analysisSort]||0);const shown=analysisSort==='revenue'?rupiah(value):value.toLocaleString('id-ID');return `<div><div class="analysis-rank-label"><span><b>${index+1}.</b> ${esc(item.name)}</span><strong>${shown}</strong></div><div class="analysis-rank-track"><span style="width:${Math.max(0,Math.min(100,value/chartMax*100))}%"></span></div></div>`;}).join('')}</div></div>`;
      rankingPanel.parentNode.insertBefore(chart,rankingPanel);
    }
    [[rankingPanel,'Rincian semua jenis cetakan',items.length+' jenis'],[stockPanel,'Rincian stok bahan',stock.length+' bahan']].forEach(function(entry){
      const panel=entry[0];
      if(!panel)return;
      const table=panel.querySelector('.tablewrap');
      if(!table)return;
      const details=document.createElement('details');
      details.className='panel analysis-detail';
      details.innerHTML='<summary class="panelhead"><h3>'+esc(entry[1])+'</h3><span class="muted">'+esc(entry[2])+' · buka rincian</span></summary>';
      details.appendChild(table);
      panel.replaceWith(details);
    });
  }catch(e){target.innerHTML=`<div class="panel"><div class="panelbody" style="color:var(--red)">${esc(e.message||String(e))}</div></div>`;}
}

function renderReport(){
 const day=today(),month=currentMonth(),year=String(new Date().getFullYear());
 $('content').innerHTML=`<div class="pagehead"><div><h2>Laporan Harian, Bulanan & Tahunan</h2><p>Rekap transaksi, pembayaran dan pengeluaran berdasarkan periode</p></div></div>
 <div class="panel"><div class="panelbody"><div class="reportline">
 <label>Jenis laporan</label>
 <select id="reportType" onchange="switchReportType()"><option value="day">Harian</option><option value="month">Bulanan</option><option value="year">Tahunan</option></select>
 <span id="reportDateWrap"><label for="reportDate">Tanggal</label> <input type="date" id="reportDate" value="${day}"></span>
 <span id="reportMonthWrap" class="hidden"><label for="reportMonth">Bulan</label> <input type="month" id="reportMonth" value="${month}"></span>
 <span id="reportYearWrap" class="hidden"><label for="reportYear">Tahun</label> <input type="number" id="reportYear" min="2000" max="2100" value="${year}" style="width:110px"></span>
 <button class="btn primary" onclick="loadReport()">Tampilkan Laporan</button>
 </div></div></div><div id="reportResult"><div class="panel"><div class="panelbody muted">Memuat laporan...</div></div></div>`;
 loadReport();
}
function switchReportType(){
 const type=$('reportType').value;
 $('reportDateWrap').classList.toggle('hidden',type!=='day');
 $('reportMonthWrap').classList.toggle('hidden',type!=='month');
 $('reportYearWrap').classList.toggle('hidden',type!=='year');
}
async function loadReport(){
 const type=$('reportType').value;
 const payload=type==='day'?{type:'day',date:$('reportDate').value}:type==='year'?{type:'year',year:$('reportYear').value}:{type:'month',month:$('reportMonth').value};
 const periodValue=type==='day'?payload.date:type==='year'?payload.year:payload.month;
 if(!periodValue){toast('Pilih periode laporan terlebih dahulu.',false);return;}
 $('reportResult').innerHTML='<div class="panel"><div class="panelbody muted">Memuat laporan...</div></div>';
 try {
  const r=await call('report',payload);
  if(!r || r.success===false){toast(r&&r.message?r.message:'Gagal mengambil laporan.',false);return;}
  state.report=r;
  state.reportRequest=payload;
  state.reportDetailsLoaded=false;
  state.reportDetailPage=null;
  state.reportDetailRows={orders:[],payments:[],expenses:[],setoran:[]};
  const title=type==='day'?'Laporan Harian':type==='year'?'Laporan Tahunan':'Laporan Bulanan';
  const period=type==='day'?new Date(payload.date+'T12:00:00').toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):type==='month'?new Date(payload.month+'-01T12:00:00').toLocaleDateString('id-ID',{month:'long',year:'numeric'}):'Tahun '+payload.year;
  $('reportResult').innerHTML=`
  <div class="pagehead"><div><h2>${title}</h2><p>Periode: ${esc(period)}</p></div><button class="btn" onclick="printReport()">Cetak Laporan</button></div>
  <div class="cards">
  ${statCard('TOTAL NILAI ORDER',rupiah(r.totalOrder),r.counts.orders+' transaksi')}
  ${statCard('PEMBAYARAN MASUK',rupiah(r.totalPayment),r.counts.payments+' pembayaran')}
  ${statCard('PENGELUARAN',rupiah(r.totalExpense),r.counts.expenses+' transaksi')}
  ${statCard('SETORAN KE OWNER',rupiah(r.totalSetoran||0),r.counts.setoran+' setoran · bukan biaya')}
  ${statCard('SELISIH PEMBAYARAN - PENGELUARAN',rupiah(r.totalPayment-r.totalExpense),'Sebelum setoran · bukan laba bersih')}
  </div>
  <div class="panel"><div class="panelhead"><h3>Rekonsiliasi Kas & Bank</h3><span class="muted">Perubahan saldo periode ini, sebelum saldo awal</span></div><div class="tablewrap"><table><thead><tr><th>Metode</th><th>Masuk dari pelanggan</th><th>Pengeluaran</th><th>Setoran Owner</th><th>Perubahan saldo</th></tr></thead><tbody>
  <tr><td>Cash</td><td>${rupiah(r.cashPayment||0)}</td><td>${rupiah(r.cashExpense||0)}</td><td>${rupiah(r.setoranCashFlow??r.setoranCash??0)}</td><td><b>${rupiah((r.cashPayment||0)-(r.cashExpense||0)-(r.setoranCashFlow??r.setoranCash??0))}</b></td></tr><tr><td>Transfer</td><td>${rupiah(r.transferPayment||0)}</td><td>${rupiah(r.transferExpense||0)}</td><td>${rupiah(r.setoranTransferFlow??r.setoranTransfer??0)}</td><td><b>${rupiah((r.transferPayment||0)-(r.transferExpense||0)-(r.setoranTransferFlow??r.setoranTransfer??0))}</b></td></tr>
  </tbody></table></div></div>
  <div id="reportDetails"><div class="panel"><div class="panelbody toolbar"><span class="muted">Rincian dimuat saat diperlukan.</span><button class="btn small primary" onclick="loadReportDetails()">Muat rincian (${r.counts.orders+r.counts.payments+r.counts.expenses+r.counts.setoran} baris)</button></div></div></div>`;
 } catch(err){toast(err.message||String(err),false);}
}
async function loadReportDetails(){
  if(state.reportDetailsLoaded)return true;
  const host=$('reportDetails');
  if(!host||!state.reportRequest)return false;
  const button=host.querySelector('button');
  if(button){button.disabled=true;button.textContent='Memuat rincian...';}
  try{
    const offset=state.reportDetailPage?state.reportDetailPage.nextOffset:0;
    const r=await call('report',Object.assign({},state.reportRequest,{includeDetails:true,detailOffset:offset}));
    if(!r||!r.success)throw Error(r&&r.message||'Gagal memuat rincian laporan.');
    state.reportDetailRows.orders.push(...(r.orders||[]));
    state.reportDetailRows.payments.push(...(r.payments||[]));
    state.reportDetailRows.expenses.push(...(r.expenses||[]));
    state.reportDetailRows.setoran.push(...(r.setoran||[]));
    state.reportDetailPage=r.detailPage;
    state.reportDetailsLoaded=!r.detailPage.hasMore;
    const rows=state.reportDetailRows;
    const next=r.detailPage.hasMore?`<button class="btn small" onclick="loadReportDetails()">Muat 100 baris berikutnya</button>`:'<span class="muted">Semua rincian sudah dimuat.</span>';
    host.innerHTML=`
      <div class="panel"><div class="panelhead"><h3>Rincian Transaksi</h3><span class="muted">${r.counts.orders} transaksi</span></div><div class="tablewrap"><table><thead><tr><th>No Nota</th><th>Tanggal</th><th>Customer</th><th>Total</th><th>Dibayar</th><th>Sisa</th><th>Status</th></tr></thead><tbody>${rows.orders.map(o=>`<tr><td>${esc(o['No Nota'])}</td><td>${esc(formatTanggalID(o.Tanggal))}</td><td>${esc(o.Customer)}</td><td>${rupiah(o.Total)}</td><td>${rupiah(o['Total Bayar'])}</td><td>${rupiah(o['Sisa Tagihan'])}</td><td>${esc(o.Status)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">Tidak ada transaksi pada periode ini</td></tr>'}</tbody></table></div></div>
      <div class="panel"><div class="panelhead"><h3>Rincian Pembayaran</h3><span class="muted">${r.counts.payments} pembayaran</span></div><div class="tablewrap"><table><thead><tr><th>Tanggal</th><th>No Nota</th><th>Metode</th><th>Jumlah</th><th>Catatan</th></tr></thead><tbody>${rows.payments.map(p=>`<tr><td>${esc(formatTanggalID(p.Tanggal))}</td><td>${esc(p['No Nota'])}</td><td>${esc(p.Metode)}</td><td>${rupiah(p.Jumlah)}</td><td>${esc(p.Catatan)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Tidak ada pembayaran pada periode ini</td></tr>'}</tbody></table></div></div>
      <div class="panel"><div class="panelhead"><h3>Rincian Pengeluaran</h3><span class="muted">${r.counts.expenses} pengeluaran</span></div><div class="tablewrap"><table><thead><tr><th>Tanggal</th><th>Kategori</th><th>Deskripsi</th><th>Metode</th><th>Jumlah</th></tr></thead><tbody>${rows.expenses.map(x=>`<tr><td>${esc(formatTanggalID(x.Tanggal))}</td><td>${esc(x.Kategori)}</td><td>${esc(x.Deskripsi)}</td><td>${esc(x.Metode)}</td><td>${rupiah(x.Jumlah)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Tidak ada pengeluaran pada periode ini</td></tr>'}</tbody></table></div></div>
      <div class="panel"><div class="panelhead"><h3>Rincian Setoran Owner</h3><span class="muted">${r.counts.setoran} setoran</span></div><div class="tablewrap"><table><thead><tr><th>Cabang</th><th>Periode</th><th>Tanggal</th><th>Metode</th><th>Jumlah</th><th>Status</th><th>Referensi</th></tr></thead><tbody>${rows.setoran.map(x=>`<tr><td>${esc(x.CabangID||'')}</td><td>${esc(x.Periode)}</td><td>${esc(formatTanggalID(x.Tanggal))}</td><td>${esc(x.Metode)}</td><td>${rupiah(x.Jumlah)}</td><td>${esc(x.Status||'Menunggu')}</td><td>${esc(x.Referensi||'')}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">Tidak ada setoran pada periode ini</td></tr>'}</tbody></table></div></div>
      <div class="toolbar" style="justify-content:center;padding:12px 0">${next}</div>`;
    return true;
  }catch(e){if(button){button.disabled=false;button.textContent='Coba muat rincian lagi';}toast(e.message||String(e),false);return false;}
}
async function printReport(){while(!state.reportDetailsLoaded){if(!await loadReportDetails())return;}window.print();}
function openModal(title,html){$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('modal').classList.add('show');}
function closeModal(){if(state.saving)return;$('modal').classList.remove('show');state.editing=null;}
function fieldHtml(f,val,labelOverride){const [name,type,required]=f;let input='';if(type.startsWith('select:')){const opts=type.slice(7).split('|');input=`<select name="${esc(name)}" ${required?'required':''}>${opts.map(x=>`<option ${String(val||'')===x?'selected':''}>${x}</option>`).join('')}</select>`;}else if(type==='textarea'){input=`<textarea name="${esc(name)}">${esc(val||'')}</textarea>`;}else{input=`<input name="${esc(name)}" type="${type}" value="${esc(val??(type==='date'?today():''))}" ${required?'required':''} ${type==='number'?'step="any"':''}>`;}return `<div class="field ${type==='textarea'?'full':''}"><label>${esc(labelOverride||name)} ${required?'*':''}</label>${input}</div>`;}
async function newRecord(key) {
  try{
    if(key==='transaksi')await loadAllModulePages('jenis');
    if(key==='pembelian'){
      await Promise.all([loadAllModulePages('supplier'),loadAllModulePages('stok')]);
      purchaseForm();
      return;
    }
  }catch(err){toast(err.message||String(err),false);return;}
  const info = moduleInfo(key);
  if (!info) return;
  state.editing = { key, id: null };

  // KHUSUS TRANSAKSI BARU: Form Multi-Item (+ Tambah Item)
  if (key === 'transaksi') {
    const html = `
      <form id="recordForm">
        <div class="formgrid">
          ${branchSelectFieldHtml('', 'Cabang Transaksi')}
          ${fieldHtml(['Tanggal', 'date', true], '', 'Tanggal Order')}
          ${fieldHtml(['Customer', 'text', true], '')}
          ${fieldHtml(['No HP', 'text', false], '')}
          ${fieldHtml(['Deadline', 'date', false], '')}
          ${fieldHtml(['Catatan', 'text', false], '')}
        </div>

        <div style="margin: 18px 0 10px; display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--line); padding-top:14px;">
          <b style="font-size:13px;">Daftar Item Pesanan</b>
          <button type="button" class="btn small ghost" onclick="addTxItemRow()">+ Tambah Item</button>
        </div>

        <div id="txItemsContainer" style="display:grid; gap:12px;"></div>

        <div class="formactions">
          <button type="button" class="btn" onclick="closeModal()">Batal</button>
          <button class="btn primary">Simpan Semua Item</button>
        </div>
      </form>
    `;
    openModal('Tambah Transaksi (Multi-Item)', html);
    addTxItemRow();
    $('recordForm').onsubmit = e => submitRecord(e, 'transaksi', null);
    return;
  }

  // MODUL LAINNYA (Asli)
  const branchField = isBranchModule(key) ? branchSelectFieldHtml('', 'Cabang Toko') : '';
  const fields = branchField + info.fields.map(f => fieldHtml(f, key==='setoran'&&f[0]==='Periode'?currentMonth():'')).join('');
  openModal('Tambah ' + info.title, `<form id="recordForm"><div class="formgrid">${fields}</div><div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button class="btn primary">Simpan Data</button></div></form>`);
  $('recordForm').onsubmit = e => submitRecord(e, key, null);
}


function updateTxItemUnit(input) {
  const row = input.closest('.tx-item-row');
  if (!row) return;

  const jenis = String(input.value || '').trim().toLowerCase();
  const daftar = state.data.modules.jenis.rows || [];

  const ditemukan = daftar.find(x =>
    String(x.Nama || '').trim().toLowerCase() === jenis &&
    String(x.Aktif || '').trim().toLowerCase() === 'ya'
  );

  if (ditemukan) {
    row.querySelector('[name="item_Satuan"]').value =
      ditemukan.Satuan || '';
  }
}

function addTxItemRow() {
  const container = $('txItemsContainer');
  const idx = container.children.length + 1;
  const rowDiv = document.createElement('div');
  rowDiv.className = 'tx-item-row';
  rowDiv.style.cssText =
    'background:#f8fafd; border:1px solid #dfe5ee; border-radius:10px; padding:12px;';

  const jenisOptions = (state.data.modules.jenis.rows || [])
    .filter(x => String(x.Aktif || '').toLowerCase() === 'ya')
    .map(x => `<option value="${esc(x.Nama)}"></option>`)
    .join('');

  rowDiv.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <span style="font-size:11px; font-weight:700; color:var(--blue);">Item #${idx}</span>
      ${idx > 1 ? `<button type="button" class="btn small danger" onclick="this.closest('.tx-item-row').remove()" style="padding:3px 8px;">Hapus</button>` : ''}
    </div>

    <div class="formgrid" style="gap:9px;">
      <div class="field full">
        <label>Uraian / Nama File *</label>
        <input name="item_Uraian" required placeholder="Contoh: Spanduk Toko A">
      </div>

      <div class="field">
        <label>Jenis Cetakan</label>
        <input name="item_Jenis" list="jenisList${idx}"
          placeholder="Pilih atau ketik jenis cetakan"
          onchange="updateTxItemUnit(this)">
        <datalist id="jenisList${idx}">
          ${jenisOptions}
        </datalist>
      </div>

      <div class="field">
        <label>Qty *</label>
        <input name="item_Qty" type="number" step="any" required value="1">
      </div>

      <div class="field">
        <label>Satuan *</label>
        <input name="item_Satuan" required placeholder="Contoh: Meter, Lembar, Pcs">
      </div>

      <div class="field">
        <label>Harga Satuan (Rp) *</label>
        <input name="item_Harga" type="number" step="any" required>
      </div>
    </div>
  `;

  container.appendChild(rowDiv);
}


function editRecord(key, id) {
  const info = moduleInfo(key), row = info.rows.find(x => String(x.ID) === String(id));
  if (!row) return;
  state.editing = { key, id };
const editFields = key === 'transaksi'
  ? info.fields.filter(f => !['Panjang', 'Lebar'].includes(f[0]))
  : info.fields;  const branchField = isBranchModule(key) ? branchSelectFieldHtml(row.CabangID || '', 'Cabang Toko') : '';
  const fields = branchField + editFields.map(f => fieldHtml(f, row[f[0]], key==='transaksi' && f[0]==='Tanggal' ? 'Tanggal Order' : '')).join('');
  openModal('Edit ' + info.title, `<form id="recordForm"><div class="formgrid">${fields}</div><div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button class="btn primary">Simpan Perubahan</button></div></form>`);
  $('recordForm').onsubmit = e => submitRecord(e, key, id);
}

function applySavedTransactionRows_(savedRows, isNew) {
  const rows = Array.isArray(savedRows) ? savedRows : [];
  if (!state.data.modules.transaksi) state.data.modules.transaksi = {title:'Transaksi',fields:[],rows:[]};
  const current = state.data.modules.transaksi.rows || [];
  const newlyAdded = [];
  rows.forEach(function(saved) {
    const index = current.findIndex(function(item){ return String(item.ID) === String(saved.ID); });
    if (index >= 0) current[index] = Object.assign({}, current[index], saved);
    else newlyAdded.push(saved);
  });
  state.data.modules.transaksi.rows = newlyAdded.concat(current).slice(0,50);
  const page = state.modulePages.transaksi || {offset:0,limit:50,total:0,nextOffset:0,hasMore:false};
  if (isNew) page.total = Number(page.total || 0) + rows.length;
  page.rows = state.data.modules.transaksi.rows;
  page.limit = 50;
  page.nextOffset = state.data.modules.transaksi.rows.length;
  page.hasMore = page.nextOffset < Number(page.total || 0);
  state.modulePages.transaksi = page;
  state.loadedModules.transaksi = true;
  if (state.page === 'transaksi' && $('moduleTableBody')) {
    const search = $('moduleSearch');
    if (search && search.value) filterModuleRows('transaksi', search.value);
    else {
      const visible = state.data.modules.transaksi.rows;
      $('moduleTableBody').innerHTML = moduleBodyHtml('transaksi', moduleHeaders('transaksi'), visible) || '<tr><td colspan="9" class="empty">Belum ada transaksi.</td></tr>';
      if ($('moduleCount')) $('moduleCount').textContent = visible.length + ' dari ' + page.total + ' data';
      if ($('modulePagination')) $('modulePagination').innerHTML = modulePaginationHtml('transaksi');
    }
  }
}

async function submitRecord(e, key, id) {
  e.preventDefault();
  if(state.saving || state.refreshing) return;
  const form=e.currentTarget;
  const submitBtn=form.querySelector('button[type="submit"],button:not([type])');
  const oldLabel=submitBtn?submitBtn.innerHTML:'';
  state.saving=true;
  form.querySelectorAll('button').forEach(b=>b.disabled=true);
  if(submitBtn) submitBtn.innerHTML='<span class="spinner"></span>Menyimpan...';

  try{
    const data=Object.fromEntries(new FormData(form).entries());
    if(id) data.ID=id;
    if(key==='transaksi' && !id){
      form.dataset.requestId = form.dataset.requestId || makeRequestId();
      data.RequestID = form.dataset.requestId;
    }

    // Kumpulkan semua item transaksi baru (tanpa panjang dan lebar)
    if(key==='transaksi' && !id){
      const rows=form.querySelectorAll('.tx-item-row');
      
      data.items = Array.from(rows).map(row => ({
      'Uraian': row.querySelector('[name="item_Uraian"]').value,
      'Jenis Cetakan': row.querySelector('[name="item_Jenis"]').value,
      'Qty': row.querySelector('[name="item_Qty"]').value,
     'Satuan': row.querySelector('[name="item_Satuan"]').value,
      'Harga Satuan': row.querySelector('[name="item_Harga"]').value
      }));

    }

    let r;
    if(key==='transaksi')r=await call('saveTransaction',data);
    else{
      const request={module:key,data};
      if(key==='setoran'&&data.CabangID)request.branchId=data.CabangID;
      r=await call('saveGeneric',request);
    }
    if(!r || !r.success) throw Error(r&&r.message?r.message:'Data gagal disimpan.');
    toast(r.message||'Data berhasil disimpan.');
    $('modal').classList.remove('show');state.editing=null;
    if(key==='transaksi'){
      state.dashboardStale=true;
      applySavedTransactionRows_(r.rows || [], !id);
      if(state.page==='dashboard'){
        call('dashboard',{month:dashboardMonth}).then(function(d){
          if(d && d.success){state.data.dashboard=d;state.dashboardStale=false;if(state.page==='dashboard')renderDashboard();}
        }).catch(function(err){console.warn('Dashboard update tertunda:',err);});
      }
    }
    else if(key==='setoran')await refreshSetoranPageAndDashboard();
    else await refresh();
  }catch(err){
    toast(err.message||String(err),false);
  }finally{
    state.saving=false;
    if(submitBtn && submitBtn.isConnected){
      submitBtn.disabled=false;
      submitBtn.innerHTML=oldLabel;
    }
    if(form.isConnected) form.querySelectorAll('button').forEach(b=>b.disabled=false);
  }
}
async function removeRecord(key,id){if(!confirm('Yakin ingin menghapus data ini?'))return;const r=key==='transaksi'?await call('deleteTransaction',{id}):await call('deleteGeneric',{module:key,id});if(!r.success){toast(r.message,false);return;}toast(r.message);refresh();}
function paymentFor(id){
  const o=state.data.modules.transaksi.rows.find(x=>x.ID===id);
  if(!o)return;
  openModal('Catat Pembayaran - '+o['No Nota'],
    `<div class="note" style="margin-bottom:14px">
      Customer: <b>${esc(o.Customer)}</b><br>
      Total: <b>${rupiah(o.Total)}</b><br>
      Sudah dibayar: <b>${rupiah(o['Total Bayar'])}</b><br>
      Sisa tagihan: <b>${rupiah(o['Sisa Tagihan'])}</b>
    </div>
    <form id="paymentForm">
      <input type="hidden" name="TransaksiID" value="${esc(id)}">
      <div class="formgrid">
        ${fieldHtml(['Tanggal','date',true],today())}
        ${fieldHtml(['Jenis Pembayaran','select:DP|Pelunasan',true],'DP')}
        ${fieldHtml(['Metode','select:Cash|Transfer',true],'Cash')}
        ${fieldHtml(['Jumlah','number',true],o['Sisa Tagihan'])}
        ${fieldHtml(['Catatan','textarea',false],'')}
      </div>
      <div class="formactions">
        <button type="button" class="btn" onclick="closeModal()">Batal</button>
        <button type="submit" class="btn primary">Simpan Pembayaran</button>
      </div>
    </form>`);
  $('paymentForm').onsubmit=async e=>{
    e.preventDefault();
    if(state.saving || state.refreshing)return;
    const form=e.currentTarget;
    const btn=form.querySelector('button[type="submit"]');
    const label=btn?btn.innerHTML:'';
    form.dataset.requestId=form.dataset.requestId||makeRequestId();
    state.saving=true;
    form.querySelectorAll('button').forEach(b=>b.disabled=true);
    if(btn)btn.innerHTML='<span class="spinner"></span>Menyimpan...';
    try{
      const d=Object.fromEntries(new FormData(form).entries());
      d.RequestID=form.dataset.requestId;
      const r=await call('addPayment',d);
      if(!r||!r.success)throw Error(r&&r.message?r.message:'Pembayaran gagal disimpan.');
      toast(r.message);
      $('modal').classList.remove('show');
      state.editing=null;
      await refresh();
    }catch(err){
      toast(err.message||String(err),false);
    }finally{
      state.saving=false;
      if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=label;}
      if(form.isConnected)form.querySelectorAll('button').forEach(b=>b.disabled=false);
    }
  };
}
async function removePayment(id,branchId){if(!confirm('Hapus catatan pembayaran ini? Sisa tagihan akan dihitung ulang.'))return;const r=await call('deletePayment',{id,branchId:branchId||state.branchId});if(!r.success){toast(r.message,false);return;}toast(r.message);refresh();}
function stockFor(id){const material=state.data.modules.stok.rows.find(x=>x.ID===id);openModal('Mutasi Stok - '+material.Nama,`<form id="stockForm"><input type="hidden" name="BahanID" value="${id}"><div class="note" style="margin-bottom:14px">Stok tersedia: <b>${esc(material['Stok Akhir'])} ${esc(material.Satuan)}</b></div><div class="formgrid">${fieldHtml(['Jenis','select:MASUK|KELUAR',true],'MASUK')}${fieldHtml(['Qty','number',true],1)}${fieldHtml(['Referensi','text',false],'Manual')}${fieldHtml(['Catatan','textarea',false],'')}</div><div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button class="btn primary">Simpan Mutasi</button></div></form>`);$('stockForm').onsubmit=async e=>{
  e.preventDefault();if(state.saving)return;
  const form=e.currentTarget,btn=form.querySelector('button[type="submit"],button:not([type])'),label=btn?btn.innerHTML:'';
  state.saving=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);
  if(btn)btn.innerHTML='<span class="spinner"></span>Menyimpan...';
  try{const r=await call('moveStock',Object.fromEntries(new FormData(form).entries()));if(!r||!r.success)throw Error(r&&r.message?r.message:'Mutasi stok gagal disimpan.');toast(r.message);$('modal').classList.remove('show');state.editing=null;await refresh();}
  catch(err){toast(err.message||String(err),false);}
  finally{state.saving=false;if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=label;}if(form.isConnected)form.querySelectorAll('button').forEach(b=>b.disabled=false);}
};}
function purchaseForm(){
  const suppliers=state.data.modules.supplier.rows.map(x=>x.Nama);
  const materials=state.data.modules.stok.rows;
  if(!suppliers.length||!materials.length){toast('Tambahkan Supplier dan Stok Bahan terlebih dahulu.',false);return;}
  const materialOptions=materials.map(x=>`<option value="${esc(x.Nama)}" data-branch="${esc(x.CabangID||'')}">${esc(x.Nama)} (${esc(x.Satuan||'')})${isOwner()&&state.branchId==='ALL'?' · '+esc(x.CabangNama||''):''}</option>`).join('');
  openModal('Pembelian Bahan - Konversi Stok',`
    <form id="purchaseForm">
      <div class="note" style="margin-bottom:14px">Pembelian A3 dihitung dalam lembar (1 rim = 500 lembar). Outdoor/Indoor dihitung dalam m². Untuk pembelian roll atau meter, isi lebar roll dan potongan tepi sesuai bahan.</div>
      <div class="formgrid">
        ${branchSelectFieldHtml('', 'Cabang Toko')}
        ${fieldHtml(['Tanggal','date',true],today())}
        <div class="field"><label>Supplier *</label><select name="Supplier" required>${suppliers.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></div>
        <div class="field"><label>Nama Bahan *</label><select name="Nama Bahan" id="advMaterial" required>${materialOptions}</select></div>
        <div class="field"><label>Jenis Stok *</label><select name="TipeStok" id="advStockType" required><option value="LARGE">Outdoor / Indoor (m²)</option><option value="A3">Bahan A3 (lembar)</option></select></div>
        <div class="field"><label>Satuan Pembelian *</label><select name="UnitPembelian" id="advPurchaseUnit" required><option value="Roll">Roll</option><option value="Meter">Meter</option><option value="m²">m²</option><option value="Rim">Rim (500 lembar)</option><option value="Pack">Pack</option><option value="Lembar">Lembar</option></select></div>
        ${fieldHtml(['Qty','number',true],1)}
        <div class="field" id="advRollLengthWrap"><label>Panjang per Roll (meter)</label><input name="PanjangRoll" id="advRollLength" type="number" min="0.01" step="any" value="50"></div>
        <div class="field" id="advRollWidthWrap"><label>Lebar Roll (meter)</label><input name="LebarRoll" id="advRollWidth" type="number" min="0.01" step="any" value="3.2"></div>
        <div class="field" id="advWasteWrap"><label>Waste / Potongan Tepi (meter)</label><input name="WasteTepi" id="advWaste" type="number" min="0" step="any" value="0.2"></div>
        <div class="field" id="advPackWrap"><label>Isi Pack (lembar)</label><input name="IsiPack" id="advPackSheets" type="number" min="1" step="1" value="100"></div>
        ${fieldHtml(['Harga Satuan','number',true],0,'Harga per satuan pembelian')}
        ${fieldHtml(['Metode','select:Cash|Transfer|Tempo',true],'Cash')}
        ${fieldHtml(['Catatan','textarea',false],'')}
      </div>
      <div class="note" id="advPurchaseHint" style="margin-top:12px">Pilih bahan dan satuan pembelian. Sistem akan mengonversi jumlah pembelian ke satuan dasar stok.</div>
      <div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button type="submit" class="btn primary">Simpan Pembelian</button></div>
    </form>`);

  const form=$('purchaseForm');
  const unit=$('advPurchaseUnit');
  const type=$('advStockType');
  const material=$('advMaterial');
  const branchSelect=form.querySelector('select[name="CabangID"]');
  function syncMaterialBranchOptions(){
    if(!branchSelect) return;
    const bid=branchSelect.value;
    const list=materials.filter(x=>!bid || String(x.CabangID||'CABANG_1')===String(bid));
    material.innerHTML=list.length
      ? list.map(x=>`<option value="${esc(x.Nama)}">${esc(x.Nama)} (${esc(x.Satuan||'')})</option>`).join('')
      : '<option value="">Belum ada stok bahan di cabang ini</option>';
    loadMaterialConfig();
  }
  if(branchSelect) branchSelect.addEventListener('change',syncMaterialBranchOptions);
  function updatePurchaseFields(){
    const t=type.value, u=unit.value;
    $('advRollLengthWrap').style.display=(t==='LARGE'&&u==='Roll')?'flex':'none';
    $('advRollWidthWrap').style.display=(t==='LARGE'&&(u==='Roll'||u==='Meter'))?'flex':'none';
    $('advWasteWrap').style.display=(t==='LARGE'&&(u==='Roll'||u==='Meter'))?'flex':'none';
    $('advPackWrap').style.display=(t==='A3'&&u==='Pack')?'flex':'none';
    $('advPurchaseHint').textContent=t==='A3'
      ? (u==='Rim'?'1 rim otomatis dikonversi menjadi 500 lembar.':u==='Pack'?'Isi pack wajib diisi sesuai jumlah lembar sebenarnya dalam kemasan.':'1 lembar dihitung sebagai 1 lembar stok.')
      : (u==='m²'?'Qty dimasukkan langsung dalam m².':u==='Roll'?'Luas stok dihitung dari jumlah roll × panjang roll × (lebar roll − waste tepi).':'Luas stok dihitung dari panjang meter × (lebar roll − waste tepi).');
  }
  function setOptions(list,selected){
    unit.innerHTML=list.map(x=>`<option value="${x[0]}">${x[1]}</option>`).join('');
    if(selected && list.some(x=>x[0]===selected)) unit.value=selected;
  }
  async function loadMaterialConfig(){
    const branchSel=form.querySelector('select[name="CabangID"]');
    const bid=branchSel?branchSel.value:'';
    const selected=state.data.modules.stok.rows.find(x=>String(x.Nama)===String(material.value)&&(!bid||String(x.CabangID||'CABANG_1')===String(bid)));
    // Default otomatis: satuan dasar Lembar = A3, selain itu LARGE (m²).
    const defaultType=selected && String(selected.Satuan||'').toLowerCase().indexOf('lembar')>=0?'A3':'LARGE';
    type.value=defaultType;
    setOptions(defaultType==='A3'?[['Rim','Rim (500 lembar)'],['Pack','Pack'],['Lembar','Lembar']]:[['Roll','Roll'],['Meter','Meter'],['m²','m²']]);
    try{
      const result=await call('getAdvancedMaterialConfig',{materialId:selected?selected.ID:''});
      if(result&&result.success!==false&&result.config){
        const c=result.config;
        if(c['Tipe Stok']) type.value=c['Tipe Stok'];
        setOptions(type.value==='A3'?[['Rim','Rim (500 lembar)'],['Pack','Pack'],['Lembar','Lembar']]:[['Roll','Roll'],['Meter','Meter'],['m²','m²']]);
        if(c['Lebar Roll']!==undefined)$('advRollWidth').value=c['Lebar Roll'];
        if(c['Waste Tepi']!==undefined)$('advWaste').value=c['Waste Tepi'];
        if(c['Isi Pack']!==undefined)$('advPackSheets').value=c['Isi Pack'];
      }
    }catch(err){/* Konfigurasi belum tersedia: gunakan nilai awal. */}
    updatePurchaseFields();
  }
  type.addEventListener('change',function(){
    setOptions(type.value==='A3'?[['Rim','Rim (500 lembar)'],['Pack','Pack'],['Lembar','Lembar']]:[['Roll','Roll'],['Meter','Meter'],['m²','m²']]);
    updatePurchaseFields();
  });
  unit.addEventListener('change',updatePurchaseFields);
  material.addEventListener('change',loadMaterialConfig);
  if(branchSelect) syncMaterialBranchOptions(); else loadMaterialConfig();

  form.onsubmit=async function(e){
    e.preventDefault();
    if(state.saving)return;
    const btn=form.querySelector("button[type=submit]"),label=btn?btn.innerHTML:'';
    const data={};
    // Tidak memakai Object.fromEntries agar lebih ramah pada browser Windows lama.
    const fd=new FormData(form);
    fd.forEach(function(value,key){data[key]=value;});
    data.Qty=Number(data.Qty||0);
    data['Harga Satuan']=Number(data['Harga Satuan']||0);
    data.PanjangRoll=Number(data.PanjangRoll||0);
    data.LebarRoll=Number(data.LebarRoll||0);
    data.WasteTepi=Number(data.WasteTepi||0);
    data.IsiPack=Number(data.IsiPack||0);
    form.dataset.requestId=form.dataset.requestId||makeRequestId();
    data.RequestID=form.dataset.requestId;
    state.saving=true;
    form.querySelectorAll('button').forEach(b=>b.disabled=true);
    if(btn)btn.innerHTML='<span class="spinner"></span>Menyimpan...';
    try{
      const r=await call('savePurchaseAdvanced',data);
      if(!r||!r.success)throw Error(r&&r.message?r.message:'Pembelian gagal disimpan.');
      toast(r.message);
      $('modal').classList.remove('show');
      state.editing=null;
      await refresh();
    }catch(err){toast(err.message||String(err),false);}
    finally{
      state.saving=false;
      if(btn&&document.body.contains(btn)){btn.disabled=false;btn.innerHTML=label;}
      if(document.body.contains(form))form.querySelectorAll('button').forEach(b=>b.disabled=false);
    }
  };
}

// =====================================================
// CEJE PRINT V4 - PENGATURAN & CETAK NOTA FLEKSIBEL
// =====================================================
const RECEIPT_PRESETS={A4:[210,297],A5:[148,210],A6:[105,148],A7:[74,105],F4:[210,330],Letter:[215.9,279.4],Legal:[215.9,355.6]};
function receiptLogo(branchId){
  try{
    const local=localStorage.getItem('ceje_receipt_logo')||'';
    if(local) return local;
  }catch(e){}
  const branches=(state.data&&state.data.branches)||[];
  const b=branchId?branches.find(x=>String(x.ID)===String(branchId)):activeBranchObject();
  if(b&&b.Logo) return b.Logo;
  return (state.branding&&state.branding.appLogo)||'';
}
function savedReceiptStoreInfo(){
  try{return localStorage.getItem('ceje_receipt_store_info')||'';}catch(e){return '';}
}
function saveReceiptStoreInfo(value){
  try{
    localStorage.setItem('ceje_receipt_store_info',String(value||''));
  }catch(e){
    toast('Alamat tidak dapat disimpan oleh browser ini.',false);
  }
}
async function openReceipt(noNota){
 let group=[];
 try{
  const data=await call('receiptData',{noNota:noNota});
  if(!data||!data.success)throw Error(data&&data.message||'Data nota tidak ditemukan.');
  state.currentReceiptData=data;
  group=data.orders||[];
 }catch(e){toast(e.message||String(e),false);return;}
 if(!group.length){toast('Data nota tidak ditemukan.',false);return;}
 const first=group[0];
 const branches=(state.data&&state.data.branches)||[];
 const branch=branches.find(x=>String(x.ID)===String(first.CabangID||''))||activeBranchObject();
 const defName=(branch&&branch.Nama)||(state.branding&&state.branding.appTitle)||'CEJE PRINT';
 const defInfo=savedReceiptStoreInfo()||(branch&&branch.Alamat)||'';
 openModal('Cetak / Bagikan Nota - '+esc(noNota),`<div class="note" style="margin-bottom:14px">Nota <b>${esc(noNota)}</b> · ${group.length} item · Customer: <b>${esc(first.Customer)}</b></div>
 <form id="receiptForm"><div class="formgrid">
 <div class="field"><label>Ukuran Kertas</label><select name="paper" id="receiptPaper" onchange="receiptPaperChanged()"><option>A5</option><option>A4</option><option>A6</option><option>A7</option><option>F4</option><option>Letter</option><option>Legal</option><option value="CUSTOM">Custom</option><option value="THERMAL58">Thermal 58 mm</option><option value="THERMAL80">Thermal 80 mm</option></select></div>
 <div class="field"><label>Orientasi</label><select name="orientation"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
 <div class="field" id="receiptWidthWrap" style="display:none"><label>Lebar Custom (mm)</label><input name="customWidth" type="number" min="30" max="1000" value="100"></div>
 <div class="field" id="receiptHeightWrap" style="display:none"><label>Tinggi Custom (mm)</label><input name="customHeight" type="number" min="30" max="1500" value="150"></div>
 <div class="field"><label>Jumlah Nota per Lembar</label><select name="copies"><option value="1">1 nota per halaman</option><option value="2">2 nota dalam 1 lembar A4</option></select></div>
 <div class="field"><label>Nama Toko pada Nota</label><input name="storeName" value="${esc(defName)}"></div>
 <div class="field full"><label>Alamat / Kontak Toko (opsional)</label><input name="storeInfo" id="receiptStoreInfo" value="${esc(defInfo)}" placeholder="Alamat, nomor WhatsApp, dll" autocomplete="on"></div>
 <div class="field full"><label>Logo Toko (PNG/JPG)</label><input id="receiptLogoInput" type="file" accept="image/png,image/jpeg"></div>
 </div><div class="note">PDF dibuat melalui dialog cetak browser: pilih <b>Save as PDF</b>. Ukuran custom menggunakan milimeter. Untuk nota 2-up, pilih kertas A4.</div>
 <div class="formactions" style="flex-wrap:wrap"><button type="button" class="btn" onclick="closeModal()">Tutup</button><button type="button" class="btn" onclick="copyReceiptForWA('${esc(noNota)}')">Salin Gambar WA</button><button type="button" class="btn" onclick="downloadReceiptPNG('${esc(noNota)}')">Download PNG</button><button type="submit" class="btn primary">Cetak / Simpan PDF</button></div></form>`);
 $('receiptPaper').value='A5';
 // Simpan alamat/kontak toko otomatis di browser agar muncul lagi saat nota berikutnya.
 $('receiptStoreInfo').addEventListener('input',e=>saveReceiptStoreInfo(e.target.value));
 $('receiptLogoInput').onchange=async e=>{const f=e.target.files&&e.target.files[0];if(!f)return;if(f.size>1500000){toast('Logo maksimal 1,5 MB.',false);return;}const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);});try{localStorage.setItem('ceje_receipt_logo',data);toast('Logo nota tersimpan di browser ini.');}catch(err){toast('Penyimpanan logo gagal. Gunakan file lebih kecil.',false);}};
 $('recordForm');
 $('receiptForm').onsubmit=e=>{e.preventDefault();const cfg=Object.fromEntries(new FormData(e.currentTarget).entries());printReceipt(noNota,cfg);};
}
function receiptPaperChanged(){const v=$('receiptPaper').value;const custom=v==='CUSTOM';$('receiptWidthWrap').style.display=custom?'flex':'none';$('receiptHeightWrap').style.display=custom?'flex':'none';}
function receiptData(noNota){
 const cached=state.currentReceiptData&&String(state.currentReceiptData.noNota)===String(noNota)?state.currentReceiptData:null;
 const orders=cached?(cached.orders||[]):(state.data.modules.transaksi.rows||[]).filter(x=>String(x['No Nota'])===String(noNota));
 const payments=cached?(cached.payments||[]):[];
 const total=orders.reduce((a,x)=>a+Number(x.Total||0),0),paid=payments.reduce((a,x)=>a+Number(x.Jumlah||0),0);
 return {orders,payments,total,paid,remaining:Math.max(0,total-paid),first:orders[0]||{}};
}
function receiptMarkup(noNota,cfg={}){
 const d=receiptData(noNota),logo=receiptLogo(d.first&&d.first.CabangID);const first=d.first;
 const items=d.orders.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.Uraian||'')}</td><td>${esc(x.Qty||0)} ${esc(x.Satuan||'')}</td><td class="num">${rupiah(x['Harga Satuan'])}</td><td class="num">${rupiah(x.Total)}</td></tr>`).join('');
 const pay=d.payments.map(x=>`<div class="payrow"><span>${esc(x.Tanggal)} · ${esc(x['Jenis Pembayaran']||'Pembayaran')} (${esc(x.Metode||'')})</span><b>${rupiah(x.Jumlah)}</b></div>`).join('')||'<div class="payrow"><span>Belum ada pembayaran</span><b>Rp 0</b></div>';
 return `<article class="receipt"><header class="brand">${logo?`<img class="logo" src="${logo}">`:''}<div><h1>${esc(cfg.storeName||'CEJE PRINT')}</h1><div>${esc(cfg.storeInfo||'')}</div><strong>NOTA PEMBAYARAN</strong></div></header><div class="meta"><div><b>No. Nota</b><span>${esc(noNota)}</span></div><div><b>Tanggal</b><span>${esc(formatTanggalID(first.Tanggal||''))}</span></div><div><b>Customer</b><span>${esc(first.Customer||'')}</span></div><div><b>No. HP</b><span>${esc(first['No HP']||'-')}</span></div></div><table><thead><tr><th>No</th><th>Uraian</th><th>Qty</th><th class="num">Harga</th><th class="num">Jumlah</th></tr></thead><tbody>${items}</tbody></table><section class="totals"><div><span>Total</span><b>${rupiah(d.total)}</b></div><div><span>Total Dibayar</span><b>${rupiah(d.paid)}</b></div><div class="grand"><span>Sisa Tagihan</span><b>${rupiah(d.remaining)}</b></div></section><section class="payments"><b>Riwayat Pembayaran</b>${pay}</section><div class="remarks">${first.Catatan?`Catatan: ${esc(first.Catatan)}<br>`:''}Terima kasih telah mempercayakan pesanan Anda kepada kami.</div><footer>CEJE PRINT · Simpan nota ini sebagai bukti transaksi</footer></article>`;
}
function receiptDimensions(cfg){let w,h,thermal=false;if(cfg.paper==='CUSTOM'){w=Number(cfg.customWidth);h=Number(cfg.customHeight);if(!(w>=30&&w<=1000&&h>=30&&h<=1500))throw Error('Ukuran custom tidak valid.');}else if(cfg.paper==='THERMAL58'||cfg.paper==='THERMAL80'){w=cfg.paper==='THERMAL58'?58:80;h=250;thermal=true;}else{[w,h]=RECEIPT_PRESETS[cfg.paper]||RECEIPT_PRESETS.A5;}if(cfg.orientation==='landscape'&&!thermal)[w,h]=[h,w];return {w,h,thermal};}
function receiptDocument(noNota,cfg){const dim=receiptDimensions(cfg);const two=cfg.copies==='2';if(two){dim.w=210;dim.h=297;}
 const content=receiptMarkup(noNota,cfg);const css=`@page{size:${dim.w}mm ${dim.h}mm;margin:7mm}*{box-sizing:border-box}body{font:10pt Arial,sans-serif;color:#182235;margin:0}.receipt{width:100%;padding:2mm}.brand{display:flex;align-items:center;gap:10px;border-bottom:2px solid #b88a3b;padding-bottom:8px;margin-bottom:10px}.logo{max-width:58px;max-height:48px;object-fit:contain}.brand h1{font-size:18pt;margin:0 0 3px}.brand strong{display:block;margin-top:5px;letter-spacing:1px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:5px 12px;margin:10px 0}.meta div{display:flex;gap:6px}.meta b{min-width:65px}.meta span{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border-bottom:1px solid #d9dee7;padding:6px 4px;text-align:left;font-size:9pt}.num{text-align:right;white-space:nowrap}.totals{width:65%;margin-left:auto}.totals div,.payrow{display:flex;justify-content:space-between;gap:8px;padding:4px 0}.grand{border-top:1px solid #182235;font-size:11pt;padding-top:7px!important}.payments{margin-top:12px;border-top:1px dashed #999;padding-top:8px}.remarks{text-align:center;margin-top:18px;font-size:9pt}.receipt footer{text-align:center;border-top:1px solid #ddd;margin-top:12px;padding-top:7px;font-size:8pt;color:#555}.thermal body{font-size:8pt}.thermal .meta{grid-template-columns:1fr}.thermal table th,.thermal table td{font-size:7.5pt;padding:4px 2px}.thermal .totals{width:100%}.two{display:grid;grid-template-rows:1fr 1fr;gap:6mm;height:calc(297mm - 14mm)}.two .receipt{overflow:hidden;border-bottom:1px dashed #999;transform:scale(.98);transform-origin:top left}@media print{body{margin:0}}`;
 return `<!doctype html><html><head><meta charset="utf-8"><title>Nota ${esc(noNota)}</title><style>${css}</style></head><body class="${dim.thermal?'thermal':''}">${two?`<main class="two">${content}${content}</main>`:content}</body></html>`;
}
function printReceipt(noNota,cfg){const w=window.open('','_blank');if(!w){toast('Popup diblokir. Izinkan popup untuk CEJE PRINT.',false);return;}w.document.open();w.document.write(receiptDocument(noNota,cfg));w.document.close();w.onload=()=>{w.focus();setTimeout(()=>w.print(),300);};}

async function buildReceiptCanvas(noNota){
 const cfg=Object.fromEntries(new FormData($('receiptForm')).entries());
 const d=receiptData(noNota), dim=receiptDimensions(cfg);
 const mmScale=8, margin=48, width=Math.max(320,Math.round(dim.w*mmScale));
 const ctxCanvas=document.createElement('canvas'), ctx=ctxCanvas.getContext('2d');
 const logoData=receiptLogo(d.first&&d.first.CabangID);
 const loadLogo=()=>new Promise(resolve=>{
   if(!logoData)return resolve(null);
   const im=new Image(); im.onload=()=>resolve(im); im.onerror=()=>resolve(null); im.src=logoData;
 });
 const logo=await loadLogo();
 const rows=d.orders||[];
 const lineHeight=34, font='20px Arial';
 const contentWidth=width-margin*2;
 const wrap=(text,maxWidth,fontSpec)=>{ctx.font=fontSpec;const words=String(text||'').split(/\s+/);const out=[];let line='';for(const word of words){const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){out.push(line);line=word;}else line=test;}if(line)out.push(line);return out;};
 // Hitung tinggi otomatis untuk nota thermal/custom agar item panjang tidak terpotong.
 let estimated=margin+125+150+70+rows.length*lineHeight+230+(d.payments||[]).length*30+120;
 if(dim.thermal) estimated=Math.max(650,estimated);
 const height=Math.max(Math.round(dim.h*mmScale),estimated);
 ctxCanvas.width=width*2;ctxCanvas.height=height*2;ctx.scale(2,2);
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);
 ctx.fillStyle='#182235';ctx.strokeStyle='#b88a3b';ctx.lineWidth=3;
 let y=margin;
 const left=margin,right=width-margin;
 // Header + logo, tanpa mengambil CSS dari halaman aplikasi.
 if(logo){
   const ratio=Math.min(92/logo.width,82/logo.height,1);
   const lw=logo.width*ratio,lh=logo.height*ratio;
   ctx.drawImage(logo,left,y,lw,lh);
 }
 const tx=logo?left+112:left;
 // Samakan urutan header PNG/WhatsApp dengan nota cetak/PDF:
 // Nama toko -> alamat/kontak (jika diisi) -> NOTA PEMBAYARAN.
 ctx.textAlign='left';
 ctx.font='bold 32px Arial';
 ctx.fillText(String(cfg.storeName||'CEJE PRINT'),tx,y+32);
 let headerBottom=y+48;
 if(cfg.storeInfo){
   ctx.font='16px Arial';
   const infoLines=wrap(cfg.storeInfo,right-tx,'16px Arial').slice(0,2);
   infoLines.forEach((t,i)=>ctx.fillText(t,tx,y+61+i*20));
   headerBottom=y+66+Math.max(0,infoLines.length-1)*20;
 }
 ctx.font='bold 19px Arial';
 ctx.fillText('NOTA PEMBAYARAN',tx,headerBottom+25);
 y=Math.max(y+108,headerBottom+48);
 ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=32;
 const meta=[['No. Nota',noNota],['Tanggal',d.first.Tanggal||''],['Customer',d.first.Customer||''],['No. HP',d.first['No HP']||'-']];
 ctx.font='bold 18px Arial';
 meta.forEach((m,i)=>{const col=i%2,row=Math.floor(i/2);const x=left+col*(contentWidth/2);const yy=y+row*31;ctx.fillText(m[0],x,yy);ctx.font='18px Arial';ctx.fillText(': '+String(m[1]||'-'),x+92,yy);ctx.font='bold 18px Arial';});
 y+=88;
 // Header tabel
 const cols=[left,left+42,left+contentWidth*.49,left+contentWidth*.66,right];
 ctx.font='bold 17px Arial';ctx.fillText('No',cols[0],y);ctx.fillText('Uraian',cols[1],y);ctx.fillText('Qty',cols[2],y);ctx.textAlign='right';ctx.fillText('Harga',cols[3]+80,y);ctx.fillText('Jumlah',right,y);ctx.textAlign='left';
 y+=14;ctx.strokeStyle='#cbd5e1';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=28;
 ctx.font='17px Arial';
 rows.forEach((o,i)=>{
   const desc=wrap(o.Uraian||'',contentWidth*.43,'17px Arial');
   const qty=String(o.Qty||0)+' '+String(o.Satuan||'');
   ctx.fillText(String(i+1),cols[0],y);
   desc.forEach((ln,j)=>ctx.fillText(ln,cols[1],y+j*22));
   ctx.fillText(qty,cols[2],y);
   ctx.textAlign='right';ctx.fillText(rupiah(o['Harga Satuan']),cols[3]+80,y);ctx.fillText(rupiah(o.Total),right,y);ctx.textAlign='left';
   y+=Math.max(30,desc.length*22)+10;
   ctx.strokeStyle='#e2e8f0';ctx.beginPath();ctx.moveTo(left,y-7);ctx.lineTo(right,y-7);ctx.stroke();
 });
 y+=16;
 const totalX=left+contentWidth*.48;
 const summary=[['Total',d.total],['Total Dibayar',d.paid],['Sisa Tagihan',d.remaining]];
 summary.forEach((it,i)=>{ctx.font=i===2?'bold 21px Arial':'18px Arial';ctx.fillText(it[0],totalX,y);ctx.textAlign='right';ctx.fillText(rupiah(it[1]),right,y);ctx.textAlign='left';y+=34;});
 y+=10;ctx.setLineDash([5,4]);ctx.strokeStyle='#9ca3af';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();ctx.setLineDash([]);y+=28;
 ctx.font='bold 18px Arial';ctx.fillText('Riwayat Pembayaran',left,y);y+=29;ctx.font='16px Arial';
 if(d.payments.length){d.payments.forEach(p=>{const label=String(p.Tanggal||'')+' · '+String(p['Jenis Pembayaran']||'Pembayaran')+' ('+String(p.Metode||'')+')';ctx.fillText(label,left,y);ctx.textAlign='right';ctx.fillText(rupiah(p.Jumlah),right,y);ctx.textAlign='left';y+=27;});}
 else {ctx.fillText('Belum ada pembayaran',left,y);y+=27;}
 y+=24;ctx.textAlign='center';ctx.font='16px Arial';ctx.fillText('Terima kasih telah mempercayakan pesanan Anda kepada kami.',width/2,y);y+=34;
 ctx.strokeStyle='#d1d5db';ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=25;ctx.fillStyle='#64748b';ctx.font='14px Arial';ctx.fillText('CEJE PRINT · Simpan nota ini sebagai bukti transaksi',width/2,y);
 ctx.textAlign='left';
 // Pangkas kanvas ke isi aktual; PNG tidak menyisakan halaman kosong A4.
 const cropped=document.createElement('canvas');cropped.width=ctxCanvas.width;cropped.height=Math.min(ctxCanvas.height,Math.ceil((y+margin)*2));
 cropped.getContext('2d').drawImage(ctxCanvas,0,0);
 return cropped;
}
function saveBlobDownload(blob,filename){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function downloadReceiptPNG(noNota){
 try{
  const canvas=await buildReceiptCanvas(noNota);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Browser gagal membentuk file PNG.')), 'image/png'));
  saveBlobDownload(blob,'Nota-'+String(noNota).replace(/[^a-z0-9_-]/gi,'_')+'.png');
  toast('PNG nota berhasil dibuat. Periksa folder Downloads.');
 }catch(e){toast('PNG gagal diunduh: '+(e.message||e),false);}
}
async function copyReceiptForWA(noNota){
 try{
  if(!navigator.clipboard||!window.ClipboardItem) throw new Error('Browser ini belum mendukung salin gambar. Gunakan Download PNG lalu lampirkan di WhatsApp Web.');
  const canvas=await buildReceiptCanvas(noNota);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Gagal membuat gambar nota.')),'image/png'));
  await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
  toast('Gambar nota sudah disalin. Buka tab WhatsApp Web yang sudah aktif, pilih chat, lalu tekan Ctrl+V.');
 }catch(e){toast((e.message||String(e))+' Tidak membuka tab WhatsApp baru.',false);}
}

async function renderAdminUsers(){
  if(!isOwner()){go('dashboard');return;}
  $('content').innerHTML='<div class="panel"><div class="panelbody muted">Memuat data cabang dan akun user...</div></div>';
  try{
    const r=await call('listAdminSettings',{});
    if(!r||!r.success) throw new Error(r&&r.message?r.message:'Gagal memuat pengaturan.');
    state.adminCache=r;
    if(r.branding){state.branding=r.branding;applyBrandingUI();}
    const br=r.branding||state.branding||{appTitle:'CEJE PRINT',appSubtitle:'PRINTING MANAGEMENT',appLogo:''};
    const branches=r.branches||[], users=r.users||[];
    $('content').innerHTML=`
      <div class="pagehead">
        <div><h2>Kelola Cabang, Tampilan & Akun User</h2><p>Atur logo login, cabang toko (Toko 1, Toko 2, dst.), serta akun Owner dan Admin per toko</p></div>
        <div class="toolbar">
          <button class="btn" onclick="openBranchModal()">＋ Tambah Cabang</button>
          <button class="btn primary" onclick="openUserModal()">＋ Tambah User</button>
        </div>
      </div>
      <div class="note" style="margin-bottom:18px">
        <b>Keamanan Akun:</b> Gunakan password yang kuat dan berbeda untuk setiap akun. Perubahan password dapat dilakukan melalui tombol <b>Edit</b> atau menu <b>Ganti Password</b>.
      </div>
      <div class="panel" style="margin-bottom:20px">
        <div class="panelhead"><h3>Tampilan & Logo Layar Login (Global)</h3><span class="muted">Berlaku untuk halaman login & default seluruh perangkat</span></div>
        <div class="panelbody">
          <form id="globalBrandingForm">
            <div class="formgrid">
              <div class="field"><label>Judul Aplikasi *</label><input name="appTitle" required value="${esc(br.appTitle||'CEJE PRINT')}" placeholder="CEJE PRINT"></div>
              <div class="field"><label>Subjudul Aplikasi</label><input name="appSubtitle" value="${esc(br.appSubtitle||'PRINTING MANAGEMENT')}" placeholder="PRINTING MANAGEMENT"></div>
              ${buildLogoPickerHtml('appLogo',br.appLogo,'Logo Layar Login & Default')}
            </div>
            <div class="formactions" style="margin-top:14px">
              <button type="submit" class="btn primary">Simpan Logo & Tampilan Login</button>
            </div>
          </form>
        </div>
      </div>
      <div class="panel" style="margin-bottom:20px">
        <div class="panelhead"><h3>Daftar Cabang / Toko</h3><span class="muted">${branches.length} cabang</span></div>
        <div class="tablewrap">
          <table>
            <thead><tr><th>Logo</th><th>Kode</th><th>Nama Cabang</th><th>Prefix Nota</th><th>Alamat</th><th>Aktif</th><th>Aksi</th></tr></thead>
            <tbody>
              ${branches.map(b=>`<tr><td>${b.Logo?`<img src="${esc(b.Logo)}" alt="Logo" style="width:32px;height:32px;object-fit:contain;border-radius:6px;background:#fff;border:1px solid var(--line)">`:'<span class="branch-badge">CJ</span>'}</td><td><b>${esc(b.Kode)}</b></td><td>${esc(b.Nama)}</td><td><code>${esc(b.PrefixNota)}</code></td><td>${esc(b.Alamat||'-')}</td><td><span class="status ${String(b.Aktif)==='Ya'?'LUNAS':'BELUM_LUNAS'}">${esc(b.Aktif)}</span></td><td><button class="btn small" onclick="openBranchModal('${esc(b.ID)}')">Edit</button></td></tr>`).join('')||'<tr><td colspan="7" class="empty">Belum ada cabang</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
      <div class="panel">
        <div class="panelhead"><h3>Daftar Akun User (Owner & Admin)</h3><span class="muted">${users.length} akun</span></div>
        <div class="tablewrap">
          <table>
            <thead><tr><th>Username</th><th>Nama</th><th>Role</th><th>Cabang</th><th>Aktif</th><th>Aksi</th></tr></thead>
            <tbody>
              ${users.map(u=>`<tr><td><b>${esc(u.Username)}</b></td><td>${esc(u.Nama)}</td><td><span class="role-badge">${esc(u.Role)}</span></td><td>${esc(u.CabangNama||'Semua Cabang')}</td><td><span class="status ${String(u.Aktif)==='Ya'?'LUNAS':'BELUM_LUNAS'}">${esc(u.Aktif)}</span></td><td><div class="actions"><button class="btn small" onclick="openUserModal('${esc(u.ID)}')">Edit / Reset PW</button>${state.user&&String(u.ID)!==String(state.user.id)?`<button class="btn small danger" onclick="removeUserRecord('${esc(u.ID)}','${esc(u.Username)}')">Hapus</button>`:''}</div></td></tr>`).join('')||'<tr><td colspan="6" class="empty">Belum ada akun</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>`;
    const bf=$('globalBrandingForm');
    if(bf){
      wireLogoPicker(bf,'appLogo');
      bf.onsubmit=async e=>{
        e.preventDefault();
        const d=Object.fromEntries(new FormData(bf).entries());
        try{
          const res=await call('saveGlobalBranding',d);
          if(!res||!res.success) throw new Error(res&&res.message?res.message:'Gagal menyimpan branding.');
          if(res.branding){state.branding=res.branding;applyBrandingUI();}
          toast(res.message);
        }catch(err){toast(err.message||String(err),false);}
      };
    }
  }catch(e){
    $('content').innerHTML=`<div class="panel"><div class="panelbody" style="color:var(--red)">${esc(e.message||String(e))}</div></div>`;
  }
}

function openMyBranchModal(){
  const branches=(state.data&&state.data.branches)||[];
  const branch=activeBranchObject()||branches[0];
  if(!branch){toast('Data cabang belum tersedia.',false);return;}
  openModal('Profil Toko - '+esc(branch.Nama),`
    <form id="myBranchForm">
      <div class="formgrid">
        <div class="field full"><label>Nama Toko Tampilan *</label><input name="Nama" required value="${esc(branch.Nama||'')}"></div>
        <div class="field full"><label>Alamat / Kontak Toko (muncul di nota)</label><textarea name="Alamat" placeholder="Alamat, nomor WA, dll">${esc(branch.Alamat||'')}</textarea></div>
        ${buildLogoPickerHtml('Logo',branch.Logo||'','Logo Khusus Toko Ini')}
      </div>
      <div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button type="submit" class="btn primary">Simpan Profil Toko</button></div>
    </form>`);
  const mf=$('myBranchForm');
  wireLogoPicker(mf,'Logo');
  mf.onsubmit=async e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(mf).entries());
    d.ID=branch.ID;
    try{
      const r=await call('saveMyBranchProfile',d);
      if(!r||!r.success) throw new Error(r&&r.message?r.message:'Gagal menyimpan profil toko.');
      toast(r.message);
      closeModal();
      await refresh();
    }catch(err){toast(err.message||String(err),false);}
  };
}

function openBranchModal(id){
  const list=(state.adminCache&&state.adminCache.branches)||[];
  const b=id?list.find(x=>String(x.ID)===String(id)):null;
  openModal(b?'Edit Cabang':'Tambah Cabang Baru',`
    <form id="branchForm">
      <div class="formgrid">
        <div class="field"><label>Kode Cabang *</label><input name="Kode" required value="${esc(b?b.Kode:'')}" placeholder="Contoh: TKO3"></div>
        <div class="field"><label>Nama Cabang *</label><input name="Nama" required value="${esc(b?b.Nama:'')}" placeholder="Contoh: Toko 3"></div>
        <div class="field"><label>Prefix No. Nota *</label><input name="PrefixNota" required value="${esc(b?b.PrefixNota:'')}" placeholder="Contoh: CEJE3"></div>
        <div class="field"><label>Aktif *</label><select name="Aktif"><option value="Ya" ${!b||b.Aktif==='Ya'?'selected':''}>Ya</option><option value="Tidak" ${b&&b.Aktif==='Tidak'?'selected':''}>Tidak</option></select></div>
        <div class="field full"><label>Alamat / Kontak</label><textarea name="Alamat" placeholder="Alamat cabang (opsional)">${esc(b?b.Alamat:'')}</textarea></div>
        ${buildLogoPickerHtml('Logo',b?b.Logo:'','Logo Khusus Cabang (opsional)')}
      </div>
      <div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button type="submit" class="btn primary">Simpan Cabang</button></div>
    </form>`);
  wireLogoPicker($('branchForm'),'Logo');
  $('branchForm').onsubmit=async e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(e.currentTarget).entries());
    if(b) d.ID=b.ID;
    try{
      const r=await call('saveBranch',d);
      if(!r||!r.success) throw new Error(r&&r.message?r.message:'Gagal menyimpan cabang.');
      toast(r.message);
      closeModal();
      await refresh();
    }catch(err){toast(err.message||String(err),false);}
  };
}

function openUserModal(id){
  const cache=state.adminCache||{};
  const users=cache.users||[], branches=cache.branches||[];
  const u=id?users.find(x=>String(x.ID)===String(id)):null;
  openModal(u?'Edit User - '+esc(u.Username):'Tambah Akun User Baru',`
    <form id="userForm">
      <div class="formgrid">
        <div class="field"><label>Username *</label><input name="Username" required value="${esc(u?u.Username:'')}" placeholder="huruf kecil, contoh: admin3"></div>
        <div class="field"><label>Nama Lengkap *</label><input name="Nama" required value="${esc(u?u.Nama:'')}" placeholder="Contoh: Kasir Toko 2"></div>
        <div class="field"><label>Role *</label><select name="Role" id="userRoleSelect"><option value="ADMIN" ${!u||u.Role==='ADMIN'?'selected':''}>ADMIN (Akses 1 Cabang)</option><option value="OWNER" ${u&&u.Role==='OWNER'?'selected':''}>OWNER (Akses Penuh Semua Cabang)</option></select></div>
        <div class="field" id="userBranchWrap"><label>Cabang Tugas *</label><select name="CabangID" id="userBranchSelect">${branches.map(b=>`<option value="${esc(b.ID)}" ${u&&String(u.CabangID)===String(b.ID)?'selected':''}>${esc(b.Nama)} (${esc(b.Kode)})</option>`).join('')}</select></div>
        <div class="field"><label>${u?'Password Baru (kosongkan jika tidak ubah)':'Password * (min. 6 karakter)'}</label><input name="Password" type="password" ${u?'':'required'} minlength="6" placeholder="${u?'Kosongkan jika tetap':'Minimal 6 karakter'}"></div>
        <div class="field"><label>Status Aktif *</label><select name="Aktif"><option value="Ya" ${!u||u.Aktif==='Ya'?'selected':''}>Ya</option><option value="Tidak" ${u&&u.Aktif==='Tidak'?'selected':''}>Tidak</option></select></div>
      </div>
      <div class="formactions"><button type="button" class="btn" onclick="closeModal()">Batal</button><button type="submit" class="btn primary">Simpan User</button></div>
    </form>`);
  const syncRole=()=>{
    const isAdmin=$('userRoleSelect').value==='ADMIN';
    $('userBranchWrap').style.display=isAdmin?'flex':'none';
    $('userBranchSelect').required=isAdmin;
  };
  $('userRoleSelect').addEventListener('change',syncRole);
  syncRole();
  $('userForm').onsubmit=async e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(e.currentTarget).entries());
    if(u) d.ID=u.ID;
    try{
      const r=await call('saveUser',d);
      if(!r||!r.success) throw new Error(r&&r.message?r.message:'Gagal menyimpan user.');
      toast(r.message);
      closeModal();
      await renderAdminUsers();
    }catch(err){toast(err.message||String(err),false);}
  };
}

async function removeUserRecord(id, username){
  if(!confirm('Hapus akun user "'+username+'"?')) return;
  try{
    const r=await call('deleteUser',{id});
    if(!r||!r.success) throw new Error(r&&r.message?r.message:'Gagal menghapus user.');
    toast(r.message);
    await renderAdminUsers();
  }catch(err){toast(err.message||String(err),false);}
}

async function initAuth(){
  loadPublicBranding();
  if(!state.token){
    showLoginScreen('');
    return;
  }
  try{
    const r=await call('checkSession',{token:state.token});
    if(r && r.success && r.user){
      state.user=r.user;
      if(state.user.role!=='OWNER') state.branchId=state.user.cabangId||'CABANG_1';
      showAppScreen();
      await refresh();
      return;
    }
  }catch(e){}
  clearSession();
  showLoginScreen('');
}

$('modal').addEventListener('click',e=>{if(e.target===$('modal'))closeModal();});
initAuth();
