/* ========================= 练习：会话与答题 ========================= */
function startPractice(ids, title, opts){
  var validIds = (ids || []).filter(function(id){ return !!QM[id]; });
  if(!validIds.length){ toast('没有可练的题目'); return; }
  var list = (opts && opts.shuffle) ? shuffle(validIds) : validIds.slice();
  PS = {
    list: list, idx: 0, title: title || '练习', states: {}, results: {},
    startedAt: Date.now(), elapsedMs: 0, lastTick: Date.now(),
    finished: false, showCard: false
  };
  savePractice();
  VIEW = 'practice'; MR = null; S.lastView = 'practice'; save();
  renderNav(); render(); window.scrollTo(0, 0);
}
function getSt(q){
  if(!PS.states[q.id]){
    PS.states[q.id] = { phase: 'answering', sel: [], multi: [], fill: [], text: '', revealed: false, ok: null, snapshot: null, blanks: null };
  }
  return PS.states[q.id];
}
function jumpPractice(i){
  if(!PS) return;
  i = Math.max(0, Math.min(PS.list.length - 1, i));
  if(i === PS.idx) return;
  PS.idx = i; savePractice(); render(); window.scrollTo(0, 0);
}
function prevPractice(){ if(PS && PS.idx > 0) jumpPractice(PS.idx - 1); }
function nextPractice(){
  if(!PS) return;
  if(PS.idx >= PS.list.length - 1) askFinishPractice();
  else jumpPractice(PS.idx + 1);
}
function askFinishPractice(){
  if(!PS) return;
  var un = PS.list.filter(function(id){ return !PS.results[id]; }).length;
  if(un > 0 && !confirm('还有 ' + un + ' 题未作答，确定完成练习吗？未作答的题会记为「未作答」。')) return;
  finishPractice();
}
function finishPractice(){
  if(!PS) return;
  practiceTick();
  PS.finished = true; PS.endedAt = Date.now();
  S.practice = null; save();
  renderNav(); render(); window.scrollTo(0, 0);
}
function exitPracticeToHome(){
  S.lastView = 'home';
  if(PS && !PS.finished) savePractice(); else save();
  VIEW = 'home'; MR = null;
  renderNav(); render(); window.scrollTo(0, 0);
  toast('练习进度已保存，可随时继续');
}
function abandonPractice(){
  if(!confirm('确定放弃本次练习吗？本次练习未完成的进度会被清除（已作答的判分记录和错题本不受影响）。')) return;
  S.practice = null; PS = null; save();
  renderNav(); render(); window.scrollTo(0, 0);
  toast('已放弃本次练习');
}
function practiceStats(ps){
  var c = 0, w = 0, un = 0;
  (ps.list || []).forEach(function(id){
    var r = ps.results ? ps.results[id] : null;
    if(r === 'correct') c++; else if(r === 'wrong') w++; else un++;
  });
  return { correct: c, wrong: w, unanswered: un, answered: c + w, total: (ps.list || []).length };
}

function renderPractice(){
  if(PS && !PS.finished){ renderPracticeQuestion(); return; }
  if(PS && PS.finished){ renderPracticeSummary(); return; }
  renderPracticeSetup();
}

