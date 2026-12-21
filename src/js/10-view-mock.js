/* ========================= 模拟考（配置驱动） ========================= */
function weightedPick(pool, n, recentSet, recentWeight){
  var rw = (typeof recentWeight === 'number' && recentWeight > 0) ? recentWeight : 0.25;
  var cand = pool.slice(), out = [];
  while(out.length < n && cand.length){
    var total = 0;
    var ws = cand.map(function(id){ total += recentSet[id] ? rw : 1; return total; });
    var r = Math.random() * total, idx = 0;
    for(var i = 0; i < ws.length; i++){ if(ws[i] >= r){ idx = i; break; } idx = i; }
    out.push(cand.splice(idx, 1)[0]);
  }
  return out;
}

function examSectionFor(ex, qid){
  var q = safeQ(qid);
  if(ex && ex.sectionMeta && ex.sectionMeta[qid]) return ex.sectionMeta[qid];
  var meta = computeMockMeta(MOCK_CFG, QS, SUBJ_TYPES);
  for(var i = 0; i < meta.rows.length; i++){
    if(q && sectionMatches(meta.rows[i].section, q, SUBJ_TYPES)) return meta.rows[i].section;
  }
  return { mode: (q && SUBJ_TYPES[q.type]) ? 'self' : 'auto', points: (q && SUBJ_TYPES[q.type]) ? 10 : 2, passScore: (q && SUBJ_TYPES[q.type]) ? 6 : 2 };
}

function renderMock(){
  if(MR){ renderExamResult(MR); return; }
  var ex = S.exam;
  if(ex && !ex.submitted){
    if(ex.durationSec > 0 && Date.now() >= ex.endsAt){ submitExam(true); return; }
    renderExamRunning(); return;
  }
  if(ex && ex.submitted){ renderExamGrading(); return; }
  renderMockSetup();
}

function renderMockSetup(){
  var app = $('#app');
  var mm = computeMockMeta(MOCK_CFG, QS, SUBJ_TYPES);
  var hist = S.mockHistory || [];
  var histLimit = MOCK_CFG.setupHistoryLimit || 8;
  var histHtml = '';
  if(hist.length){
    histHtml = '<div class="sec-title">历史成绩 <small>点击可回顾试卷</small></div><div class="card" style="padding:6px 14px">'
      + hist.slice().reverse().slice(0, histLimit).map(function(h, i){
          var idx = hist.length - 1 - i;
          var tp = h.totalPoints || mm.totalPoints || 100;
          var op = h.objMax != null ? h.objMax : mm.objPoints;
          var sp = h.subMax != null ? h.subMax : mm.subjPoints;
          return '<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--border2);flex-wrap:wrap">'
            + '<div style="flex:1;min-width:150px"><b style="font-size:17px">' + h.total + '</b><span class="muted"> / ' + tp + '</span>　<span class="hint">' + fmtDate(h.at) + '</span></div>'
            + '<div class="hint">客观 ' + h.obj + '/' + op + ' · 主观 ' + h.sub + '/' + sp + ' · 用时 ' + fmtDur(h.used) + '</div>'
            + '<button class="btn sm" data-hist="' + idx + '">查看</button></div>';
        }).join('')
      + '</div>';
  }

  var rowsHtml = mm.rows.map(function(r){
    var s = r.section;
    var warn = r.shortage ? ' <span class="badge b-warn">题库仅 ' + r.available + ' 题</span>' : '';
    return '<tr><td>' + esc(s.label) + warn + '</td><td>' + r.drawCount + ' 题 × ' + s.points + ' 分</td><td>' + (r.drawCount * s.points) + ' 分</td></tr>';
  }).join('');

  var hasShortage = mm.rows.some(function(r){ return r.shortage; });
  var pctLabel = Math.round((MOCK_CFG.recentWeight || 0.25) * 100) + '%';

  app.innerHTML = ''
    + '<div class="card">'
    +   '<h2 style="font-size:18px">模拟考试</h2>'
    +   '<p class="hint" style="margin-top:4px">满分 ' + mm.totalPoints + ' 分，只从带参考答案的 ' + CURRENT_BANK.meta.answered + ' 道题中随机抽取'
    +     (CURRENT_BANK.meta.pending > 0 ? '（待批改的题不参与）' : '') + '；交卷后客观题自动判分，主观题对照参考答案自评。</p>'
    +   (mm.rows.length
          ? '<table class="rules-table"><thead><tr><th>题型</th><th>题量 × 分值</th><th>小计</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>'
          : '<div class="muted-box">当前题库未配置模拟考题型段。</div>')
    +   (hasShortage ? '<div class="notice-bar" style="margin-top:12px">部分题型可用题目少于配置题量，将按实际可用题量抽取。</div>' : '')
    +   (MOCK_CFG.recentAvoidCount > 0 ? '<p class="hint" style="margin-top:10px">抽题规则：每次随机抽取；最近 ' + MOCK_CFG.recentAvoidCount + ' 次模拟考已抽到的题权重降为 ' + pctLabel + '，减少连续重复。</p>' : '')
    +   (MOCK_CFG.minutes > 0 ? '<label class="check-row" style="margin-top:14px"><input type="checkbox" id="mockTimer" ' + (S.prefs.timer ? 'checked' : '') + '> 开启计时（' + MOCK_CFG.minutes + ' 分钟，时间到自动交卷）</label>' : '')
    +   '<div class="setup-foot"><div class="spacer"></div><button class="btn primary lg" id="mockStartBtn"' + (mm.enabled ? '' : ' disabled') + '>开始模拟考</button></div>'
    + '</div>'
    + histHtml;

  if($('#mockTimer')) $('#mockTimer').onchange = function(){ S.prefs.timer = this.checked; save(); };
  $('#mockStartBtn').onclick = function(){ mockStart(); };
  $$('[data-hist]', app).forEach(function(b){
    b.onclick = function(){ MR = S.mockHistory[+b.dataset.hist]; render(); window.scrollTo(0, 0); };
  });
}

