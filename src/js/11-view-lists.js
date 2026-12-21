/* ========================= 错题本 & 收藏 ========================= */
function renderWrong(){
  var app = $('#app');
  var ids = Object.keys(S.wrong).filter(function(id){ return !!QM[id]; });
  var orphans = orphanWrongIds();
  var pending = ids.filter(function(id){ return !S.wrong[id].corrected; });
  var done = ids.filter(function(id){ return S.wrong[id].corrected; });
  var show = WTab === 'pending' ? pending : (WTab === 'done' ? done : ids);
  show.sort(function(a, b){ return (S.wrong[b].at || 0) - (S.wrong[a].at || 0); });

  var html = ''
    + '<div class="list-head">'
    +   '<div class="tabs">'
    +     '<button data-tab="pending" class="' + (WTab === 'pending' ? 'on' : '') + '">未订正 ' + pending.length + '</button>'
    +     '<button data-tab="done" class="' + (WTab === 'done' ? 'on' : '') + '">已订正 ' + done.length + '</button>'
    +     '<button data-tab="all" class="' + (WTab === 'all' ? 'on' : '') + '">全部 ' + ids.length + '</button>'
    +   '</div>'
    +   '<div class="spacer"></div>'
    +   (pending.length ? '<button class="btn primary sm" id="redoAllWrong">重做全部未订正（' + pending.length + '）</button>' : '')
    + '</div>';

  if(!show.length){
    html += '<div class="card empty"><b>' + (WTab === 'done' ? '还没有已订正的错题' : '错题本是空的') + '</b>'
      + (WTab === 'pending' ? '练习时答错的题，或自评「没会」的主观题会自动进入这里。' : '重做错题答对或自评「会了」后，会标为已订正并保留在这里。') + '</div>';
  }else{
    html += show.map(function(id){
      var q = safeQ(id), w = S.wrong[id];
      return '<div class="card w-item">'
        + '<div class="w-meta"><span class="badge ' + esc(TYPE_CLASS[q.type] || '') + '">' + esc(q.type) + '</span><span class="qid">' + esc(q.id) + '</span>'
        + (q.asg ? '<span class="asg">' + esc(q.asg) + (q.asgName ? ' · ' + esc(q.asgName) : '') + '</span>' : '')
        + '<span class="chip-bad">错 ' + w.count + ' 次</span>' + (w.corrected ? '<span class="chip-ok">已订正</span>' : '') + '</div>'
        + '<div class="w-stem">' + plainPreviewHtml(q.stem) + '</div>'
        + '<div class="w-actions">'
        +   '<button class="btn primary sm" data-redo="' + esc(id) + '">重做这题</button>'
        +   '<button class="btn ghost sm" data-rm="' + esc(id) + '">移除</button>'
        + '</div>'
        + '<details><summary>查看答案与解析</summary>'
        +   (SUBJ_TYPES[q.type] || !q.hasAnswer ? refHtml(q) : '<div class="user-ans"><div class="box-t">正确答案</div>' + renderRichText(answerText(q)) + '</div>')
        +   analysisHtml(q)
        +   (q.kp && q.kp.length ? '<div class="qmeta" style="margin-top:10px">' + q.kp.map(function(k){ return '<span class="kp">' + esc(k) + '</span>'; }).join('') + '</div>' : '')
        + '</details>'
        + '</div>';
    }).join('');
  }

  if(orphans.length){
    html += '<div class="hint" style="margin-top:14px">另有 ' + orphans.length + ' 条历史错题 ID 已不在当前题库中。'
      + ' <button class="link-btn" id="cleanOrphanWrong">清理无效记录</button></div>';
  }
  app.innerHTML = html;

  $$('[data-tab]', app).forEach(function(b){ b.onclick = function(){ WTab = b.dataset.tab; render(); }; });
  if($('#redoAllWrong')) $('#redoAllWrong').onclick = function(){ startPractice(pending.slice(), '错题重练', {}); };
  $$('[data-redo]', app).forEach(function(b){ b.onclick = function(){ startPractice([b.dataset.redo], '错题重做', {}); }; });
  $$('[data-rm]', app).forEach(function(b){
    b.onclick = function(){ delete S.wrong[b.dataset.rm]; save(); renderNav(); render(); };
  });
  if($('#cleanOrphanWrong')){
    $('#cleanOrphanWrong').onclick = function(){
      orphans.forEach(function(id){ delete S.wrong[id]; });
      save(); renderNav(); render(); toast('已清理无效错题记录');
    };
  }
}

function renderFavs(){
  var app = $('#app');
  var orphans = orphanFavIds();
  var ids = S.favs.filter(function(id){ return !!QM[id]; }).reverse();
  var html = '<div class="list-head"><div class="hint" style="font-size:14px">共收藏 <b style="color:var(--text)">' + ids.length + '</b> 题</div><div class="spacer"></div>'
    + (ids.length ? '<button class="btn primary sm" id="practiceFavs">练习全部收藏</button>' : '') + '</div>';
  if(!ids.length){
    html += '<div class="card empty"><b>还没有收藏题目</b>刷题时点题目下方的「☆ 收藏」，这里就会保存下来。</div>';
  }else{
    html += ids.map(function(id){
      var q = safeQ(id);
      return '<div class="card w-item">'
        + '<div class="w-meta"><span class="badge ' + esc(TYPE_CLASS[q.type] || '') + '">' + esc(q.type) + '</span><span class="qid">' + esc(q.id) + '</span>'
        + (q.asg ? '<span class="asg">' + esc(q.asg) + (q.asgName ? ' · ' + esc(q.asgName) : '') + '</span>' : '')
        + (q.hasAnswer ? '' : '<span class="badge b-warn">' + (q.myAnswerRaw ? '作答参考 · 待批改' : '暂无参考答案') + '</span>') + '</div>'
        + '<div class="w-stem">' + plainPreviewHtml(q.stem) + '</div>'
        + '<div class="w-actions"><button class="btn primary sm" data-practice="' + esc(id) + '">练这题</button><button class="btn ghost sm" data-unfav="' + esc(id) + '">取消收藏</button></div>'
        + '</div>';
    }).join('');
  }
  if(orphans.length){
    html += '<div class="hint" style="margin-top:14px">另有 ' + orphans.length + ' 条收藏 ID 已不在当前题库中。'
      + ' <button class="link-btn" id="cleanOrphanFav">清理无效记录</button></div>';
  }
  app.innerHTML = html;

  if($('#practiceFavs')) $('#practiceFavs').onclick = function(){ startPractice(ids, '收藏练习', {}); };
  $$('[data-practice]', app).forEach(function(b){ b.onclick = function(){ startPractice([b.dataset.practice], '收藏练习', {}); }; });
  $$('[data-unfav]', app).forEach(function(b){
    b.onclick = function(){ toggleFav(b.dataset.unfav); renderNav(); render(); };
  });
  if($('#cleanOrphanFav')){
    $('#cleanOrphanFav').onclick = function(){
      S.favs = S.favs.filter(function(id){ return !!QM[id]; });
      save(); renderNav(); render(); toast('已清理无效收藏记录');
    };
  }
}