function optionsHtml(q, st, mode){
  var interactive = !(st.phase === 'done');
  var doneAuto = st.phase === 'done' && mode === 'auto';
  var ck = doneAuto ? correctKeys(q) : [];
  var sel = q.type === '多选题' ? (st.multi || []) : (st.sel || []);
  var html = '<div class="opts" role="group">';
  (q.options || []).forEach(function(o){
    var cls = 'opt';
    if(sel.indexOf(o.key) >= 0) cls += ' sel';
    if(doneAuto){
      if(ck.indexOf(o.key) >= 0) cls += ' ok';
      else if(sel.indexOf(o.key) >= 0) cls += ' bad';
    }
    html += '<button class="' + cls + '" data-k="' + esc(o.key) + '" ' + (interactive ? '' : 'disabled') + '>'
      + '<span class="k">' + esc(o.key) + '</span><span class="t">' + renderRichText(o.text) + '</span></button>';
  });
  html += '</div>';
  return html;
}
function fillAreaHtml(q, st){
  var blanks = (q.answer && q.answer.blanks) || [];
  var done = st.phase === 'done';
  var html = '<div class="fill-list">';
  blanks.forEach(function(b, i){
    var cls = '', fk = '';
    if(done && st.blanks){
      var ok = st.blanks[i];
      cls = ok ? 'ok' : 'bad'; fk = ok ? '✓' : '✗';
    }
    html += '<div class="fill-row"><span class="fl">第 ' + b.no + ' 空</span>'
      + '<input type="text" class="fill-in ' + cls + '" data-i="' + i + '" value="' + esc(st.fill[i] || '') + '" ' + (done ? 'disabled' : '') + ' autocomplete="off" spellcheck="false" placeholder="输入答案">'
      + '<span class="fk ' + cls + '">' + fk + '</span></div>';
  });
  html += '</div>';
  html += '<div class="hint" style="margin-top:8px">按顺序填写各空；判分时忽略大小写、空格与首尾分号。</div>';
  if(!done){
    html += '<div class="act-row"><button class="btn primary" id="submitFill">提交判定</button></div>';
  }else{
    html += st.ok
      ? '<div class="fb good"><b>回答正确</b>　正确答案：' + renderRichText(answerText(q)) + '</div>'
      : '<div class="fb bad"><b>回答错误</b>　正确答案：' + renderRichText(answerText(q)) + '</div>';
    html += '<div class="act-row"><button class="link-btn" id="overrideFill">' + (st.ok ? '判错了？改判为「答错」' : '其实答对了？改判为「答对」') + '</button></div>';
    html += refHtml(q);
    html += analysisHtml(q);
  }
  return html;
}
function selfAreaHtml(q, st){
  var done = st.phase === 'done';
  var revealed = st.revealed || done;
  var html = '';
  if(!revealed){
    var btnLabel = q.hasAnswer ? '查看参考答案，开始自评' : (q.myAnswerRaw ? '查看作答参考（待批改），开始自评' : '本题暂无参考答案 · 开始自评');
    var hint = q.hasAnswer ? '<span class="hint">先自己想一想再看答案</span>' : '';
    html += '<div class="act-row"><button class="btn primary" id="revealBtn">' + btnLabel + '</button>' + hint + '</div>';
    return html;
  }
  html += refHtml(q);
  html += analysisHtml(q);
  var tip = q.hasAnswer ? '对照参考答案后如实自评，选「没会」会进入错题本：'
    : (q.myAnswerRaw ? '该题暂无批改结果，请对照「作答参考」自行判断后自评：' : '本题暂无参考答案，请自行判断后自评：');
  html += '<div class="self-bar"><div class="self-tip">' + tip + '</div>'
    + '<div class="self-btns">'
    + '<button class="btn good-btn ' + (done && st.ok === true ? 'active' : '') + '" id="selfOk">会了</button>'
    + '<button class="btn bad-btn ' + (done && st.ok === false ? 'active' : '') + '" id="selfBad">没会</button>'
    + '</div></div>';
  if(done){
    html += '<div class="fb ' + (st.ok ? 'good' : 'bad') + '" style="margin-top:10px">已自评：<b>' + (st.ok ? '会了' : '没会') + '</b>' + (st.ok ? '' : '，已加入错题本') + '　<span class="hint" style="font-weight:400">（可点击上方按钮改判）</span></div>';
  }
  return html;
}
function cardPanelHtml(){
  var idx = PS.idx, n = PS.list.length;
  var grid = PS.list.map(function(id, i){
    var r = PS.results[id], cls = 'gn';
    if(r === 'correct') cls += ' ok'; else if(r === 'wrong') cls += ' bad';
    if(i === idx) cls += ' cur';
    return '<button class="' + cls + '" data-jump="' + i + '">' + (i + 1) + '</button>';
  }).join('');
  return '<div class="card pnav">'
    + '<div class="pnav-head"><b>题卡</b><span class="hint">点击题号跳转　<i class="dot ok"></i>答对 / 会了　<i class="dot bad"></i>答错 / 没会　未着色 = 未作答</span></div>'
    + '<div class="pnav-slider"><span class="hint">快速定位：第 <b id="sliderLabel">' + (idx + 1) + '</b> / ' + n + ' 题</span>'
    + '<input type="range" id="cardSlider" min="1" max="' + n + '" step="1" value="' + (idx + 1) + '"></div>'
    + '<div class="grid-nav">' + grid + '</div>'
    + '<div class="pnav-foot"><button class="btn ghost sm" id="finishEarlyBtn">完成并查看结果</button><span class="spacer"></span><button class="btn ghost sm danger-text" id="abandonBtn">放弃本次练习</button></div>'
    + '</div>';
}

