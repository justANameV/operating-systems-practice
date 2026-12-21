/* ========================= 练习：设置 ========================= */
function kpAll(){
  var set = {};
  QS.forEach(function(q){ (q.kp || []).forEach(function(k){ set[k] = 1; }); });
  return Object.keys(set).sort(function(a, b){ return a.localeCompare(b, 'zh'); });
}
function pfList(){
  return QS.filter(function(q){
    if(!PF.includeNoAns && !q.hasAnswer) return false;
    if(PF.group && q.group !== PF.group) return false;
    if(PF.asg && q.asg !== PF.asg) return false;
    if(PF.type && q.type !== PF.type) return false;
    if(PF.kp && (q.kp || []).indexOf(PF.kp) < 0) return false;
    if(PF.scope === 'unseen' && S.rec[q.id] && S.rec[q.id].seen) return false;
    if(PF.scope === 'wrong' && !(S.wrong[q.id] && !S.wrong[q.id].corrected)) return false;
    if(PF.scope === 'fav' && S.favs.indexOf(q.id) < 0) return false;
    return true;
  });
}
function pfTitle(){
  var parts = [];
  if(PF.group) parts.push(PF.group.split(' ')[0] + (PF.group.indexOf('综合') >= 0 ? '综合' : ''));
  else parts.push('全部' + (CURRENT_BANK.config.labels.group || '分组'));
  if(PF.asg) parts.push(PF.asg);
  if(PF.type) parts.push(PF.type);
  if(PF.kp) parts.push('知识点：' + PF.kp);
  if(PF.scope === 'unseen') parts.push('未做过');
  if(PF.scope === 'wrong') parts.push('错题');
  if(PF.scope === 'fav') parts.push('收藏');
  if(PF.order === 'rand') parts.push('随机');
  return '练习 · ' + parts.join(' / ');
}
function asgOptionsHtml(group){
  var lbl = CURRENT_BANK.config.labels.assignment || '作业';
  var list = ASGS.filter(function(a){ return !group || a.group === group; });
  return '<option value="">全部' + esc(lbl) + '（' + list.length + ' 份）</option>' + list.map(function(a){
    var n = QS.filter(function(q){ return q.asg === a.id; }).length;
    return '<option value="' + esc(a.id) + '">' + esc(a.id) + ' ' + esc(a.name) + '（' + n + ' 题）</option>';
  }).join('');
}

