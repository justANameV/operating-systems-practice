const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'src', 'js');

function createHarness() {
  const store = {};
  const localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    setTimeout,
    clearTimeout,
    localStorage,
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    APP_META: { v: 1, activeBankId: 'os', theme: 'light' },
    CURRENT_BANK: { config: { id: 'os', labels: { group: '章节组', assignment: '作业' } }, meta: { total: 2, answered: 2, pending: 0 } },
    KEY: 'test_state_v1',
    QM: {},
    ASSETS: {},
    TYPE_CLASS: { '单选题': 'b-single', '填空题': 'b-fill', '简答题': 'b-short' },
    SUBJ_TYPES: { '简答题': 1 },
    lsGet: (k) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } },
    lsSet: (k, v) => { localStorage.setItem(k, JSON.stringify(v)); return true; },
    lsRemove: (k) => { localStorage.removeItem(k); return true; },
    savePractice: () => {},
    renderPracticeQuestion: () => {},
    toast: () => {},
  };
  vm.createContext(ctx);
  for (const file of ['00-utils.js', '01-schema.js', '04-state.js', '05-question-utils.js', '14-backup.js']) {
    const code = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  }
  return { ctx, store };
}

test('esc() escapes HTML special characters and formatTpl() keeps plain text', () => {
  const { ctx } = createHarness();
  assert.equal(ctx.esc(`<script>"x"&'y'</script>`), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
  assert.equal(ctx.formatTpl('共 {total} 题，{answered} 带答案', { total: 10, answered: 8 }), '共 10 题，8 带答案');
});

test('image URL allowlist and renderRichText XSS safety', () => {
  const { ctx } = createHarness();
  const safePng = 'data:image/png;base64,iVBORw0KGgo=';
  ctx.ASSETS = { 'fig1.png': safePng };

  assert.equal(ctx.isSafeImageDataUrl(safePng), true);
  assert.equal(ctx.isSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(ctx.isSafeImageDataUrl('javascript:alert(1)'), false);

  const html1 = ctx.renderRichText('看图 <x> ![图1](asset:fig1.png) 结束');
  assert.ok(html1.includes('&lt;x&gt;'));
  assert.ok(html1.includes('<img class="q-img" src="' + safePng + '" alt="图1"'));

  const htmlExt = ctx.renderRichText('![外链](https://evil.example/a.png)');
  assert.ok(!htmlExt.includes('<img'));
  assert.ok(htmlExt.includes('非内嵌图片已跳过'));

  const htmlMiss = ctx.renderRichText('![缺失图](asset:nope.png)');
  assert.ok(htmlMiss.includes('图片缺失'));

  const preview = ctx.plainPreviewHtml('前文![图1](asset:fig1.png)后文<b>!');
  assert.ok(preview.includes('<span class="chip-img">图</span>'));
  assert.ok(preview.includes('&lt;b&gt;!'));
});

test('normalizeBank() & validateBank() handle minimal JSON and catch bad inputs', () => {
  const { ctx } = createHarness();
  const minimal = ctx.normalizeBank({
    id: 'mini',
    title: '极简测试库',
    questions: [
      { id: 'M1', type: '判断题', stem: '1+1=2', answer: { value: '对' } },
      { id: 'M2', type: '单选题', stem: '选A', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], answer: { keys: ['A'] } },
    ],
  });
  const v = ctx.validateBank(minimal);
  assert.equal(v.ok, true);
  assert.equal(minimal.meta.total, 2);
  assert.equal(minimal.meta.answered, 2);
  assert.equal(minimal.questions[0].options.length, 2);
  assert.equal(minimal.config.storageKey, 'quiz_state_mini_v1');

  const bad = ctx.normalizeBank({
    id: 'bad bank',
    title: 'Bad',
    questions: [{ id: 'B1', type: '单选题', stem: 's', options: [{ key: 'A', text: '1' }], answer: { keys: ['A'] } }],
  });
  const vb = ctx.validateBank(bad);
  assert.equal(vb.ok, false);
  assert.ok(vb.errors.length >= 2);
});

test('normFill() and checkFill() handle whitespace, case, fullwidth, and alternates', () => {
  const { ctx } = createHarness();
  const q = {
    type: '填空题',
    hasAnswer: true,
    answer: {
      blanks: [
        { no: 1, alts: ['1'] },
        { no: 2, alts: ['wait(s)', 'P(s)'] },
      ],
    },
  };
  assert.equal(ctx.normFill('  WAIT（s）； '), 'wait(s)');
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.checkFill(q, [' 1 ', 'Wait（s）;']))), { blanks: [true, true], ok: true });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.checkFill(q, ['1', 'p(s)']))), { blanks: [true, true], ok: true });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.checkFill(q, ['2', 'wait(s)']))), { blanks: [false, true], ok: false });
});