function mockStart(){
  var mm = computeMockMeta(MOCK_CFG, QS, SUBJ_TYPES);
  if(!mm.enabled){ toast('当前题库无法发起模拟考'); return; }
  var recent = {};
  (S.recentMocks || []).slice(-(MOCK_CFG.recentAvoidCount || 2)).forEach(function(arr){
    (arr || []).forEach(function(id){ recent[id] = 1; });
  });
  var qids = [];
  var sectionMeta = {};
  var objMax = 0, subMax = 0;
  mm.rows.forEach(function(r){
    var picked = weightedPick(r.poolIds, r.drawCount, recent, MOCK_CFG.recentWeight);
    picked.forEach(function(id){
      qids.push(id);
      sectionMeta[id] = { mode: r.section.mode, points: r.section.points, passScore: r.section.passScore };
      if(r.section.mode === 'self') subMax += r.section.points;
      else objMax += r.section.points;
    });
  });
  if(!qids.length){ toast('没有符合条件的题目可抽'); return; }
  var timerOn = MOCK_CFG.minutes > 0 && !!S.prefs.timer;
  var dur = timerOn ? MOCK_CFG.minutes * 60 : 0;
  S.exam = {
    startedAt: Date.now(), durationSec: dur, endsAt: timerOn ? Date.now() + dur * 1000 : 0,
    qids: qids, sectionMeta: sectionMeta, objMax: objMax, subMax: subMax, totalPoints: objMax + subMax,
    answers: {}, flags: [], idx: 0, submitted: false,
    objScore: 0, subScores: {}, results: {}
  };
  S.lastView = 'mock'; save(); MR = null; VIEW = 'mock';
  renderNav(); render(); window.scrollTo(0, 0);
}

function examAnswerState(q, ex){
  if(!q) return false;
  var v = ex.answers[q.id];
  if(SUBJ_TYPES[q.type] || gradeMode(q) === 'self') return !!(v && String(v).trim());
  return !!(v && v.length);
}

