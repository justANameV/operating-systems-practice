/* ========================= 题库注册表与切换 ========================= */
var BUILTIN_BANKS = (function(){
  var el = document.getElementById('banks-data');
  if(!el) return [];
  try{
    var arr = JSON.parse(el.textContent || '[]');
    if(!Array.isArray(arr)) arr = [arr];
    return arr.map(function(b){ return normalizeBank(b); }).filter(Boolean);
  }catch(e){
    return [];
  }
})();

var CUSTOM_BANKS = [];
var BANK_MAP = {};
var BUILTIN_MAP = {};
BUILTIN_BANKS.forEach(function(b){
  BUILTIN_MAP[b.config.id] = 1;
  BANK_MAP[b.config.id] = b;
});

function loadAppMeta(){
  var m = lsGet(APP_META_KEY);
  var theme = (m && (m.theme === 'dark' || m.theme === 'light')) ? m.theme : null;
  if(!theme){
    // 兼容旧版：首次升级继承操作系统题库保存的主题
    var oldOs = lsGet('os_quiz_state_v1');
    if(oldOs && (oldOs.theme === 'dark' || oldOs.theme === 'light')) theme = oldOs.theme;
  }
  return {
    v: 1,
    activeBankId: (m && typeof m.activeBankId === 'string') ? m.activeBankId : '',
    theme: theme || 'light'
  };
}
function saveAppMeta(){
  lsSet(APP_META_KEY, APP_META);
}

var APP_META = loadAppMeta();

// 当前激活题库上下文（每次 switchBank 整体刷新）
var CURRENT_BANK = null;
var RAW = null;
var QS = [];
var QM = {};
var GROUPS = [];
var ASGS = [];
var ASSETS = {};
var SUBJ_TYPES = {};
var TYPE_ORDER = [];
var TYPE_CLASS = {};
var MOCK_CFG = DEFAULT_MOCK;
var KEY = 'os_quiz_state_v1';

function getAllBanks(){
  return BUILTIN_BANKS.concat(CUSTOM_BANKS);
}
function isBuiltinBank(id){ return !!BUILTIN_MAP[id]; }
function getBankById(id){ return BANK_MAP[id] || null; }

