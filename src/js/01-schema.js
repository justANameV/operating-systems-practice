/* ========================= 题库 Schema 与校验 ========================= */
var BANK_ID_RE = /^[a-z0-9][a-z0-9_-]{0,48}$/i;
var SAFE_IMG_DATA_RE = /^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=\s]+$/i;
var IMG_MD_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

var DEFAULT_TYPES = {
  order: ['单选题', '多选题', '判断题', '填空题', '简答题', '算法设计题', '论述题'],
  subjective: ['简答题', '算法设计题', '论述题'],
  classes: {
    '单选题': 'b-single',
    '多选题': 'b-multi',
    '判断题': 'b-judge',
    '填空题': 'b-fill',
    '简答题': 'b-short',
    '算法设计题': 'b-algo',
    '论述题': 'b-essay'
  }
};

var DEFAULT_MOCK = {
  enabled: true,
  minutes: 120,
  recentAvoidCount: 2,
  recentWeight: 0.25,
  historyLimit: 50,
  setupHistoryLimit: 8,
  statsHistoryLimit: 10,
  sections: [
    { id: 'single', label: '单选题（自动判分）', match: { types: ['单选题'] }, mode: 'auto', count: 20, points: 2 },
    { id: 'judge', label: '判断题（自动判分）', match: { types: ['判断题'] }, mode: 'auto', count: 5, points: 2 },
    { id: 'subj', label: '主观题（交卷后自评）', match: { subjective: true }, mode: 'self', count: 5, points: 10, passScore: 6 }
  ]
};

function isValidBankId(id){
  return typeof id === 'string' && BANK_ID_RE.test(id);
}
function isSafeImageDataUrl(url){
  return typeof url === 'string' && SAFE_IMG_DATA_RE.test(url.trim());
}
function defaultBankConfig(overrides){
  var o = isPlainObj(overrides) ? overrides : {};
  var id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : 'custom';
  var title = typeof o.title === 'string' && o.title.trim() ? o.title.trim() : id;
  var types = isPlainObj(o.types) ? o.types : {};
  var order = Array.isArray(types.order) && types.order.length ? types.order.slice() : DEFAULT_TYPES.order.slice();
  var subjective = Array.isArray(types.subjective) ? types.subjective.slice() : DEFAULT_TYPES.subjective.slice();
  var classes = Object.assign({}, DEFAULT_TYPES.classes, isPlainObj(types.classes) ? types.classes : {});
  var labels = Object.assign({ group: '章节组', assignment: '作业', pendingHint: '含待批改 / 暂无参考答案的题' }, isPlainObj(o.labels) ? o.labels : {});
  var mockIn = isPlainObj(o.mock) ? o.mock : {};
  var mock = {
    enabled: mockIn.enabled !== false,
    minutes: (typeof mockIn.minutes === 'number' && mockIn.minutes >= 0) ? mockIn.minutes : DEFAULT_MOCK.minutes,
    recentAvoidCount: (typeof mockIn.recentAvoidCount === 'number' && mockIn.recentAvoidCount >= 0) ? Math.floor(mockIn.recentAvoidCount) : DEFAULT_MOCK.recentAvoidCount,
    recentWeight: (typeof mockIn.recentWeight === 'number' && mockIn.recentWeight > 0 && mockIn.recentWeight <= 1) ? mockIn.recentWeight : DEFAULT_MOCK.recentWeight,
    historyLimit: (typeof mockIn.historyLimit === 'number' && mockIn.historyLimit > 0) ? Math.floor(mockIn.historyLimit) : DEFAULT_MOCK.historyLimit,
    setupHistoryLimit: (typeof mockIn.setupHistoryLimit === 'number' && mockIn.setupHistoryLimit > 0) ? Math.floor(mockIn.setupHistoryLimit) : DEFAULT_MOCK.setupHistoryLimit,
    statsHistoryLimit: (typeof mockIn.statsHistoryLimit === 'number' && mockIn.statsHistoryLimit > 0) ? Math.floor(mockIn.statsHistoryLimit) : DEFAULT_MOCK.statsHistoryLimit,
    sections: Array.isArray(mockIn.sections) ? mockIn.sections.map(function(sec, idx){
      var s = isPlainObj(sec) ? sec : {};
      var pts = (typeof s.points === 'number' && s.points > 0) ? s.points : 1;
      var mode = s.mode === 'self' ? 'self' : 'auto';
      return {
        id: typeof s.id === 'string' && s.id ? s.id : ('sec' + (idx + 1)),
        label: typeof s.label === 'string' && s.label ? s.label : ('部分 ' + (idx + 1)),
        match: isPlainObj(s.match) ? clone(s.match) : {},
        mode: mode,
        count: (typeof s.count === 'number' && s.count > 0) ? Math.floor(s.count) : 0,
        points: pts,
        passScore: (typeof s.passScore === 'number' && s.passScore >= 0) ? s.passScore : Math.ceil(pts * 0.6)
      };
    }).filter(function(s){ return s.count > 0; }) : clone(DEFAULT_MOCK.sections)
  };
  var theme = isPlainObj(o.theme) ? {
    accent: typeof o.theme.accent === 'string' ? o.theme.accent.trim() : '',
    accent2: typeof o.theme.accent2 === 'string' ? o.theme.accent2.trim() : '',
    accentDark: typeof o.theme.accentDark === 'string' ? o.theme.accentDark.trim() : '',
    accent2Dark: typeof o.theme.accent2Dark === 'string' ? o.theme.accent2Dark.trim() : ''
  } : null;
  var tips = (isPlainObj(o.tips) && Array.isArray(o.tips.items) && o.tips.items.length) ? {
    title: typeof o.tips.title === 'string' ? o.tips.title : '备考提示',
    subtitle: typeof o.tips.subtitle === 'string' ? o.tips.subtitle : '',
    items: o.tips.items.map(function(x){ return String(x == null ? '' : x); }).filter(Boolean)
  } : null;

  return {
    schemaVersion: 1,
    id: id,
    title: title,
    shortName: typeof o.shortName === 'string' && o.shortName.trim() ? o.shortName.trim() : title.slice(0, 8),
    logo: typeof o.logo === 'string' && o.logo.trim() ? o.logo.trim().slice(0, 3) : title.slice(0, 2).toUpperCase(),
    storageKey: typeof o.storageKey === 'string' && o.storageKey.trim() ? o.storageKey.trim() : ('quiz_state_' + id + '_v1'),
    legacyApps: Array.isArray(o.legacyApps) ? o.legacyApps.filter(function(x){ return typeof x === 'string'; }) : [],
    theme: theme,
    description: typeof o.description === 'string' ? o.description : '共 {total} 题，其中 {answered} 题带参考答案。',
    labels: labels,
    tips: tips,
    types: { order: order, subjective: subjective, classes: classes },
    mock: mock
  };
}

