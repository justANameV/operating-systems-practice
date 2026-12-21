/* ========================= 题库管理（切换 / 导入 / 导出 / 删除） ========================= */
var PENDING_IMPORT = null; // { bank, validation, raw }

function renderBanks(){
  var app = $('#app');
  var banks = getAllBanks();
  var activeId = CURRENT_BANK ? CURRENT_BANK.config.id : '';

  var warnBar = BankStore.isPersistent() ? ''
    : '<div class="notice-bar">当前浏览器环境不可用 IndexedDB（如受限隐私模式）：导入的自定义题库仅在本次会话内有效，刷新后需重新导入。</div>';

  var cards = banks.map(function(b){
    var cfg = b.config, meta = b.meta;
    var qm = {};
    b.questions.forEach(function(q){ qm[q.id] = q; });
    var st = (cfg.id === activeId) ? S : loadStateForKey(cfg.storageKey, qm);
    var ov = overallStats(st.rec, qm);
    var pendW = Object.keys(st.wrong || {}).filter(function(id){ return !!qm[id] && !st.wrong[id].corrected; }).length;
    var isAct = cfg.id === activeId;
    var builtin = isBuiltinBank(cfg.id);
    var logoBg = (cfg.theme && cfg.theme.accent) ? ' style="background:' + esc(cfg.theme.accent) + '"' : '';

    return '<div class="bank-card' + (isAct ? ' active' : '') + '">'
      + '<div class="bank-card-head">'
      +   '<div class="bank-logo"' + logoBg + '>' + esc(cfg.logo || 'Q') + '</div>'
      +   '<div class="bank-info">'
      +     '<div class="bank-name" title="' + esc(cfg.title) + '">' + esc(cfg.title) + '</div>'
      +     '<div class="bank-id">' + esc(cfg.id) + ' · ' + esc(cfg.storageKey) + '</div>'
      +   '</div>'
      +   '<span class="chip-src' + (builtin ? ' builtin' : '') + '">' + (builtin ? '内置' : '自定义') + '</span>'
      + '</div>'
      + '<div class="bank-stats">'
      +   '<span>共 ' + meta.total + ' 题</span>'
      +   '<span>带答案 ' + meta.answered + '</span>'
      +   (meta.images > 0 ? '<span>配图 ' + meta.images + ' 张</span>' : '')
      +   '<span>已练 ' + ov.seen + '</span>'
      +   '<span>正确率 ' + (ov.acc === null ? '—' : ov.acc + '%') + '</span>'
      +   (pendW > 0 ? '<span style="color:var(--red)">错题 ' + pendW + '</span>' : '')
      + '</div>'
      + '<div class="bank-acts">'
      +   (isAct
            ? '<button class="btn sm primary" disabled>当前使用</button>'
            : '<button class="btn sm primary" data-switch="' + esc(cfg.id) + '">切换到此题库</button>')
      +   '<button class="btn sm" data-export-bank="' + esc(cfg.id) + '">导出 JSON</button>'
      +   (builtin ? '' : '<button class="btn sm ghost danger-text" data-del-bank="' + esc(cfg.id) + '">移除</button>')
      + '</div>'
      + '</div>';
  }).join('');

  var previewHtml = '';
  if(PENDING_IMPORT){
    if(!PENDING_IMPORT.validation.ok){
      previewHtml = '<div class="bank-errors"><b>校验未通过，无法导入：</b><ul>'
        + PENDING_IMPORT.validation.errors.slice(0, 15).map(function(e){ return '<li>' + esc(e) + '</li>'; }).join('')
        + (PENDING_IMPORT.validation.errors.length > 15 ? '<li>…共 ' + PENDING_IMPORT.validation.errors.length + ' 条错误</li>' : '')
        + '</ul></div>';
    }else{
      var pb = PENDING_IMPORT.bank;
      var exist = getBankById(pb.config.id);
      var warnTxt = PENDING_IMPORT.validation.warnings.length
        ? '<div class="hint" style="margin-top:6px;color:var(--amber)">提示：' + esc(PENDING_IMPORT.validation.warnings.slice(0, 3).join('；')) + '</div>'
        : '';
      var conflictTxt = exist
        ? (isBuiltinBank(pb.config.id)
            ? '<div style="margin-top:6px;color:var(--red);font-weight:600">注意：ID「' + esc(pb.config.id) + '」与内置题库冲突，无法覆盖，请修改 config.id 后再导入。</div>'
            : '<div style="margin-top:6px;color:var(--amber);font-weight:600">检测到同名自定义题库「' + esc(pb.config.id) + '」，确认导入将覆盖其题目数据（学习进度保留）。</div>')
        : '';
      previewHtml = '<div class="bank-preview">'
        + '<div><b>校验通过：</b>' + esc(pb.config.title) + '（ID：<code>' + esc(pb.config.id) + '</code>）</div>'
        + '<div class="hint" style="margin-top:4px">共 ' + pb.meta.total + ' 题 · 带答案 ' + pb.meta.answered + ' · 待批改 ' + pb.meta.pending + ' · 分组 ' + pb.groups.length + ' · 内嵌配图 ' + pb.meta.images + ' 张</div>'
        + warnTxt + conflictTxt
        + '<div class="bank-preview-acts">'
        +   ((!exist || !isBuiltinBank(pb.config.id)) ? '<button class="btn primary sm" id="confirmImportBank">确认导入并切换</button>' : '')
        +   '<button class="btn ghost sm" id="cancelImportBank">取消</button>'
        + '</div>'
        + '</div>';
    }
  }

  app.innerHTML = warnBar
    + '<div class="sec-title" style="margin-top:0">可用题库 <small>各题库进度互相独立，切换时自动保存</small></div>'
    + '<div class="bank-grid">' + cards + '</div>'
    + '<div class="sec-title">导入自定义题库 <small>支持标准 BankBundle JSON 或极简 { title, questions } JSON</small></div>'
    + '<div class="card">'
    +   '<div class="bank-drop" id="bankDrop">'
    +     '<b>点击选择或拖拽 JSON 题库文件到此处</b>'
    +     '<div class="hint">导入前会自动执行格式与答案键校验；配图支持 base64 data URI 或 assets 字典。</div>'
    +     '<input type="file" id="bankFileInput" accept=".json,application/json" hidden>'
    +   '</div>'
    +   previewHtml
    +   '<div class="act-row" style="margin-top:14px">'
    +     '<button class="btn sm" id="downloadBankTpl">下载题库 JSON 模板</button>'
    +     '<span class="hint">也可以使用仓库内 build.py 将多份题库直接打包进单个 index.html。</span>'
    +   '</div>'
    + '</div>';

  $$('[data-switch]', app).forEach(function(b){
    b.onclick = function(){
      PENDING_IMPORT = null;
      switchBank(b.dataset.switch);
      toast('已切换至：' + CURRENT_BANK.config.shortName);
    };
  });
  $$('[data-export-bank]', app).forEach(function(b){
    b.onclick = function(){
      var target = getBankById(b.dataset.exportBank);
      if(!target) return;
      var fname = 'quiz-bank-' + target.config.id + '.json';
      downloadJson(target, fname);
      toast('已导出题库：' + fname);
    };
  });
  $$('[data-del-bank]', app).forEach(function(b){
    b.onclick = function(){
      var id = b.dataset.delBank;
      var target = getBankById(id);
      if(!target) return;
      if(!confirm('确定移除自定义题库「' + target.config.title + '」吗？')) return;
      var rmProg = confirm('是否同时清空该题库的学习进度？\n（点“确定”一并清空；点“取消”仅移除题库，以后重新导入同名 ID 可恢复进度。）');
      removeCustomBank(id, rmProg).then(function(){
        renderNav(); render(); toast('已移除题库');
      });
    };
  });

  function handleFile(file){
    if(!file) return;
    var reader = new FileReader();
    reader.onload = function(){
      try{
        var raw = JSON.parse(reader.result);
        var normalized = normalizeBank(raw, { sourceName: file.name });
        var validation = validateBank(normalized);
        PENDING_IMPORT = { bank: normalized, validation: validation, raw: raw };
        renderBanks();
      }catch(e){
        PENDING_IMPORT = { bank: null, validation: { ok: false, errors: ['JSON 解析失败：' + (e.message || '格式错误')], warnings: [] } };
        renderBanks();
      }
    };
    reader.onerror = function(){ toast('读取文件失败'); };
    reader.readAsText(file, 'utf-8');
  }

  var drop = $('#bankDrop');
  var inp = $('#bankFileInput');
  drop.onclick = function(){ inp.click(); };
  inp.onchange = function(){
    if(this.files && this.files[0]) handleFile(this.files[0]);
    this.value = '';
  };
  drop.ondragover = function(e){ e.preventDefault(); drop.classList.add('dragover'); };
  drop.ondragleave = function(){ drop.classList.remove('dragover'); };
  drop.ondrop = function(e){
    e.preventDefault();
    drop.classList.remove('dragover');
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if(f) handleFile(f);
  };

  if($('#confirmImportBank')){
    $('#confirmImportBank').onclick = function(){
      if(!PENDING_IMPORT || !PENDING_IMPORT.raw) return;
      installCustomBank(PENDING_IMPORT.raw).then(function(res){
        if(!res.ok){
          toast((res.errors && res.errors[0]) || '导入失败');
          return;
        }
        var targetId = res.bank.config.id;
        PENDING_IMPORT = null;
        switchBank(targetId);
        toast(res.persisted ? '题库已导入并切换' : '题库已导入（当前会话有效）');
      });
    };
  }
  if($('#cancelImportBank')){
    $('#cancelImportBank').onclick = function(){ PENDING_IMPORT = null; renderBanks(); };
  }
  $('#downloadBankTpl').onclick = function(){
    downloadJson(getBankTemplateBundle(), 'quiz-bank-template.json');
    toast('已下载模板：quiz-bank-template.json');
  };
}
