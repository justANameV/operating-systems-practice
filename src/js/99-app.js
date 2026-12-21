/* ========================= 主渲染与启动入口 ========================= */
function render(){
  if(!CURRENT_BANK){
    $('#app').innerHTML = '<div class="card empty"><b>未加载任何题库</b>请点击顶部「题库」导入 JSON 题库文件。</div>';
    return;
  }
  if(VIEW === 'home') renderHome();
  else if(VIEW === 'practice') renderPractice();
  else if(VIEW === 'mock') renderMock();
  else if(VIEW === 'wrong') renderWrong();
  else if(VIEW === 'favs') renderFavs();
  else if(VIEW === 'stats') renderStats();
  else if(VIEW === 'banks') renderBanks();
}

function init(){
  var initId = resolveInitialBankId();
  if(initId){
    setActiveBankContext(getBankById(initId));
    S = loadState();
    applyBankBranding();
    // 上次是在练习页且练习未完成：打开页面直接回到练习现场继续
    if(S.practice && S.lastView === 'practice' && !S.practice.finished && Array.isArray(S.practice.list) && S.practice.list.length){
      PS = S.practice;
      PS.states = PS.states || {}; PS.results = PS.results || {};
      PS.elapsedMs = PS.elapsedMs || 0; PS.lastTick = Date.now();
      VIEW = 'practice';
    }
  }
  applyTheme();

  if($('#brandHome')) $('#brandHome').onclick = function(){ go('home'); };
  $$('#nav [data-view]').forEach(function(b){
    b.onclick = function(){ go(b.dataset.view); };
  });
  $('#themeBtn').onclick = function(){
    APP_META.theme = APP_META.theme === 'dark' ? 'light' : 'dark';
    saveAppMeta();
    if(CURRENT_BANK) save();
    applyTheme();
  };
  $('#exportBtn').onclick = exportProgress;
  $('#importBtn').onclick = function(){ $('#importFile').click(); };
  $('#importFile').onchange = function(){
    var f = this.files && this.files[0];
    if(f) importProgressFile(f);
    this.value = '';
  };

  // 全局事件委托（捕获阶段）：点击题目/选项配图打开放大预览，避免触发选项作答
  $('#app').addEventListener('click', function(ev){
    var target = ev.target;
    if(target && target.tagName === 'IMG' && target.dataset && target.dataset.zoom){
      ev.stopPropagation();
      ev.preventDefault();
      openLightbox(target.getAttribute('src'), target.getAttribute('alt'));
    }
  }, true);
  var lb = $('#imgLightbox'), lbClose = $('#imgLightboxClose');
  if(lb){
    lb.addEventListener('click', function(ev){
      if(ev.target === lb) closeLightbox();
    });
  }
  if(lbClose) lbClose.onclick = closeLightbox;
  document.addEventListener('keydown', function(ev){
    if(ev.key === 'Escape') closeLightbox();
  });

  window.addEventListener('hashchange', function(){
    var hid = readHashBankId();
    if(hid && BANK_MAP[hid] && (!CURRENT_BANK || CURRENT_BANK.config.id !== hid)){
      switchBank(hid, { noScroll: false });
    }
  });

  // 考试计时器（全局每秒刷新当前激活题库）
  setInterval(function(){
    var ex = S && S.exam;
    if(!ex || ex.submitted || ex.durationSec <= 0) return;
    var left = Math.max(0, Math.floor((ex.endsAt - Date.now()) / 1000));
    var el = $('#examTimer');
    if(el){ el.textContent = fmtClock(left); el.classList.toggle('warn', left < 300); }
    if(left <= 0) submitExam(true);
  }, 1000);

  renderNav();
  render();

  // 异步加载浏览器 IndexedDB 中保存的自定义题库（不阻塞内置题库首屏渲染）
  loadCustomBanks();
}

init();