function normalizeQuestion(raw, fallbackGroup){
  if(!isPlainObj(raw)) return null;
  var qtype = typeof raw.type === 'string' ? raw.type.trim() : '';
  var hasAnswer = typeof raw.hasAnswer === 'boolean' ? raw.hasAnswer : (raw.answer != null);
  var opts = Array.isArray(raw.options) ? raw.options.filter(isPlainObj).map(function(o){
    return { key: String(o.key == null ? '' : o.key).trim(), text: String(o.text == null ? '' : o.text) };
  }) : [];
  if(qtype === '判断题' && opts.length === 0){
    opts = [{ key: 'A', text: '对' }, { key: 'B', text: '错' }];
  }
  var kp = Array.isArray(raw.kp) ? raw.kp.map(function(x){ return String(x).trim(); }).filter(Boolean) : [];
  var answer = hasAnswer ? (raw.answer != null ? clone(raw.answer) : null) : null;
  if(hasAnswer && answer == null) hasAnswer = false;
  var answerRaw = hasAnswer ? String(raw.answerRaw != null ? raw.answerRaw : (answer && typeof answer.text === 'string' ? answer.text : '')) : '';
  return {
    id: String(raw.id == null ? '' : raw.id).trim(),
    asg: String(raw.asg == null ? '' : raw.asg).trim(),
    asgName: String(raw.asgName == null ? '' : raw.asgName).trim(),
    group: String(raw.group || fallbackGroup || '默认分组').trim(),
    chapters: String(raw.chapters == null ? '' : raw.chapters),
    type: qtype,
    stem: String(raw.stem == null ? '' : raw.stem),
    options: opts,
    hasAnswer: hasAnswer,
    answerRaw: answerRaw,
    answer: answer,
    myAnswerRaw: String(raw.myAnswerRaw == null ? '' : raw.myAnswerRaw),
    analysis: String(raw.analysis == null ? '' : raw.analysis),
    kp: kp
  };
}

