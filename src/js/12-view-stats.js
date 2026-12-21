/* ========================= 统计 ========================= */
function renderStats(){
  var app = $('#app');
  var cfg = CURRENT_BANK.config;
  var ov = overallStats();
  var grpRows = GROUPS.map(function(g){
    var qs = QS.filter(function(q){ return q.group === g; });
    var seen = 0, c = 0, w = 0;
    qs.forEach(function(q){ var r = S.rec[q.id]; if(r){ seen++; c += r.correct || 0; w += r.wrong || 0; } });
    var att = c + w, acc = att ? Math.round(c / att * 100) : null;
    return '<tr><td>' + esc(g) + '</td><td class="num">' + seen + ' / ' + qs.length + '</td><td class="num">' + att + '</td><td class="num">'
      + (acc === null ? '—' : acc + '%' + '<span class="acc-bar"><i style="width:' + acc + '%"></i></span>') + '</td></tr>';
  }).join('');
  var typeRows = TYPE_ORDER.map(function(t){
    var qs = QS.filter(function(q){ return q.type === t; });
    if(!qs.length) return '';
    var seen = 0, c = 0, w = 0;
    qs.forEach(function(q){ var r = S.rec[q.id]; if(r){ seen++; c += r.correct || 0; w += r.wrong || 0; } });
    var att = c + w, acc = att ? Math.round(c / att * 100) : null;
    return '<tr><td><span class="badge ' + esc(TYPE_CLASS[t] || '') + '">' + esc(t) + '</span></td><td class="num">' + seen + ' / ' + qs.length + '</td><td class="num">' + att + '</td><td class="num">' + (acc === null ? '—' : acc + '%') + '</td></tr>';
  }).join('');

  var histLimit = MOCK_CFG.statsHistoryLimit || 10;
  var hist = (S.mockHistory || []).slice().reverse();
  var histHtml = hist.length
    ? '<table class="stat-table"><thead><tr><th>时间</th><th class="num">总分</th><th class="num">客观</th><th class="num">主观</th><th class="num">用时</th><th></th></tr></thead><tbody>'
      + hist.slice(0, histLimit).map(function(h, i){
          return '<tr><td>' + fmtDate(h.at) + '</td><td class="num"><b>' + h.total + '</b></td><td class="num">' + h.obj + '</td><td class="num">' + h.sub + '</td><td class="num">' + fmtDur(h.used) + '</td><td class="num"><button class="link-btn" data-hist="' + (S.mockHistory.length - 1 - i) + '">回顾</button></td></tr>';
        }).join('') + '</tbody></table>'
    : '<div class="hint" style="padding:8px 0">还没有模拟考记录。</div>';

  app.innerHTML = ''
    + '<div class="stat-grid">'
    +   '<div class="stat"><div class="num">' + ov.seen + '<span class="muted" style="font-size:14px;font-weight:400"> / ' + QS.length + '</span></div><div class="lbl">已练题目</div></div>'
    +   '<div class="stat"><div class="num">' + ov.attempts + '</div><div class="lbl">累计作答次数</div></div>'
    +   '<div class="stat"><div class="num">' + (ov.acc === null ? '—' : ov.acc + '%') + '</div><div class="lbl">总正确率</div></div>'
    +   '<div class="stat"><div class="num">' + ov.correct + ' / ' + ov.wrong + '</div><div class="lbl">对 / 错</div></div>'
    + '</div>'
    + (GROUPS.length ? '<div class="sec-title">' + esc(cfg.labels.group) + '正确率</div><div class="card" style="padding:6px 14px"><table class="stat-table"><thead><tr><th>' + esc(cfg.labels.group) + '</th><th class="num">已练 / 总题数</th><th class="num">作答次数</th><th class="num">正确率</th></tr></thead><tbody>' + grpRows + '</tbody></table></div>' : '')
    + '<div class="sec-title">题型正确率</div>'
    + '<div class="card" style="padding:6px 14px"><table class="stat-table"><thead><tr><th>题型</th><th class="num">已练 / 总题数</th><th class="num">作答次数</th><th class="num">正确率</th></tr></thead><tbody>' + typeRows + '</tbody></table></div>'
    + '<div class="sec-title">模拟考记录</div>'
    + '<div class="card" style="padding:6px 14px">' + histHtml + '</div>'
    + '<div class="sec-title">进度管理</div>'
    + '<div class="card danger-row">'
    +   '<div><div style="font-weight:600">当前题库：' + esc(cfg.title) + '</div><div class="hint">各题库进度独立保存在浏览器 localStorage；换设备请用顶栏「导出进度」或下方「导出全部题库进度」。</div></div>'
    +   '<div style="display:flex;gap:8px;flex-wrap:wrap">'
    +     '<button class="btn" id="exportAllBtn">导出全部题库进度</button>'
    +     '<button class="btn danger" id="resetBtn">清空当前题库进度</button>'
    +   '</div>'
    + '</div>';

  $$('[data-hist]', app).forEach(function(b){
    b.onclick = function(){ MR = S.mockHistory[+b.dataset.hist]; VIEW = 'mock'; renderNav(); render(); window.scrollTo(0, 0); };
  });
  $('#exportAllBtn').onclick = exportAllProgress;
  $('#resetBtn').onclick = function(){
    if(!confirm('确定要清空题库「' + cfg.title + '」的全部刷题进度吗？\n（不影响其他题库与当前深/浅色主题，删除后无法恢复。）')) return;
    resetCurrentBankState();
    applyTheme(); renderNav(); render();
    toast('已清空当前题库进度');
  };
}