function renderExamRunning(){
  var app = $('#app');
  var ex = S.exam;
  var n = ex.qids.length, idx = Math.max(0, Math.min(n - 1, ex.idx || 0));
  ex.idx = idx;
  var qid = ex.qids[idx];
  var q = safeQ(qid);
  var ans = ex.answers[qid];
  var answered = ex.qids.filter(function(id){ return examAnswerState(QM[id], ex); }).length;
  var isSelf = q ? (gradeMode(q) === 'self' || !!SUBJ_TYPES[q.type]) : false;
  var left = ex.durationSec > 0 ? Math.max(0, Math.floor((ex.endsAt - Date.now()) / 1000)) : 0;

  var optsHtml = '';
  if(!q){
    optsHtml = '<div class="muted-box">该题已不在当前题库中，可跳过作答。</div>';
  }else if(isSelf){
    optsHtml = '<textarea id="examText" rows="7" placeholder="在这里写下你的答题要点（可选，交卷后对照参考答案自评）...">' + esc(ans || '') + '</textarea>';
  }else{
    var sel = Array.isArray(ans) ? ans : [];
    optsHtml = '<div class="opts">' + (q.options || []).map(function(o){
      return '<button class="opt' + (sel.indexOf(o.key) >= 0 ? ' sel' : '') + '" data-k="' + esc(o.key) + '">'
        + '<span class="k">' + esc(o.key) + '</span><span class="t">' + renderRichText(o.text) + '</span></button>';
    }).join('') + '</div>';
    if(q.type === '多选题'){
      optsHtml += '<div class="hint" style="margin-top:8px">多选题：可选择多个选项，交卷后按集合完全一致判分。</div>';
    }
  }

  var grid = ex.qids.map(function(id, i){
    var st = 'gn';
    if(examAnswerState(QM[id], ex)) st += ' answered';
    if(i === idx) st += ' cur';
    if(ex.flags.indexOf(id) >= 0) st += ' flagged';
    return '<button class="' + st + '" data-i="' + i + '">' + (i + 1) + '</button>';
  }).join('');

  app.innerHTML = ''
    + '<div class="exam-bar">'
    +   (ex.durationSec > 0 ? '<div class="exam-timer' + (left < 300 ? ' warn' : '') + '" id="examTimer">' + fmtClock(left) + '</div>' : '<div class="exam-timer">不限时</div>')
    +   '<div class="exam-stat">已答 <b>' + answered + '</b> / ' + n + ' 题</div>'
    +   '<div class="spacer"></div>'
    +   '<button class="btn primary" id="submitExamBtn">交卷</button>'
    + '</div>'
    + '<div class="card qcard">'
    +   (q ? metaHtml(q) + '<div class="stem">' + renderRichText(q.stem) + '</div>' : '')
    +   optsHtml
    +   '<div class="qfoot">'
    +     '<button class="btn ghost sm" id="flagBtn">' + (ex.flags.indexOf(qid) >= 0 ? '取消标记' : '标记本题') + '</button>'
    +     '<div class="foot-right">'
    +       (idx > 0 ? '<button class="btn" id="prevBtn">上一题</button>' : '')
    +       (idx < n - 1 ? '<button class="btn primary" id="nextBtn">下一题</button>' : '<button class="btn primary" id="submitExamBtn2">交卷</button>')
    +     '</div>'
    +   '</div>'
    + '</div>'
    + '<div class="card" style="margin-top:13px;padding:14px 16px"><div class="hint">题号导航（' + n + ' 题，蓝底为已答，右上角黄点为标记）</div><div class="grid-nav">' + grid + '</div></div>';

  if(q && !isSelf){
    $$('.opt', app).forEach(function(btn){
      btn.onclick = function(){
        var k = btn.dataset.k;
        if(q.type === '多选题'){
          var cur = Array.isArray(ex.answers[qid]) ? ex.answers[qid].slice() : [];
          var p = cur.indexOf(k);
          if(p >= 0) cur.splice(p, 1); else cur.push(k);
          ex.answers[qid] = cur;
        }else{
          ex.answers[qid] = [k];
        }
        save(); var y = window.scrollY; render(); window.scrollTo(0, y);
      };
    });
  }
  var ta = $('#examText');
  if(ta){
    ta.oninput = function(){ ex.answers[qid] = ta.value; save(); };
  }
  $('#flagBtn').onclick = function(){
    var i = ex.flags.indexOf(qid);
    if(i >= 0) ex.flags.splice(i, 1); else ex.flags.push(qid);
    save(); render();
  };
  if($('#prevBtn')) $('#prevBtn').onclick = function(){ ex.idx = idx - 1; save(); render(); window.scrollTo(0, 0); };
  if($('#nextBtn')) $('#nextBtn').onclick = function(){ ex.idx = idx + 1; save(); render(); window.scrollTo(0, 0); };
  if($('#submitExamBtn2')) $('#submitExamBtn2').onclick = function(){ askSubmitExam(); };
  $('#submitExamBtn').onclick = function(){ askSubmitExam(); };
  $$('.gn', app).forEach(function(b){
    b.onclick = function(){ ex.idx = +b.dataset.i; save(); render(); window.scrollTo(0, 0); };
  });
}

