/* ========================= 进度导入 / 导出（兼容旧版 + v2 多题库） ========================= */
function exportProgress(){
  var cfg = CURRENT_BANK.config;
  var payload = {
    app: 'quiz-framework',
    formatVersion: 2,
    scope: 'single',
    bankId: cfg.id,
    storageKey: cfg.storageKey,
    exportedAt: new Date().toISOString(),
    state: S
  };
  var d = new Date();
  var name = 'quiz-progress-' + cfg.id + '-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate())
    + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + '.json';
  downloadJson(payload, name);
  toast('已导出：' + name);
}

function exportAllProgress(){
  var banks = {};
  getAllBanks().forEach(function(b){
    var st = (CURRENT_BANK && b.config.id === CURRENT_BANK.config.id) ? S : lsGet(b.config.storageKey);
    if(st && isPlainObj(st)) banks[b.config.id] = { storageKey: b.config.storageKey, state: st };
  });
  var payload = {
    app: 'quiz-framework',
    formatVersion: 2,
    scope: 'all',
    exportedAt: new Date().toISOString(),
    appMeta: APP_META,
    banks: banks
  };
  var d = new Date();
  var name = 'quiz-progress-all-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate())
    + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + '.json';
  downloadJson(payload, name);
  toast('已导出全部题库进度：' + name);
}

function applyImportedStateToBank(bank, rawState){
  var qm = {};
  bank.questions.forEach(function(q){ qm[q.id] = q; });
  var sanitized = sanitizeState(rawState, qm);
  sanitized.theme = APP_META.theme;
  lsSet(bank.config.storageKey, sanitized);
  if(CURRENT_BANK && CURRENT_BANK.config.id === bank.config.id){
    S = sanitized;
    PS = S.practice || null;
    MR = null;
    if(PS){
      PS.states = PS.states || {};
      PS.results = PS.results || {};
      PS.elapsedMs = PS.elapsedMs || 0;
      PS.lastTick = Date.now();
      VIEW = 'practice';
    }
  }
}

function parseProgressPayload(obj, activeBank){
  if(!isPlainObj(obj)) return { kind: 'invalid' };
  if(obj.app === 'quiz-framework' && obj.scope === 'all' && isPlainObj(obj.banks)){
    return { kind: 'all', banks: obj.banks };
  }
  if(obj.app === 'quiz-framework' && obj.scope === 'single' && isPlainObj(obj.state) && isPlainObj(obj.state.rec)){
    return { kind: 'single', bankId: obj.bankId || activeBank.config.id, state: obj.state };
  }
  // 兼容旧版 OS 单库备份
  if(obj.app === 'os-exam-quiz' && isPlainObj(obj.state) && isPlainObj(obj.state.rec)){
    return { kind: 'single', bankId: 'os', state: obj.state, legacy: true };
  }
  // 通用外壳 { state: { rec: {} } }
  if(isPlainObj(obj.state) && isPlainObj(obj.state.rec)){
    return { kind: 'single', bankId: activeBank.config.id, state: obj.state };
  }
  // 裸状态对象 { rec: {} }
  if(isPlainObj(obj.rec)){
    return { kind: 'single', bankId: activeBank.config.id, state: obj };
  }
  return { kind: 'invalid' };
}

function importProgressFile(file){
  var reader = new FileReader();
  reader.onload = function(){
    try{
      var obj = JSON.parse(reader.result);
      var parsed = parseProgressPayload(obj, CURRENT_BANK);
      if(parsed.kind === 'invalid') throw new Error('bad');

      if(parsed.kind === 'all'){
        var ids = Object.keys(parsed.banks);
        var matched = ids.filter(function(id){ return !!getBankById(id) && isPlainObj(parsed.banks[id]) && isPlainObj(parsed.banks[id].state); });
        if(!matched.length){ toast('备份中没有匹配当前可用题库的进度'); return; }
        if(!confirm('将覆盖以下 ' + matched.length + ' 个题库的本地进度：' + matched.join('、') + '\n确定继续吗？')) return;
        matched.forEach(function(id){
          applyImportedStateToBank(getBankById(id), parsed.banks[id].state);
        });
        applyTheme(); renderNav(); render();
        toast('已恢复 ' + matched.length + ' 个题库的进度');
        return;
      }

      var targetBank = getBankById(parsed.bankId) || CURRENT_BANK;
      var msg = targetBank.config.id === CURRENT_BANK.config.id
        ? ('导入将覆盖题库「' + targetBank.config.title + '」的当前进度，确定继续吗？')
        : ('该备份属于题库「' + targetBank.config.title + '」，导入将覆盖该题库的进度并切换过去，确定继续吗？');
      if(!confirm(msg)) return;

      applyImportedStateToBank(targetBank, parsed.state);
      if(targetBank.config.id !== CURRENT_BANK.config.id){
        switchBank(targetBank.config.id, { skipSavePrev: true });
      }else{
        applyTheme(); renderNav(); render();
      }
      toast(parsed.legacy ? '旧版 OS 进度导入成功' : '进度导入成功');
    }catch(e){
      toast('导入失败：文件格式不正确');
    }
  };
  reader.onerror = function(){ toast('读取文件失败'); };
  reader.readAsText(file, 'utf-8');
}