function normalizeBank(raw, opts){
  var o = isPlainObj(opts) ? opts : {};
  if(!isPlainObj(raw)) return null;
  var rawCfg = isPlainObj(raw.config) ? clone(raw.config) : {};
  var rawMeta = isPlainObj(raw.meta) ? raw.meta : {};
  if(!rawCfg.id && typeof raw.id === 'string') rawCfg.id = raw.id;
  if(!rawCfg.id && o.defaultId) rawCfg.id = o.defaultId;
  if(!rawCfg.title && typeof rawMeta.title === 'string') rawCfg.title = rawMeta.title;
  if(!rawCfg.title && typeof raw.title === 'string') rawCfg.title = raw.title;
  var config = defaultBankConfig(rawCfg);

  var rawQs = Array.isArray(raw.questions) ? raw.questions : [];
  var questions = rawQs.map(function(q){ return normalizeQuestion(q, '默认分组'); }).filter(Boolean);

  var groups = [];
  if(Array.isArray(raw.groups) && raw.groups.length){
    raw.groups.forEach(function(g){
      var gs = String(g || '').trim();
      if(gs && groups.indexOf(gs) < 0) groups.push(gs);
    });
  }
  questions.forEach(function(q){
    if(q.group && groups.indexOf(q.group) < 0) groups.push(q.group);
  });

  var assignments = Array.isArray(raw.assignments) ? raw.assignments.filter(isPlainObj).map(function(a){
    return {
      id: String(a.id == null ? '' : a.id).trim(),
      name: String(a.name == null ? '' : a.name).trim(),
      group: String(a.group == null ? '' : a.group).trim(),
      chapters: String(a.chapters == null ? '' : a.chapters),
      primaryChapter: String(a.primaryChapter == null ? '' : a.primaryChapter),
      status: String(a.status == null ? '' : a.status),
      teacherFocus: String(a.teacherFocus == null ? '' : a.teacherFocus)
    };
  }).filter(function(a){ return !!a.id; }) : [];

  var assets = {};
  if(isPlainObj(raw.assets)){
    Object.keys(raw.assets).forEach(function(k){
      if(typeof raw.assets[k] === 'string' && isSafeImageDataUrl(raw.assets[k])){
        assets[k] = raw.assets[k];
      }
    });
  }

  var answered = questions.filter(function(q){ return q.hasAnswer; }).length;
  var pending = questions.length - answered;
  var meta = {
    title: config.title,
    source: typeof rawMeta.source === 'string' ? rawMeta.source : (o.sourceName || config.id),
    total: questions.length,
    answered: answered,
    pending: pending,
    images: Object.keys(assets).length
  };

  return {
    format: 'quiz-bank-bundle',
    schemaVersion: 1,
    config: config,
    meta: meta,
    groups: groups,
    assignments: assignments,
    questions: questions,
    assets: assets
  };
}