function askSubmitExam(){
  var ex = S.exam; if(!ex) return;
  var un = ex.qids.filter(function(id){ return !examAnswerState(QM[id], ex); }).length;
  if(un > 0 && !confirm('还有 ' + un + ' 题未作答，确定交卷吗？')) return;
  submitExam(false);
}

function submitExam(auto){
  var ex = S.exam; if(!ex || ex.submitted) return;
  ex.submitted = true; ex.submittedAt = Date.now();
  ex.results = {}; ex.objScore = 0;
  ex.qids.forEach(function(id){
    var q = safeQ(id);
    if(!q) return;
    var sec = examSectionFor(ex, id);
    if(sec.mode !== 'self' && gradeMode(q) === 'auto'){
      var sel = Array.isArray(ex.answers[id]) ? ex.answers[id] : [];
      if(!sel.length){ ex.results[id] = { ok: false, score: 0, skipped: true }; return; }
      var ck = correctKeys(q);
      var ok = sel.length === ck.length && ck.every(function(k){ return sel.indexOf(k) >= 0; });
      var sc = sec.points || 2;
      ex.results[id] = { ok: ok, score: ok ? sc : 0 };
      if(ok) ex.objScore += sc;
      grade(id, ok);
    }
  });
  S.lastView = 'mock'; save();
  if(auto) toast('考试时间到，已自动交卷');
  if(auto && VIEW !== 'mock'){ renderNav(); return; }
  VIEW = 'mock'; MR = null; renderNav(); render(); window.scrollTo(0, 0);
}

