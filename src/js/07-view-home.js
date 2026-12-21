/* ========================= 首页 ========================= */
function overallStats(recMap, qmap){
  var rec = recMap || S.rec;
  var map = qmap || QM;
  var ids = Object.keys(rec).filter(function(id){ return !!map[id]; });
  var correct = 0, wrong = 0;
  ids.forEach(function(id){
    correct += rec[id].correct || 0;
    wrong += rec[id].wrong || 0;
  });
  var att = correct + wrong;
  return { seen: ids.length, correct: correct, wrong: wrong, attempts: att, acc: att ? Math.round(correct / att * 100) : null };
}

function renderHome(){
  var app = $('#app');
  var cfg = CURRENT_BANK.config;
  var meta = CURRENT_BANK.meta;
  var ov = overallStats();
  var pending = pendingWrongCount();
  var allBanks = getAllBanks();

  var groupCards = GROUPS.map(function(g, gi){
    var qs = QS.filter(function(q){ return q.group === g; });
    var done = qs.filter(function(q){ return !!S.rec[q.id]; }).length;
    var c = 0, w = 0;
    qs.forEach(function(q){ if(S.rec[q.id]){ c += S.rec[q.id].correct || 0; w += S.rec[q.id].wrong || 0; } });
    var att = c + w, acc = att ? Math.round(c / att * 100) + '%' : '—';
    var pct = qs.length ? Math.round(done / qs.length * 100) : 0;
    var asgNames = ASGS.filter(function(a){ return a.group === g; })
      .map(function(a){ return esc(a.id) + ' ' + esc(a.name); }).join(' · ');
    return '<div class="group-card">'
      + '<div class="g-name">' + esc(g) + '</div>'
      + '<div class="g-meta"><span>' + qs.length + ' 题</span><span>已练 ' + done + '</span><span>正确率 ' + acc + '</span></div>'
      + '<div class="group-foot"><div class="progress"><i style="width:' + pct + '%"></i></div><button class="btn sm" data-group="' + gi + '">去练习</button></div>'
      + (asgNames ? '<div class="g-asg">' + asgNames + '</div>' : '')
      + '</div>';
  }).join('');

  var saved = S.practice;
  var savedAns = saved ? saved.list.filter(function(id){ return !!saved.results[id]; }).length : 0;
  var descText = formatTpl(cfg.description, meta);
  if(meta.pending > 0 && descText.indexOf(String(meta.pending)) < 0){
    descText += '（其中 ' + meta.pending + ' 题待批改/暂无参考答案，可对照自评。）';
  }

  var tipsHtml = '';
  if(cfg.tips && Array.isArray(cfg.tips.items) && cfg.tips.items.length){
    tipsHtml = '<div class="card tips">'
      + '<div style="font-weight:700">' + esc(cfg.tips.title)
      + (cfg.tips.subtitle ? ' <span class="hint" style="font-weight:400">（' + esc(cfg.tips.subtitle) + '）</span>' : '')
      + '</div><ul>'
      + cfg.tips.items.map(function(it){ return '<li>' + esc(it) + '</li>'; }).join('')
      + '</ul></div>';
  }

  var bankPill = allBanks.length > 1
    ? '<div class="hero-top"><button class="bank-pill" data-go="banks">当前题库：' + esc(cfg.shortName) + ' · 切换（' + allBanks.length + '）</button></div>'
    : '';

  app.innerHTML = ''
    + '<section class="hero">'
    +   '<div class="hero-text">'
    +     bankPill
    +     '<h2>' + esc(cfg.title) + '</h2>'
    +     '<p>' + esc(descText) + '</p>'
    +     '<div class="hero-cta">'
    +       (saved
              ? '<button class="btn primary lg" id="homeResumeBtn">继续练习（已答 ' + savedAns + ' / ' + saved.list.length + '）</button><button class="btn lg" id="homeNewBtn">新的练习</button>'
              : '<button class="btn primary lg" data-go="practice">开始练习</button>')
    +       '<button class="btn lg" data-go="mock">模拟考试</button>'
    +       '<button class="btn lg" data-go="' + (pending ? 'wrong' : 'favs') + '">' + (pending ? ('继续错题（' + pending + '）') : '我的收藏') + '</button>'
    +       (allBanks.length === 1 ? '<button class="btn lg ghost" data-go="banks">导入/切换题库</button>' : '')
    +     '</div>'
    +   '</div>'
    + '</section>'
    + '<div class="stat-grid">'
    +   '<div class="stat"><div class="num">' + QS.length + '</div><div class="lbl">题库总量</div></div>'
    +   '<div class="stat"><div class="num">' + ov.seen + '</div><div class="lbl">已练题目</div></div>'
    +   '<div class="stat"><div class="num">' + (ov.acc === null ? '—' : ov.acc + '%') + '</div><div class="lbl">总正确率</div></div>'
    +   '<div class="stat"><div class="num" style="color:' + (pending ? 'var(--red)' : 'inherit') + '">' + pending + '</div><div class="lbl">待订正错题</div></div>'
    + '</div>'
    + (GROUPS.length ? '<div class="sec-title">按' + esc(cfg.labels.group) + '练习 <small>点击「去练习」可再细化筛选</small></div><div class="group-list">' + groupCards + '</div>' : '')
    + tipsHtml;

  $$('[data-go]', app).forEach(function(b){ b.onclick = function(){ go(b.dataset.go); }; });
  if($('#homeResumeBtn')) $('#homeResumeBtn').onclick = function(){ go('practice'); };
  if($('#homeNewBtn')) $('#homeNewBtn').onclick = function(){ openNewPracticeSetup(); };
  $$('[data-group]', app).forEach(function(b){
    b.onclick = function(){
      var g = GROUPS[+b.dataset.group];
      PF = defaultPF();
      PF.group = g;
      openNewPracticeSetup();
    };
  });
}