function readHashBankId(){
  try{
    var h = location.hash || '';
    var m = h.match(/(?:^#|&)bank=([a-z0-9_-]+)/i);
    return m ? m[1] : '';
  }catch(e){
    return '';
  }
}
function writeHashBankId(id){
  try{
    if(typeof history !== 'undefined' && history.replaceState){
      history.replaceState(null, '', '#bank=' + encodeURIComponent(id));
    }
  }catch(e){}
}
function resolveInitialBankId(){
  var fromHash = readHashBankId();
  if(fromHash && BANK_MAP[fromHash]) return fromHash;
  if(APP_META.activeBankId && BANK_MAP[APP_META.activeBankId]) return APP_META.activeBankId;
  return BUILTIN_BANKS.length ? BUILTIN_BANKS[0].config.id : '';
}

function setActiveBankContext(bank){
  CURRENT_BANK = bank;
  RAW = bank;
  QS = bank.questions || [];
  QM = {};
  QS.forEach(function(q){ QM[q.id] = q; });
  GROUPS = bank.groups || [];
  ASGS = bank.assignments || [];
  ASSETS = bank.assets || {};
  var cfg = bank.config;
  TYPE_ORDER = cfg.types.order.slice();
  TYPE_CLASS = Object.assign({}, cfg.types.classes);
  SUBJ_TYPES = {};
  cfg.types.subjective.forEach(function(t){ SUBJ_TYPES[t] = 1; });
  MOCK_CFG = cfg.mock;
  KEY = cfg.storageKey;
}

function switchBank(bankId, opts){
  var o = isPlainObj(opts) ? opts : {};
  var target = getBankById(bankId);
  if(!target){ toast('未找到题库：' + bankId); return false; }

  // 切换前保存原题库进度
  if(CURRENT_BANK && !o.skipSavePrev){
    if(PS && !PS.finished) savePractice();
    else save();
  }

  setActiveBankContext(target);
  APP_META.activeBankId = bankId;
  saveAppMeta();
  writeHashBankId(bankId);

  S = loadState();
  PS = null; MR = null; WTab = 'pending';
  PF = defaultPF();

  if(o.keepView){
    VIEW = o.keepView;
  }else if(S.practice && S.lastView === 'practice' && !S.practice.finished && Array.isArray(S.practice.list) && S.practice.list.length){
    PS = S.practice;
    PS.states = PS.states || {}; PS.results = PS.results || {};
    PS.elapsedMs = PS.elapsedMs || 0; PS.lastTick = Date.now();
    VIEW = 'practice';
  }else{
    VIEW = 'home';
  }

  applyBankBranding();
  applyTheme();
  renderNav();
  render();
  if(!o.noScroll) window.scrollTo(0, 0);
  return true;
}

function loadCustomBanks(){
  return BankStore.list().then(function(items){
    CUSTOM_BANKS = [];
    // 清理旧自定义引用，保留内置
    Object.keys(BANK_MAP).forEach(function(id){ if(!BUILTIN_MAP[id]) delete BANK_MAP[id]; });
    items.forEach(function(raw){
      var b = normalizeBank(raw);
      if(!b || BUILTIN_MAP[b.config.id]) return;
      var v = validateBank(b);
      if(!v.ok) return;
      CUSTOM_BANKS.push(b);
      BANK_MAP[b.config.id] = b;
    });

    // 若 URL hash 或记忆的 activeBankId 指向自定义库，加载完毕后自动切过去
    var want = readHashBankId() || APP_META.activeBankId;
    if(want && !BUILTIN_MAP[want] && BANK_MAP[want] && (!CURRENT_BANK || CURRENT_BANK.config.id !== want)){
      switchBank(want, { skipSavePrev: false, noScroll: true });
    }else if(VIEW === 'home' || VIEW === 'banks'){
      render();
    }
  });
}

function installCustomBank(rawObj){
  var b = normalizeBank(rawObj);
  if(!b) return Promise.resolve({ ok: false, errors: ['文件内容不是有效的 JSON 对象'] });
  var v = validateBank(b);
  if(!v.ok) return Promise.resolve(v);
  if(BUILTIN_MAP[b.config.id]){
    return Promise.resolve({
      ok: false,
      errors: ['题库 ID「' + b.config.id + '」与内置题库冲突，请修改 config.id 后再导入']
    });
  }
  return BankStore.put(b).then(function(persisted){
    var idx = -1;
    for(var i = 0; i < CUSTOM_BANKS.length; i++){
      if(CUSTOM_BANKS[i].config.id === b.config.id){ idx = i; break; }
    }
    if(idx >= 0) CUSTOM_BANKS[idx] = b; else CUSTOM_BANKS.push(b);
    BANK_MAP[b.config.id] = b;
    if(CURRENT_BANK && CURRENT_BANK.config.id === b.config.id){
      setActiveBankContext(b);
      S = loadState();
      PS = null; MR = null;
      applyBankBranding();
    }
    return { ok: true, bank: b, warnings: v.warnings, stats: v.stats, persisted: persisted };
  });
}

function removeCustomBank(id, removeProgress){
  if(BUILTIN_MAP[id]) return Promise.resolve(false);
  var target = getBankById(id);
  return BankStore.remove(id).then(function(){
    CUSTOM_BANKS = CUSTOM_BANKS.filter(function(b){ return b.config.id !== id; });
    delete BANK_MAP[id];
    if(removeProgress && target){
      lsRemove(target.config.storageKey);
    }
    if(CURRENT_BANK && CURRENT_BANK.config.id === id && BUILTIN_BANKS.length){
      switchBank(BUILTIN_BANKS[0].config.id, { skipSavePrev: true, keepView: 'banks' });
    }
    return true;
  });
}

function getBankTemplateBundle(){
  return {
    format: 'quiz-bank-bundle',
    schemaVersion: 1,
    config: {
      schemaVersion: 1,
      id: 'my-course',
      title: '我的课程 · 刷题题库',
      shortName: '我的课程',
      logo: 'MC',
      theme: { accent: '#0f766e', accent2: '#0d9488', accentDark: '#2dd4bf', accent2Dark: '#5eead4' },
      description: '共 {total} 题，其中 {answered} 题带参考答案。',
      labels: { group: '章节', assignment: '练习集', pendingHint: '含暂无参考答案的题' },
      tips: { title: '备考提示', subtitle: '可选', items: ['这里填写纯文本备考提示，留空或删除整个 tips 字段则不显示。'] },
      types: clone(DEFAULT_TYPES),
      mock: {
        enabled: true,
        minutes: 60,
        recentAvoidCount: 2,
        recentWeight: 0.25,
        historyLimit: 50,
        setupHistoryLimit: 8,
        statsHistoryLimit: 10,
        sections: [
          { id: 'single', label: '单选题（自动判分）', match: { types: ['单选题'] }, mode: 'auto', count: 10, points: 5 },
          { id: 'judge', label: '判断题（自动判分）', match: { types: ['判断题'] }, mode: 'auto', count: 5, points: 4 },
          { id: 'subj', label: '简答题（交卷后自评）', match: { subjective: true }, mode: 'self', count: 3, points: 10, passScore: 6 }
        ]
      }
    },
    groups: ['第1章 示例章节'],
    assignments: [],
    questions: [
      {
        id: 'MC-001',
        group: '第1章 示例章节',
        type: '单选题',
        stem: '示例单选题题干（可内嵌图片：![说明](asset:fig1.png)）',
        options: [
          { key: 'A', text: '选项A' },
          { key: 'B', text: '选项B' },
          { key: 'C', text: '选项C' },
          { key: 'D', text: '选项D' }
        ],
        hasAnswer: true,
        answerRaw: 'A:选项A;',
        answer: { keys: ['A'], texts: ['选项A'] },
        analysis: '这里写解析（可选）。',
        kp: ['示例知识点']
      },
      {
        id: 'MC-002',
        group: '第1章 示例章节',
        type: '判断题',
        stem: '示例判断题题干。',
        options: [{ key: 'A', text: '对' }, { key: 'B', text: '错' }],
        hasAnswer: true,
        answerRaw: '对',
        answer: { value: '对' },
        analysis: '',
        kp: []
      }
    ],
    assets: {}
  };
}