function validateBank(bundle){
  var errors = [];
  var warnings = [];
  if(!isPlainObj(bundle) || !isPlainObj(bundle.config)){
    return { ok: false, errors: ['题库结构无效：缺少 config 对象'], warnings: [], stats: null };
  }
  var cfg = bundle.config;
  if(!isValidBankId(cfg.id)){
    errors.push('config.id 不合法：仅支持字母、数字、下划线与连字符（1-49 位）');
  }
  if(!cfg.title || typeof cfg.title !== 'string'){
    errors.push('config.title 不能为空');
  }
  var qs = Array.isArray(bundle.questions) ? bundle.questions : [];
  if(!qs.length){
    errors.push('questions 不能为空');
  }

  var knownTypes = {};
  (cfg.types && Array.isArray(cfg.types.order) ? cfg.types.order : []).forEach(function(t){ knownTypes[t] = 1; });
  var assets = isPlainObj(bundle.assets) ? bundle.assets : {};
  var seenIds = {};
  var missingAssets = {};
  var typeCounts = {};

  qs.forEach(function(q, idx){
    var label = q && q.id ? q.id : ('第 ' + (idx + 1) + ' 题');
    if(!q || !q.id){
      errors.push(label + ' 缺少 id');
      return;
    }
    if(seenIds[q.id]) errors.push('存在重复题号: ' + q.id);
    seenIds[q.id] = 1;

    if(!q.type || !knownTypes[q.type]){
      errors.push(q.id + ' 存在未配置的题型: ' + (q.type || '(空)'));
    }else{
      typeCounts[q.type] = (typeCounts[q.type] || 0) + 1;
    }
    if(!q.stem || !String(q.stem).trim()){
      errors.push(q.id + ' 缺少题干 stem');
    }

    if(q.type === '单选题' || q.type === '多选题' || q.type === '判断题'){
      if(!Array.isArray(q.options) || q.options.length < 2){
        errors.push(q.id + ' 选项数量不足 2');
      }else if(q.hasAnswer){
        var optKeys = {};
        q.options.forEach(function(o){ optKeys[o.key] = 1; });
        if(q.type === '单选题' || q.type === '多选题'){
          var ak = q.answer && Array.isArray(q.answer.keys) ? q.answer.keys : [];
          if(!ak.length || !ak.every(function(k){ return !!optKeys[k]; })){
            errors.push(q.id + ' 答案键不在选项中');
          }
          if(q.type === '单选题' && ak.length !== 1){
            errors.push(q.id + ' 单选题答案键数必须为 1');
          }
          if(q.type === '多选题' && ak.length < 2){
            errors.push(q.id + ' 多选题答案键数必须 ≥ 2');
          }
        }else if(q.type === '判断题'){
          var val = q.answer && q.answer.value;
          if(val !== '对' && val !== '错'){
            errors.push(q.id + ' 判断题答案必须为“对”或“错”');
          }
        }
      }
    }else if(q.type === '填空题' && q.hasAnswer){
      var blanks = q.answer && Array.isArray(q.answer.blanks) ? q.answer.blanks : [];
      if(!blanks.length || blanks.some(function(b){ return !b || !Array.isArray(b.alts) || !b.alts.length; })){
        errors.push(q.id + ' 填空题答案 blanks 异常');
      }
    }

    // 检查 asset: 图片引用
    var fields = [q.stem, q.answerRaw, q.myAnswerRaw, q.analysis];
    (q.options || []).forEach(function(o){ fields.push(o.text); });
    fields.forEach(function(txt){
      if(!txt || String(txt).indexOf('![') < 0) return;
      String(txt).replace(IMG_MD_RE, function(_, __, target){
        if(target && target.indexOf('asset:') === 0){
          var key = target.slice(6);
          if(!assets[key]) missingAssets[key] = q.id;
        }
        return '';
      });
    });
  });

  Object.keys(missingAssets).forEach(function(k){
    warnings.push('图片资源缺失: ' + k + '（被 ' + missingAssets[k] + ' 引用）');
  });

  var answered = qs.filter(function(q){ return q && q.hasAnswer; }).length;
  return {
    ok: errors.length === 0,
    errors: errors,
    warnings: warnings,
    stats: {
      total: qs.length,
      answered: answered,
      pending: qs.length - answered,
      groups: Array.isArray(bundle.groups) ? bundle.groups.length : 0,
      images: Object.keys(assets).length,
      types: typeCounts
    }
  };
}

function sectionMatches(sec, q, subjSet){
  if(!q || !q.hasAnswer) return false;
  var m = sec.match || {};
  if(Array.isArray(m.types) && m.types.length){
    return m.types.indexOf(q.type) >= 0;
  }
  if(m.subjective){
    return !!subjSet[q.type];
  }
  return false;
}

function computeMockMeta(mockCfg, questions, subjSet){
  var sections = (mockCfg && Array.isArray(mockCfg.sections)) ? mockCfg.sections : [];
  var totalPoints = 0, objPoints = 0, subjPoints = 0, totalReq = 0, totalAvail = 0;
  var rows = sections.map(function(sec){
    var pool = (questions || []).filter(function(q){ return sectionMatches(sec, q, subjSet); });
    var req = sec.count || 0;
    var actual = Math.min(req, pool.length);
    var maxSub = req * (sec.points || 0);
    totalPoints += maxSub;
    if(sec.mode === 'self') subjPoints += maxSub; else objPoints += maxSub;
    totalReq += req;
    totalAvail += actual;
    return {
      section: sec,
      poolIds: pool.map(function(q){ return q.id; }),
      available: pool.length,
      drawCount: actual,
      shortage: pool.length < req,
      maxPoints: maxSub
    };
  });
  return {
    enabled: !!(mockCfg && mockCfg.enabled && rows.length && totalAvail > 0),
    rows: rows,
    totalPoints: totalPoints,
    objPoints: objPoints,
    subjPoints: subjPoints,
    totalReq: totalReq,
    totalAvail: totalAvail
  };
}