function renderPracticeQuestion(){
  var app = $('#app');
  if(!PS || !PS.list.length){ PS = null; renderPracticeSetup(); return; }
  var q = safeQ(PS.list[PS.idx]);
  if(!q){
    PS.list = PS.list.filter(function(id){ return !!QM[id]; });
    if(!PS.list.length){ PS = null; S.practice = null; save(); toast('当前练习中的题目已不在题库中'); renderPracticeSetup(); return; }
    PS.idx = Math.min(PS.idx, PS.list.length - 1);
    q = safeQ(PS.list[PS.idx]);
    savePractice();
  }
  var st = getSt(q);
  var mode = gradeMode(q);
  var n = PS.list.length, idx = PS.idx;
  var pct = n ? Math.round(idx / n * 100) : 0;
  var answeredN = PS.list.filter(function(id){ return !!PS.results[id]; }).length;
  var body = '';

  if(mode === 'fill'){
    body = fillAreaHtml(q, st);
  }else if(mode === 'self'){
    if(SUBJ_TYPES[q.type]){
      body += '<textarea id="subjText" rows="5" placeholder="可先写下你的答题要点（可选，不要求写完整）..." ' + (st.phase === 'done' ? 'disabled' : '') + '>' + esc(st.text) + '</textarea>';
    }else{
      body += optionsHtml(q, st, 'self');
    }
    body += selfAreaHtml(q, st);
  }else{
    body = optionsHtml(q, st, 'auto');
    if(q.type === '多选题' && st.phase !== 'done'){
      body += '<div class="act-row"><button class="btn primary" id="submitMulti">确认答案</button><span class="hint">多选题：全部选对且不多选才算对</span></div>';
    }
    if(st.phase === 'done'){
      body += '<div class="fb ' + (st.ok ? 'good' : 'bad') + '"><b>' + (st.ok ? '回答正确' : '回答错误') + '</b>　正确答案：' + renderRichText(answerText(q)) + '</div>';
      body += analysisHtml(q);
    }
  }

  var fav = S.favs.indexOf(q.id) >= 0;
  app.innerHTML = ''
    + '<div class="quiz-top">'
    +   '<div class="qt-info"><span class="mode-tag" title="' + esc(PS.title) + '">' + esc(PS.title) + '</span><span>第 <b>' + (idx + 1) + '</b> / ' + n + ' 题</span><span class="hint">已答 ' + answeredN + '</span></div>'
    +   '<div class="bar grow clickable" id="barJump" title="点击打开题卡，快速跳题"><i style="width:' + pct + '%"></i></div>'
    +   '<button class="btn ghost sm" id="cardToggle">' + (PS.showCard ? '收起题卡' : '题卡') + '</button>'
    +   '<button class="btn ghost sm" id="exitPractice">暂存退出</button>'
    + '</div>'
    + (PS.showCard ? cardPanelHtml() : '')
    + '<div class="card qcard">'
    +   metaHtml(q)
    +   '<div class="stem">' + renderRichText(q.stem) + '</div>'
    +   body
    +   '<div class="qfoot">'
    +     '<button class="btn ghost sm" id="favBtn">' + (fav ? '★ 已收藏' : '☆ 收藏') + '</button>'
    +     '<div class="foot-right">'
    +       (idx > 0 ? '<button class="btn" id="prevBtn">上一题</button>' : '')
    +       (idx === n - 1 ? '<button class="btn primary" id="finishBtn">完成练习</button>' : '<button class="btn primary" id="nextBtn">下一题</button>')
    +     '</div>'
    +   '</div>'
    + '</div>';

  $('#exitPractice').onclick = exitPracticeToHome;
  $('#cardToggle').onclick = function(){ PS.showCard = !PS.showCard; savePractice(); render(); window.scrollTo(0, 0); };
  $('#barJump').onclick = function(){ PS.showCard = true; savePractice(); render(); };
  if($('#prevBtn')) $('#prevBtn').onclick = prevPractice;
  if($('#nextBtn')) $('#nextBtn').onclick = nextPractice;
  if($('#finishBtn')) $('#finishBtn').onclick = askFinishPractice;
  if(PS.showCard){
    $$('[data-jump]').forEach(function(b){ b.onclick = function(){ jumpPractice(+b.dataset.jump); }; });
    var slider = $('#cardSlider');
    slider.oninput = function(){ $('#sliderLabel').textContent = this.value; };
    slider.onchange = function(){ jumpPractice(+this.value - 1); };
    $('#finishEarlyBtn').onclick = askFinishPractice;
    $('#abandonBtn').onclick = abandonPractice;
  }
  $('#favBtn').onclick = function(){ toggleFav(q.id); renderPracticeQuestion(); };

  bindPracticeBody(q, st, mode);
}

