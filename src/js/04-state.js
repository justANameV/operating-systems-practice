/* ========================= 单题库运行状态与判分 ========================= */
function defaultState(){
  return {
    v: 1,
    theme: APP_META ? APP_META.theme : 'light',
    rec: {},
    wrong: {},
    favs: [],
    mockHistory: [],
    recentMocks: [],
    exam: null,
    practice: null,
    prefs: { timer: true }
  };
}
function defaultPF(){
  return { group: '', asg: '', type: '', kp: '', scope: 'all', includeNoAns: true, order: 'seq' };
}

function sanitizeState(raw, qmap){
  var base = defaultState();
  if(!isPlainObj(raw)) return base;
  var st = Object.assign(base, raw);
  st.prefs = Object.assign({ timer: true }, isPlainObj(st.prefs) ? st.prefs : {});
  st.theme = (st.theme === 'dark' || st.theme === 'light') ? st.theme : base.theme;
  if(!Array.isArray(st.favs)) st.favs = [];
  if(!Array.isArray(st.mockHistory)) st.mockHistory = [];
  if(!Array.isArray(st.recentMocks)) st.recentMocks = [];
  if(!isPlainObj(st.rec)) st.rec = {};
  if(!isPlainObj(st.wrong)) st.wrong = {};

  if(!isPlainObj(st.practice) || !Array.isArray(st.practice.list) || !st.practice.list.length){
    st.practice = null;
  }else if(qmap){
    var filtered = st.practice.list.filter(function(id){ return !!qmap[id]; });
    if(!filtered.length){
      st.practice = null;
    }else{
      st.practice.list = filtered;
      st.practice.idx = Math.max(0, Math.min(filtered.length - 1, st.practice.idx || 0));
      st.practice.states = isPlainObj(st.practice.states) ? st.practice.states : {};
      st.practice.results = isPlainObj(st.practice.results) ? st.practice.results : {};
      st.practice.elapsedMs = typeof st.practice.elapsedMs === 'number' ? st.practice.elapsedMs : 0;
    }
  }

  if(!isPlainObj(st.exam) || !Array.isArray(st.exam.qids) || !st.exam.qids.length){
    st.exam = null;
  }else{
    st.exam.answers = isPlainObj(st.exam.answers) ? st.exam.answers : {};
    st.exam.flags = Array.isArray(st.exam.flags) ? st.exam.flags : [];
    st.exam.subScores = isPlainObj(st.exam.subScores) ? st.exam.subScores : {};
    st.exam.results = isPlainObj(st.exam.results) ? st.exam.results : {};
    st.exam.idx = Math.max(0, Math.min(st.exam.qids.length - 1, st.exam.idx || 0));
  }
  return st;
}

function loadStateForKey(storageKey, qmap){
  var raw = lsGet(storageKey);
  return sanitizeState(raw, qmap);
}
function loadState(){
  return loadStateForKey(KEY, QM);
}
function save(){
  S.theme = APP_META.theme;
  if(!lsSet(KEY, S)){
    toast('保存失败：浏览器存储不可用或空间不足');
  }
}

var S = defaultState();
var VIEW = 'home';
var PS = null;   // 当前练习会话（未完成时与 S.practice 同引用）
var MR = null;   // 模拟考成绩回顾
var WTab = 'pending';
var PF = defaultPF();

function recOf(id){
  if(!S.rec[id]) S.rec[id] = { seen: 0, correct: 0, wrong: 0, last: null, at: 0 };
  return S.rec[id];
}
function grade(id, ok){
  var r = recOf(id);
  r.seen++; r.at = Date.now();
  if(ok){
    r.correct++; r.last = 'correct';
    if(S.wrong[id]) S.wrong[id].corrected = true;
  }else{
    r.wrong++; r.last = 'wrong';
    var w = S.wrong[id] || (S.wrong[id] = { count: 0, corrected: false, at: 0 });
    w.count++; w.corrected = false; w.at = Date.now();
  }
  save();
}
function snap(id){
  return {
    rec: S.rec[id] ? clone(S.rec[id]) : null,
    wrong: S.wrong[id] ? clone(S.wrong[id]) : null
  };
}
function restore(id, sn){
  if(!sn) return;
  if(sn.rec) S.rec[id] = sn.rec; else delete S.rec[id];
  if(sn.wrong) S.wrong[id] = sn.wrong; else delete S.wrong[id];
}
function regrade(q, st, newOk){
  // st.snapshot 始终保持“首次判分前”的不可变快照，多次改判均可幂等回滚、不重复计数
  restore(q.id, st.snapshot);
  grade(q.id, newOk);
  st.ok = newOk;
  st.phase = 'done';
  if(PS) PS.results[q.id] = newOk ? 'correct' : 'wrong';
  savePractice();
  renderPracticeQuestion();
}
function toggleFav(id){
  var i = S.favs.indexOf(id);
  if(i >= 0){ S.favs.splice(i, 1); toast('已取消收藏'); }
  else { S.favs.push(id); toast('已收藏'); }
  save();
}
function pendingWrongCount(){
  return Object.keys(S.wrong).filter(function(id){
    return !!QM[id] && S.wrong[id] && !S.wrong[id].corrected;
  }).length;
}
function orphanWrongIds(){
  return Object.keys(S.wrong).filter(function(id){ return !QM[id]; });
}
function orphanFavIds(){
  return S.favs.filter(function(id){ return !QM[id]; });
}
function resetCurrentBankState(){
  var theme = APP_META.theme;
  S = defaultState();
  S.theme = theme;
  MR = null; PS = null;
  save();
}
