/* ========================= 题目工具与富文本/图片渲染 ========================= */
function safeQ(id){ return (id && QM && QM[id]) ? QM[id] : null; }

function gradeMode(q){
  if(!q) return 'self';
  if(q.type === '填空题' && q.hasAnswer) return 'fill';
  if(q.type === '单选题' || q.type === '多选题' || q.type === '判断题') return q.hasAnswer ? 'auto' : 'self';
  return 'self';
}
function correctKeys(q){
  if(!q || !q.answer) return [];
  if(q.type === '单选题' || q.type === '多选题') return q.answer.keys || [];
  if(q.type === '判断题'){
    var v = q.answer.value;
    for(var i = 0; i < (q.options || []).length; i++){
      if(q.options[i].text === v) return [q.options[i].key];
    }
    return [];
  }
  return [];
}
function optText(q, k){
  for(var i = 0; i < (q.options || []).length; i++){
    if(q.options[i].key === k) return q.options[i].text;
  }
  return '';
}
function keysText(q, keys){
  return (keys || []).map(function(k){ return k + '. ' + optText(q, k); }).join('；');
}
function answerText(q){
  if(!q || !q.hasAnswer) return '（暂无参考答案）';
  if(q.type === '单选题' || q.type === '多选题') return keysText(q, q.answer.keys || []);
  if(q.type === '判断题') return q.answer.value;
  if(q.type === '填空题'){
    return (q.answer.blanks || []).map(function(b){ return '(' + b.no + ') ' + b.alts.join(' / '); }).join('；');
  }
  return (q.answer && q.answer.text) || '';
}
function normFill(s){
  return String(s == null ? '' : s).trim().toLowerCase()
    .replace(/（/g, '(').replace(/）/g, ')').replace(/；/g, ';')
    .replace(/\s+/g, '').replace(/;+$/, '');
}
function checkFill(q, vals){
  var blanks = (q && q.answer && Array.isArray(q.answer.blanks)) ? q.answer.blanks : [];
  var res = blanks.map(function(b, i){
    var nv = normFill(vals[i]);
    return nv.length > 0 && (b.alts || []).some(function(a){ return normFill(a) === nv; });
  });
  return { blanks: res, ok: res.length > 0 && res.every(Boolean) };
}

function resolveImageSrc(target){
  var t = String(target || '').trim();
  if(t.indexOf('asset:') === 0){
    var key = t.slice(6);
    var dataUrl = ASSETS && ASSETS[key];
    if(dataUrl && isSafeImageDataUrl(dataUrl)) return { ok: true, src: dataUrl, key: key };
    return { ok: false, reason: 'missing', key: key };
  }
  if(isSafeImageDataUrl(t)){
    return { ok: true, src: t, key: '' };
  }
  return { ok: false, reason: 'blocked', key: t };
}

/**
 * 安全渲染题干/选项/答案/解析中的文本与内嵌图片。
 * 所有普通文本均通过 esc() 转义；仅允许 `asset:<key>` 或安全 MIME 的 base64 data URI 渲染为 <img>。
 */
function renderRichText(text){
  var s = String(text == null ? '' : text);
  if(s.indexOf('![') < 0) return esc(s);
  var out = '';
  var last = 0;
  IMG_MD_RE.lastIndex = 0;
  var m;
  while((m = IMG_MD_RE.exec(s)) !== null){
    if(m.index > last) out += esc(s.slice(last, m.index));
    var alt = m[1] || '配图';
    var res = resolveImageSrc(m[2]);
    if(res.ok){
      out += '<img class="q-img" src="' + esc(res.src) + '" alt="' + esc(alt) + '" loading="lazy" data-zoom="1" title="点击放大查看">';
    }else if(res.reason === 'missing'){
      out += '<span class="q-img-miss">[图片缺失：' + esc(alt) + ']</span>';
    }else{
      out += '<span class="q-img-miss">[非内嵌图片已跳过：' + esc(alt) + ']</span>';
    }
    last = m.index + m[0].length;
  }
  if(last < s.length) out += esc(s.slice(last));
  return out;
}

/** 用于列表摘要（错题本/收藏/练习总结），把图片语法替换为干净的 [图] 徽标 */
function plainPreviewHtml(text, maxLen){
  var s = String(text == null ? '' : text);
  var token = '\u0000IMG\u0000';
  var stripped = s.replace(IMG_MD_RE, token);
  if(maxLen && stripped.length > maxLen) stripped = stripped.slice(0, maxLen) + '…';
  return esc(stripped).replace(new RegExp(esc(token), 'g'), '<span class="chip-img">图</span>');
}

function metaHtml(q){
  var kps = (q.kp || []).slice(0, 3).map(function(k){ return '<span class="kp">' + esc(k) + '</span>'; }).join('');
  var asgPart = (q.asg || q.asgName)
    ? '<span class="asg">' + esc([q.asg, q.asgName].filter(Boolean).join(' · ')) + '</span>'
    : (q.group ? '<span class="asg">' + esc(q.group) + '</span>' : '');
  return '<div class="qmeta">'
    + '<span class="badge ' + esc(TYPE_CLASS[q.type] || '') + '">' + esc(q.type) + '</span>'
    + '<span class="qid">' + esc(q.id) + '</span>'
    + asgPart
    + (q.hasAnswer ? '' : '<span class="badge b-warn">' + (q.myAnswerRaw ? '作答参考 · 待批改' : '暂无参考答案') + '</span>')
    + kps + '</div>';
}
function refHtml(q){
  if(q.hasAnswer) return '<div class="ref"><div class="ref-t">参考答案</div><div class="ref-b">' + renderRichText(q.answerRaw) + '</div></div>';
  if(q.myAnswerRaw) return '<div class="ref ref-pending"><div class="ref-t">作答参考（待批改，正确性未知，仅供参考）</div><div class="ref-b">' + renderRichText(q.myAnswerRaw) + '</div></div>';
  return '<div class="muted-box">本题暂无参考答案，请自行对照教材或笔记判断后自评。</div>';
}
function analysisHtml(q){
  if(!q.analysis) return '';
  return '<div class="ana"><div class="ref-t">解析</div><div class="ana-b">' + renderRichText(q.analysis) + '</div></div>';
}

function openLightbox(src, alt){
  var box = $('#imgLightbox'), img = $('#imgLightboxImg'), cap = $('#imgLightboxCap');
  if(!box || !img) return;
  if(!isSafeImageDataUrl(src)) return;
  img.src = src;
  img.alt = alt || '';
  if(cap) cap.textContent = alt || '';
  box.hidden = false;
}
function closeLightbox(){
  var box = $('#imgLightbox'), img = $('#imgLightboxImg');
  if(!box) return;
  box.hidden = true;
  if(img) img.removeAttribute('src');
}