function renderPracticeSetup(){
  var app = $('#app');
  var labels = CURRENT_BANK.config.labels;
  var kps = kpAll();
  var list = pfList();
  var hasAsg = ASGS.length > 0;
  var hasKp = kps.length > 0;

  var typeOpts = '<option value="">全部题型</option>' + TYPE_ORDER.map(function(t){
    var n = QS.filter(function(q){ return q.type === t; }).length;
    if(!n) return '';
    return '<option value="' + esc(t) + '">' + esc(t) + '（' + n + '）</option>';
  }).join('');
  var scopeOpts = [
    ['all', '全部题目'],
    ['unseen', '只练未做过的'],
    ['wrong', '只练错题（未订正）'],
    ['fav', '只练收藏']
  ].map(function(p){ return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('');
  var kpOpts = '<option value="">全部知识点</option>' + kps.map(function(k){ return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join('');
  var groupOpts = '<option value="">全部' + esc(labels.group) + '（' + GROUPS.length + ' 组）</option>' + GROUPS.map(function(g){
    var n = QS.filter(function(q){ return q.group === g; }).length;
    return '<option value="' + esc(g) + '">' + esc(g) + '（' + n + ' 题）</option>';
  }).join('');

  var saved = S.practice;
  var savedAns = saved ? saved.list.filter(function(id){ return !!saved.results[id]; }).length : 0;
  var resumeHtml = saved ? '<div class="card resume-card">'
    + '<div class="resume-info"><div class="resume-title">上次练习未完成</div>'
    + '<div class="resume-sub">' + esc(saved.title || '练习') + ' · 已答 ' + savedAns + ' / ' + saved.list.length + ' 题 · 开始于 ' + fmtDate(saved.startedAt) + '</div></div>'
    + '<div class="resume-acts"><button class="btn primary" id="resumeSavedBtn">继续练习</button><button class="btn ghost" id="discardSavedBtn">放弃</button></div>'
    + '</div>' : '';
  var noAnsCount = QS.filter(function(q){ return !q.hasAnswer; }).length;

  app.innerHTML = resumeHtml
    + '<div class="card">'
    +   '<h2 style="font-size:18px;margin-bottom:4px">练习设置</h2>'
    +   '<p class="hint">选好范围后开始刷题：客观题选完立即判分并给出解析，主观题对照参考答案自评。练习中可随时暂存退出，下次接着做。</p>'
    +   '<div class="setup-grid" style="margin-top:16px">'
    +     '<div class="field"><label>' + esc(labels.group) + '</label><select id="pfGroup">' + groupOpts + '</select></div>'
    +     (hasAsg ? '<div class="field"><label>' + esc(labels.assignment) + '</label><select id="pfAsg">' + asgOptionsHtml('') + '</select></div>' : '')
    +     '<div class="field"><label>题型</label><select id="pfType">' + typeOpts + '</select></div>'
    +     (hasKp ? '<div class="field"><label>知识点</label><select id="pfKp">' + kpOpts + '</select></div>' : '')
    +     '<div class="field"><label>范围</label><select id="pfScope">' + scopeOpts + '</select></div>'
    +     '<div class="field"><label>出题顺序</label>'
    +       '<div class="seg" id="pfOrder"><button data-o="seq" class="' + (PF.order === 'seq' ? 'on' : '') + '">顺序</button><button data-o="rand" class="' + (PF.order === 'rand' ? 'on' : '') + '">随机</button></div>'
    +       (noAnsCount > 0 ? '<label class="check-row"><input type="checkbox" id="pfNoAns" ' + (PF.includeNoAns ? 'checked' : '') + '> ' + esc(labels.pendingHint) + '（共 ' + noAnsCount + ' 题）</label>' : '')
    +     '</div>'
    +   '</div>'
    +   '<div class="setup-foot">'
    +     '<div class="setup-count">符合条件：<b id="pfCount">' + list.length + '</b> 题</div>'
    +     '<div class="spacer"></div>'
    +     '<button class="btn primary lg" id="pfStart"' + (list.length ? '' : ' disabled') + '>开始练习</button>'
    +   '</div>'
    + '</div>';

  $('#pfGroup').value = PF.group;
  if(hasAsg){ $('#pfAsg').innerHTML = asgOptionsHtml(PF.group); $('#pfAsg').value = PF.asg; }
  $('#pfType').value = PF.type;
  if(hasKp) $('#pfKp').value = PF.kp;
  $('#pfScope').value = PF.scope;

  function refresh(){
    var l = pfList();
    $('#pfCount').textContent = l.length;
    $('#pfStart').disabled = l.length === 0;
  }
  $('#pfGroup').onchange = function(){
    PF.group = this.value;
    if(hasAsg){
      $('#pfAsg').innerHTML = asgOptionsHtml(PF.group);
      if(PF.asg && !ASGS.some(function(a){ return a.id === PF.asg && a.group === PF.group; })) PF.asg = '';
      $('#pfAsg').value = PF.asg;
    }
    refresh();
  };
  if(hasAsg) $('#pfAsg').onchange = function(){ PF.asg = this.value; refresh(); };
  $('#pfType').onchange = function(){ PF.type = this.value; refresh(); };
  if(hasKp) $('#pfKp').onchange = function(){ PF.kp = this.value; refresh(); };
  $('#pfScope').onchange = function(){ PF.scope = this.value; refresh(); };
  if($('#pfNoAns')) $('#pfNoAns').onchange = function(){ PF.includeNoAns = this.checked; refresh(); };
  $$('#pfOrder button').forEach(function(b){
    b.onclick = function(){
      PF.order = b.dataset.o;
      $$('#pfOrder button').forEach(function(x){ x.classList.toggle('on', x === b); });
    };
  });
  $('#pfStart').onclick = function(){
    var l = pfList();
    if(!l.length){ toast('没有符合条件的题目'); return; }
    if(S.practice && !confirm('开始新练习将放弃上次未完成的练习「' + (S.practice.title || '练习') + '」，确定吗？')) return;
    PS = null; S.practice = null;
    startPractice(l.map(function(q){ return q.id; }), pfTitle(), { shuffle: PF.order === 'rand' });
  };
  if($('#resumeSavedBtn')) $('#resumeSavedBtn').onclick = function(){ go('practice'); };
  if($('#discardSavedBtn')) $('#discardSavedBtn').onclick = function(){
    if(!confirm('确定放弃上次未完成的练习吗？已作答的记录已计入统计，但本次练习进度将不再保留。')) return;
    S.practice = null; PS = null; save(); renderNav(); render(); toast('已放弃上次练习');
  };
}