function renderExamGrading(){
  var app = $('#app');
  var ex = S.exam;
  var subj = ex.qids.filter(function(id){
    var q = safeQ(id);
    if(!q) return false;
    var sec = examSectionFor(ex, id);
    return sec.mode === 'self' || gradeMode(q) === 'self';
  });
  var objMax = ex.objMax != null ? ex.objMax : 0;
  var subMax = ex.subMax != null ? ex.subMax : subj.reduce(function(a, id){ return a + (examSectionFor(ex, id).points || 10); }, 0);
  var totalMax = ex.totalPoints != null ? ex.totalPoints : (objMax + subMax);

  function subTotal(){
    var s = 0;
    subj.forEach(function(id){ s += +(ex.subScores[id] || 0); });
    return s;
  }

  var cards = subj.map(function(id, idx){
    var q = safeQ(id);
    var sec = examSectionFor(ex, id);
    var maxP = sec.points || 10;
    var ua = ex.answers[id];
    var val = Math.min(maxP, Math.max(0, +(ex.subScores[id] || 0)));
    return '<div class="card" style="margin-top:12px">'
      + metaHtml(q)
      + '<div class="stem">' + renderRichText(q.stem) + '</div>'
      + '<div class="user-ans"><div class="box-t">你的作答</div>' + (ua && String(ua).trim() ? esc(ua) : '<span class="muted">未作答</span>') + '</div>'
      + refHtml(q)
      + analysisHtml(q)
      + '<div class="range-row"><span class="hint" style="width:72px;flex:none">自评得分</span>'
      + '<input type="range" min="0" max="' + maxP + '" step="1" value="' + val + '" data-si="' + idx + '" class="grade-slider">'
      + '<span class="range-val" data-sv="' + idx + '">' + val + '<small> / ' + maxP + '</small></span></div>'
      + '</div>';
  }).join('');

  var headerHtml = '<div class="card">'
    + '<h2 style="font-size:18px">客观题已自动判分</h2>'
    + '<div style="display:flex;align-items:baseline;gap:8px;margin-top:8px"><span style="font-size:40px;font-weight:800;color:var(--accent)">' + ex.objScore + '</span><span class="muted">/ ' + objMax + ' 分</span></div>'
    + (subj.length
        ? '<p class="hint" style="margin-top:6px">下面 ' + subj.length + ' 道主观题请对照参考答案如实自评：作答过的题达到掌握线记为掌握、未达标进入错题本；未作答且 0 分不计入错题本。</p>'
        : '<p class="hint" style="margin-top:6px">本卷无主观题，可直接保存成绩并查看回顾。</p>')
    + '</div>';

  app.innerHTML = headerHtml + cards
    + '<div class="grade-bar"><div class="grade-total">当前总分 <b id="gradeTotal">' + (ex.objScore + subTotal()) + '</b> / ' + totalMax + '</div><div class="spacer"></div><button class="btn primary" id="finishExamBtn">保存成绩并完成</button></div>';

  // 使用索引映射，避免任意题号字符拼进 CSS 选择器
  var svEls = {};
  $$('[data-sv]', app).forEach(function(el){ svEls[el.dataset.sv] = el; });

  function refreshTotal(){
    $('#gradeTotal').textContent = ex.objScore + subTotal();
  }
  $$('.grade-slider', app).forEach(function(sl){
    sl.oninput = function(){
      var i = +sl.dataset.si;
      var id = subj[i];
      var sec = examSectionFor(ex, id);
      var maxP = sec.points || 10;
      ex.subScores[id] = +sl.value;
      if(svEls[i]) svEls[i].innerHTML = sl.value + '<small> / ' + maxP + '</small>';
      save(); refreshTotal();
    };
  });
  $('#finishExamBtn').onclick = function(){
    subj.forEach(function(id){
      var sec = examSectionFor(ex, id);
      var pass = sec.passScore != null ? sec.passScore : Math.ceil((sec.points || 10) * 0.6);
      var sc = +(ex.subScores[id] || 0);
      var ans = ex.answers[id];
      var attempted = (ans && String(ans).trim()) || sc > 0;
      if(attempted) grade(id, sc >= pass);
    });
    var entry = {
      at: Date.now(),
      total: ex.objScore + subTotal(),
      obj: ex.objScore,
      sub: subTotal(),
      objMax: objMax,
      subMax: subMax,
      totalPoints: totalMax,
      used: Math.max(0, Math.round(((ex.submittedAt || Date.now()) - ex.startedAt) / 1000)),
      qids: ex.qids.slice(),
      sectionMeta: clone(ex.sectionMeta || {}),
      answers: clone(ex.answers),
      subScores: clone(ex.subScores || {})
    };
    var limit = MOCK_CFG.historyLimit || 50;
    S.mockHistory.push(entry);
    while(S.mockHistory.length > limit) S.mockHistory.shift();
    var avoid = MOCK_CFG.recentAvoidCount || 2;
    S.recentMocks = avoid > 0 ? (S.recentMocks || []).concat([ex.qids.slice()]).slice(-avoid) : [];
    S.exam = null;
    save();
    MR = entry; VIEW = 'mock';
    renderNav(); render(); window.scrollTo(0, 0);
  };
}

function userAnsText(q, v){
  if(!q) return '（题目已移除）';
  if(SUBJ_TYPES[q.type] || gradeMode(q) === 'self') return (v && String(v).trim()) ? String(v) : '（未作答）';
  if(!Array.isArray(v) || !v.length) return '（未作答）';
  return keysText(q, v);
}

