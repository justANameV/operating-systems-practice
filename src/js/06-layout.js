/* ========================= 品牌 / 主题 / 导航 / 练习计时 ========================= */
function applyBankAccent(){
  var root = document.documentElement;
  var th = CURRENT_BANK && CURRENT_BANK.config && CURRENT_BANK.config.theme;
  var dark = APP_META.theme === 'dark';
  var a1 = th ? (dark ? th.accentDark : th.accent) : '';
  var a2 = th ? (dark ? th.accent2Dark : th.accent2) : '';
  if(a1 && /^#[0-9a-fA-F]{3,8}$/.test(a1)) root.style.setProperty('--accent', a1);
  else root.style.removeProperty('--accent');
  if(a2 && /^#[0-9a-fA-F]{3,8}$/.test(a2)) root.style.setProperty('--accent2', a2);
  else root.style.removeProperty('--accent2');
}

function applyBankBranding(){
  if(!CURRENT_BANK) return;
  var cfg = CURRENT_BANK.config;
  var meta = CURRENT_BANK.meta;
  document.title = cfg.title;
  var logoEl = $('#brandLogo');
  if(logoEl) logoEl.textContent = cfg.logo || 'Q';
  var titleEl = $('#brandTitle');
  if(titleEl) titleEl.textContent = cfg.title;
  var subEl = $('#brandSub');
  if(subEl){
    var parts = [meta.total + ' 题', meta.answered + ' 题带答案'];
    if(meta.pending > 0) parts.push(meta.pending + ' 题待批改');
    if(meta.images > 0) parts.push(meta.images + ' 张配图');
    subEl.textContent = parts.join(' · ');
  }
  applyBankAccent();
}

function applyTheme(){
  var dark = APP_META.theme === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  var btn = $('#themeBtn');
  if(btn) btn.textContent = dark ? '浅色' : '深色';
  applyBankAccent();
}

function renderNav(){
  $$('#nav [data-view]').forEach(function(b){
    var v = b.dataset.view;
    b.classList.toggle('active', v === VIEW || (VIEW === 'examResult' && v === 'mock'));
    if(v === 'wrong'){
      var n = pendingWrongCount();
      b.innerHTML = '错题本' + (n ? ' <span class="nav-badge">' + n + '</span>' : '');
    }
  });
}

function go(view){
  S.lastView = view;
  if(VIEW === 'practice' && view !== 'practice' && PS && PS.finished) PS = null;
  if(view === 'practice' && PS && !PS.finished){ savePractice(); }
  if(view === 'practice' && !PS && S.practice){
    PS = S.practice;
    PS.states = PS.states || {};
    PS.results = PS.results || {};
    PS.elapsedMs = PS.elapsedMs || 0;
    PS.lastTick = Date.now();
  }
  VIEW = view;
  if(view !== 'practice') save();
  if(view !== 'mock') MR = null;
  renderNav(); render(); window.scrollTo(0, 0);
}

function practiceTick(){
  if(PS && PS.lastTick){
    var now = Date.now();
    PS.elapsedMs = (PS.elapsedMs || 0) + Math.max(0, now - PS.lastTick);
    PS.lastTick = now;
  }
}
function savePractice(){
  if(PS && !PS.finished){ practiceTick(); S.practice = PS; }
  else S.practice = null;
  save();
}
function practiceElapsedSec(){
  if(!PS) return 0;
  var ms = PS.elapsedMs || 0;
  if(!PS.finished && PS.lastTick) ms += Math.max(0, Date.now() - PS.lastTick);
  return Math.round(ms / 1000);
}
function openNewPracticeSetup(){
  PS = null; MR = null; VIEW = 'practice'; S.lastView = 'practice'; save();
  renderNav(); render(); window.scrollTo(0, 0);
}