test('grade() and regrade() roll back stats & wrong book cleanly without double counting', () => {
  const { ctx } = createHarness();
  ctx.QM = { Q1: { id: 'Q1', type: '简答题', stem: 's' } };
  ctx.S = ctx.defaultState();
  ctx.PS = { list: ['Q1'], idx: 0, title: 't', states: {}, results: {} };

  const st = { phase: 'answering', snapshot: ctx.snap('Q1'), ok: null };
  ctx.grade('Q1', false);
  assert.equal(ctx.S.rec.Q1.seen, 1);
  assert.equal(ctx.S.rec.Q1.wrong, 1);
  assert.equal(ctx.S.wrong.Q1.count, 1);
  assert.equal(ctx.S.wrong.Q1.corrected, false);
  assert.equal(ctx.pendingWrongCount(), 1);

  // 改判为答对
  ctx.regrade({ id: 'Q1' }, st, true);
  assert.equal(ctx.S.rec.Q1.seen, 1);
  assert.equal(ctx.S.rec.Q1.correct, 1);
  assert.equal(ctx.S.rec.Q1.wrong, 0);
  assert.equal(ctx.S.wrong.Q1, undefined);
  assert.equal(ctx.pendingWrongCount(), 0);

  // 再改判回答错
  ctx.regrade({ id: 'Q1' }, st, false);
  assert.equal(ctx.S.rec.Q1.seen, 1);
  assert.equal(ctx.S.rec.Q1.wrong, 1);
  assert.equal(ctx.S.wrong.Q1.count, 1);
  assert.equal(ctx.pendingWrongCount(), 1);
});

test('sanitizeState() & pendingWrongCount() guard against orphan IDs and bad practice', () => {
  const { ctx } = createHarness();
  ctx.QM = { Q1: { id: 'Q1' } };
  const s = ctx.sanitizeState({
    rec: { Q1: { seen: 1, correct: 1, wrong: 0 } },
    wrong: {
      Q1: { count: 1, corrected: false, at: 1 },
      GONE: { count: 2, corrected: false, at: 2 },
    },
    favs: ['Q1', 'GONE'],
    practice: { list: ['GONE', 'Q1'], idx: 5, states: {}, results: {} },
  }, ctx.QM);
  ctx.S = s;
  assert.equal(s.practice.list.length, 1);
  assert.equal(s.practice.list[0], 'Q1');
  assert.equal(s.practice.idx, 0);
  assert.equal(ctx.pendingWrongCount(), 1);
  assert.deepEqual(Array.from(ctx.orphanWrongIds()), ['GONE']);
  assert.deepEqual(Array.from(ctx.orphanFavIds()), ['GONE']);
});

test('computeMockMeta() computes totals and shortage flags dynamically', () => {
  const { ctx } = createHarness();
  const mockCfg = {
    enabled: true,
    minutes: 30,
    sections: [
      { id: 's', label: '单选', match: { types: ['单选题'] }, mode: 'auto', count: 3, points: 5 },
      { id: 'j', label: '简答', match: { subjective: true }, mode: 'self', count: 2, points: 10 },
    ],
  };
  const qs = [
    { id: '1', type: '单选题', hasAnswer: true },
    { id: '2', type: '单选题', hasAnswer: false },
    { id: '3', type: '简答题', hasAnswer: true },
    { id: '4', type: '简答题', hasAnswer: true },
  ];
  const mm = ctx.computeMockMeta(mockCfg, qs, { '简答题': 1 });
  assert.equal(mm.totalPoints, 35);
  assert.equal(mm.objPoints, 15);
  assert.equal(mm.subjPoints, 20);
  assert.equal(mm.rows[0].available, 1);
  assert.equal(mm.rows[0].drawCount, 1);
  assert.equal(mm.rows[0].shortage, true);
  assert.equal(mm.rows[1].shortage, false);
});

test('parseProgressPayload() supports legacy os-exam-quiz, v2 single/all, and bare state', () => {
  const { ctx } = createHarness();
  const active = { config: { id: 'custom' } };
  const legacy = ctx.parseProgressPayload({ app: 'os-exam-quiz', version: 1, state: { rec: {} } }, active);
  assert.equal(legacy.kind, 'single');
  assert.equal(legacy.bankId, 'os');
  assert.equal(legacy.legacy, true);

  const v2Single = ctx.parseProgressPayload({ app: 'quiz-framework', scope: 'single', bankId: 'cn', state: { rec: {} } }, active);
  assert.equal(v2Single.kind, 'single');
  assert.equal(v2Single.bankId, 'cn');

  const v2All = ctx.parseProgressPayload({ app: 'quiz-framework', scope: 'all', banks: { os: { state: { rec: {} } } } }, active);
  assert.equal(v2All.kind, 'all');

  const bare = ctx.parseProgressPayload({ rec: {} }, active);
  assert.equal(bare.kind, 'single');
  assert.equal(bare.bankId, 'custom');

  assert.equal(ctx.parseProgressPayload({ foo: 'bar' }, active).kind, 'invalid');
});

test('generated index.html embedded script passes node --check', () => {
  const htmlPath = path.join(ROOT, 'index.html');
  assert.ok(fs.existsSync(htmlPath), 'index.html should exist');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, 'should have exactly one inline app script');
  const tmpJs = path.join(ROOT, 'tests', '_app_syntax_check.js');
  fs.writeFileSync(tmpJs, scripts[0][1], 'utf8');
  try {
    execFileSync(process.execPath, ['--check', tmpJs], { stdio: 'pipe' });
  } finally {
    fs.unlinkSync(tmpJs);
  }
});