function renderExamResult(entry){
  var app = $('#app');
  var mm = computeMockMeta(MOCK_CFG, QS, SUBJ_TYPES);
  var objMax = entry.objMax != null ? entry.objMax : mm.objPoints;
  var subMax = entry.subMax != null ? entry.subMax : mm.subjPoints;
  var totalMax = entry.totalPoints != null ? entry.totalPoints : (objMax + subMax);

  var review = (entry.qids || []).map(function(id, i){
    var q = safeQ(id);
    if(!q){
      return '<div class="card muted-box">第 ' + (i + 1) + ' 题（' + esc(id) + '）已不在当前题库中，无法展示详情。</div>';
    }
    var sec = examSectionFor(entry, id);
    var v = entry.answers ? entry.answers[id] : null;
    var isSubj = sec.mode === 'self' || !!SUBJ_TYPES[q.type];
    var ok, scoreTxt;
    if(isSubj){
      var maxP = sec.points || 10;
      var pass = sec.passScore != null ? sec.passScore : Math.ceil(maxP * 0.6);
      var sc = +(entry.subScores && entry.subScores[id] || 0);
      var attempted = (v && String(v).trim()) || sc > 0;
      ok = attempted && sc >= pass;
      scoreTxt = attempted ? ('自评 ' + sc + ' / ' + maxP) : '未作答 +0';
    }else{
      var pts = sec.points || 2;
      var sel = Array.isArray(v) ? v : [], ck = correctKeys(q);
      ok = sel.length > 0 && sel.length === ck.length && ck.every(function(k){ return sel.indexOf(k) >= 0; });
      scoreTxt = sel.length ? (ok ? ('正确 +' + pts) : '错误 +0') : '未作答 +0';
    }
    return '<details class="rev" ' + (ok ? '' : 'open') + '>'
      + '<summary><span class="badge ' + esc(TYPE_CLASS[q.type] || '') + '">' + esc(q.type) + '</span> 第 ' + (i + 1) + ' 题　' + esc(q.id) + '　<span class="' + (ok ? 'c-ok' : 'c-bad') + '">' + esc(scoreTxt) + '</span></summary>'
      + '<div class="rev-body">'
      +   '<div class="stem">' + renderRichText(q.stem) + '</div>'
      +   '<div class="user-ans"><div class="box-t">你的答案</div>' + renderRichText(userAnsText(q, v)) + '</div>'
      +   (isSubj ? refHtml(q) : '<div class="user-ans"><div class="box-t">正确答案</div>' + renderRichText(answerText(q)) + '</div>')
      +   analysisHtml(q)
      + '</div></details>';
  }).join('');

  app.innerHTML = ''
    + '<div class="card sum-card">'
    +   '<div class="sum-score">' + entry.total + '<small> / ' + totalMax + '</small></div>'
    +   '<div class="sum-sub">模拟考成绩 · ' + fmtDate(entry.at) + ' · 用时 ' + fmtDur(entry.used) + '</div>'
    +   '<div class="sum-grid">'
    +     '<div class="sum-item"><b>' + entry.obj + '<span class="muted" style="font-size:13px;font-weight:400"> / ' + objMax + '</span></b><span>客观题（自动判分）</span></div>'
    +     '<div class="sum-item"><b>' + entry.sub + '<span class="muted" style="font-size:13px;font-weight:400"> / ' + subMax + '</span></b><span>主观题（自评）</span></div>'
    +     '<div class="sum-item"><b>' + fmtDur(entry.used) + '</b><span>用时</span></div>'
    +   '</div>'
    +   '<div class="sum-actions">'
    +     '<button class="btn" id="backMockBtn">返回模拟考</button>'
    +     '<button class="btn ghost" id="backHomeBtn">返回首页</button>'
    +   '</div>'
    + '</div>'
    + '<div class="sec-title">试卷回顾 <small>做错的题已自动展开</small></div>'
    + review;

  $('#backMockBtn').onclick = function(){ MR = null; render(); window.scrollTo(0, 0); };
  $('#backHomeBtn').onclick = function(){ MR = null; go('home'); };
}
