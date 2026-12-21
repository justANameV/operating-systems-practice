/* ========================= 小工具 ========================= */
function $(s, r){ return (r || document).querySelector(s); }
function $$(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
    return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
  });
}
function isPlainObj(x){ return !!x && typeof x === 'object' && !Array.isArray(x); }
function pad2(n){ return n < 10 ? '0' + n : '' + n; }
function fmtClock(sec){
  sec = Math.max(0, Math.floor(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return pad2(m) + ':' + pad2(s);
}
function fmtDur(sec){
  sec = Math.max(0, Math.floor(sec));
  if(sec < 60) return sec + ' 秒';
  var m = Math.floor(sec / 60), s = sec % 60;
  return s ? (m + ' 分 ' + s + ' 秒') : (m + ' 分钟');
}
function fmtDate(ts){
  if(!ts) return '—';
  var d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
    + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function shuffle(a){
  a = a.slice();
  for(var i = a.length - 1; i > 0; i--){
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function clone(o){ return o == null ? o : JSON.parse(JSON.stringify(o)); }
function formatTpl(tpl, vars){
  return String(tpl == null ? '' : tpl).replace(/\{(\w+)\}/g, function(_, k){
    return (vars && vars[k] != null) ? String(vars[k]) : '';
  });
}
function toast(msg){
  var el = $('#toast');
  if(!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(function(){ el.classList.remove('show'); }, 2200);
}
function downloadJson(obj, filename){
  var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 1000);
}