function bindPracticeBody(q, st, mode){
  if(mode === 'fill'){
    if(st.phase !== 'done'){
      $$('.fill-in').forEach(function(inp){
        inp.oninput = function(){ st.fill[+inp.dataset.i] = inp.value; savePractice(); };
      });
      $('#submitFill').onclick = function(){
        var blanks = (q.answer && q.answer.blanks) || [];
        var vals = blanks.map(function(_, i){ return st.fill[i] || ''; });
        $$('.fill-in').forEach(function(inp){ vals[+inp.dataset.i] = inp.value; st.fill[+inp.dataset.i] = inp.value; });
        var checked = checkFill(q, vals);
        st.blanks = checked.blanks;
        st.snapshot = snap(q.id);
        st.ok = checked.ok; st.phase = 'done';
        PS.results[q.id] = checked.ok ? 'correct' : 'wrong';
        grade(q.id, checked.ok);
        savePractice();
        renderPracticeQuestion();
      };
    }else{
      var ov = $('#overrideFill');
      if(ov) ov.onclick = function(){ regrade(q, st, !st.ok); };
    }
    return;
  }

  if(mode === 'auto'){
    $$('.opt').forEach(function(btn){
      btn.onclick = function(){
        if(st.phase === 'done') return;
        var k = btn.dataset.k;
        if(q.type === '多选题'){
          var i = st.multi.indexOf(k);
          if(i >= 0) st.multi.splice(i, 1); else st.multi.push(k);
          savePractice();
          var y = window.scrollY; renderPracticeQuestion(); window.scrollTo(0, y);
        }else{
          st.sel = [k];
          var ok = correctKeys(q).indexOf(k) >= 0;
          st.snapshot = snap(q.id);
          st.ok = ok; st.phase = 'done';
          PS.results[q.id] = ok ? 'correct' : 'wrong';
          grade(q.id, ok);
          savePractice();
          renderPracticeQuestion();
        }
      };
    });
    if($('#submitMulti')){
      $('#submitMulti').onclick = function(){
        if(st.multi.length === 0){ toast('请至少选择一个选项'); return; }
        var ck = correctKeys(q);
        var ok = st.multi.length === ck.length && ck.every(function(k){ return st.multi.indexOf(k) >= 0; });
        st.snapshot = snap(q.id);
        st.ok = ok; st.phase = 'done';
        PS.results[q.id] = ok ? 'correct' : 'wrong';
        grade(q.id, ok);
        savePractice();
        renderPracticeQuestion();
      };
    }
    return;
  }

  // self 模式
  var ta = $('#subjText');
  if(ta){
    ta.oninput = function(){ st.text = ta.value; savePractice(); };
  }
  if($('#revealBtn')){
    $('#revealBtn').onclick = function(){
      if(ta) st.text = ta.value;
      st.revealed = true;
      savePractice();
      renderPracticeQuestion();
    };
  }
  if($('#selfOk')) $('#selfOk').onclick = function(){ selfChoose(q, st, true); };
  if($('#selfBad')) $('#selfBad').onclick = function(){ selfChoose(q, st, false); };

  if(mode === 'self' && !SUBJ_TYPES[q.type]){
    $$('.opt').forEach(function(btn){
      btn.onclick = function(){
        if(st.phase === 'done') return;
        var k = btn.dataset.k;
        if(q.type === '多选题'){
          var i = st.multi.indexOf(k);
          if(i >= 0) st.multi.splice(i, 1); else st.multi.push(k);
        }else{
          st.sel = [k];
        }
        if(ta) st.text = ta.value;
        savePractice();
        var y = window.scrollY; renderPracticeQuestion(); window.scrollTo(0, y);
      };
    });
  }
}

function selfChoose(q, st, ok){
  if(st.phase !== 'done'){
    if(st.snapshot === null) st.snapshot = snap(q.id);
    st.ok = ok; st.phase = 'done'; st.revealed = true;
    PS.results[q.id] = ok ? 'correct' : 'wrong';
    grade(q.id, ok);
    savePractice();
    renderPracticeQuestion();
  }else if(st.ok !== ok){
    regrade(q, st, ok);
  }
}

function renderPracticeSummary(){
  var app = $('#app');
  var st = practiceStats(PS);
  var c = st.correct, w = st.wrong, un = st.unanswered;
  var wrongIds = [], unansweredIds = [];
  PS.list.forEach(function(id){
    if(!QM[id]) return;
    if(PS.results[id] === 'wrong') wrongIds.push(id);
    else if(!PS.results[id]) unansweredIds.push(id);
  });
  var att = c + w;
  var acc = att ? Math.round(c / att * 100) : 0;
  var used = practiceElapsedSec();

  var wrongHtml = wrongIds.slice(0, 12).map(function(id){
    var q = safeQ(id);
    if(!q) return '';
    return '<div class="wr-item"><div class="wr-meta">' + esc(q.id) + ' · ' + esc(q.type)
      + (q.asgName ? ' · ' + esc(q.asgName) : '')
      + (q.hasAnswer ? (' · 正确答案：' + esc(SUBJ_TYPES[q.type] ? '见参考答案' : answerText(q).replace(IMG_MD_RE, '[图]')))
        : (q.myAnswerRaw ? ' · 作答参考见题目（待批改）' : ' · 暂无参考答案'))
      + '</div>' + plainPreviewHtml(q.stem, 110) + '</div>';
  }).join('');
  if(wrongIds.length > 12) wrongHtml += '<div class="hint" style="margin-top:8px">仅展示前 12 道，完整错题见错题本。</div>';

  app.innerHTML = ''
    + '<div class="card sum-card">'
    +   '<div class="sum-score">' + c + '<small> / ' + att + ' 题正确</small></div>'
    +   '<div class="sum-sub">' + esc(PS.title) + ' · 正确率 <b>' + acc + '%</b> · 用时 ' + fmtDur(used) + '</div>'
    +   '<div class="sum-grid">'
    +     '<div class="sum-item"><b style="color:var(--green)">' + c + '</b><span>答对 / 自评会了</span></div>'
    +     '<div class="sum-item"><b style="color:var(--red)">' + w + '</b><span>答错 / 自评没会</span></div>'
    +     '<div class="sum-item"><b class="muted">' + un + '</b><span>未作答</span></div>'
    +   '</div>'
    +   '<div class="sum-actions">'
    +     (wrongIds.length ? '<button class="btn primary" id="redoWrongBtn">重做本次错题（' + wrongIds.length + '）</button>' : '')
    +     (unansweredIds.length ? '<button class="btn" id="redoUnansweredBtn">重做未作答（' + unansweredIds.length + '）</button>' : '')
    +     '<button class="btn" id="againBtn">再来一组</button>'
    +     '<button class="btn ghost" id="homeBtn">返回首页</button>'
    +   '</div>'
    +   (wrongIds.length ? '<div class="wrong-review"><div class="ref-t" style="margin-top:18px">本次做错的题</div>' + wrongHtml + '</div>' : '')
    + '</div>';

  if($('#redoWrongBtn')) $('#redoWrongBtn').onclick = function(){ startPractice(wrongIds, '错题重练', {}); };
  if($('#redoUnansweredBtn')) $('#redoUnansweredBtn').onclick = function(){ startPractice(unansweredIds, '未作答重练', {}); };
  $('#againBtn').onclick = function(){ PS = null; S.practice = null; save(); render(); window.scrollTo(0, 0); };
  $('#homeBtn').onclick = function(){ PS = null; go('home'); };
}
