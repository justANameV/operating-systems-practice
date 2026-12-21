# 架构说明（ARCHITECTURE）

> 面向需要理解或修改本项目的开发者 / agent。数据契约见 [`DATA_MODEL.md`](DATA_MODEL.md)，改动步骤与验收见 [`DEV_GUIDE.md`](DEV_GUIDE.md)，制作新题库见 [`BANK_AUTHORING.md`](BANK_AUTHORING.md)。

## 1. 定位与约束

- **形态**：单文件静态网页（`index.html`），可直接 `file://` 双击打开或部署到 GitHub Pages。零后端、零账号、零 npm、零外部依赖、零网络请求。
- **多题库架构（方案 2）**：
  - **构建期内置**：`build.py` 将 `banks/<id>/` 下的配置、题目和 `assets/` 配图（自动转 base64）内联进 `index.html` 的 `<script id="banks-data">`。
  - **运行期导入**：浏览器「题库」页支持导入自定义 `.json` 题库，经 `validateBank()` 校验后写入 IndexedDB（不可用时降级为会话内存态）。
  - **进度隔离**：每个题库拥有独立 `localStorage` 键（`bank.config.storageKey`；OS 固定保留 `os_quiz_state_v1`）。
- **默认内置题库**：《操作系统原理》（370 题 / 370 已验证答案 / 6 章节组 / 12 份作业 / 17 张 PNG 配图）。

## 2. 构建与运行数据流

```mermaid
flowchart TB
    subgraph Build["构建期 (Python 3.9+ 标准库)"]
        MD["源 Markdown<br/>（可选输入）"] -->|"tools/parsers/os_md.py"| QJSON["banks/os/questions.json<br/>+ banks/os/assets/*.png"]
        CFG["banks/*/bank.json"] --> PY["build.py<br/>校验 + 图片 base64 内联 + 打包"]
        QJSON --> PY
        SRC["src/index.html<br/>src/css/*.css<br/>src/js/*.js"] --> PY
        PY --> HTML["index.html<br/>（单文件成品）"]
    end

    subgraph Runtime["运行期 (浏览器)"]
        HTML --> BM["BankManager<br/>内置 BANKS + IndexedDB 自定义库"]
        IMP["导入自定义 JSON 题库"] -->|"validateBank()"| IDB["IndexedDB<br/>quiz_framework_banks_v1"]
        IDB --> BM
        BM --> CTX["当前题库上下文<br/>QM / GROUPS / ASGS / ASSETS / MOCK_CFG"]
        CTX --> LS["localStorage[bank.storageKey]<br/>单题库进度 S"]
        CTX --> UI["首页 / 练习 / 模拟考 / 错题 / 收藏 / 统计 / 题库"]
    end
```

## 3. 模块划分与源码索引

### 3.1 `src/css/`

| 文件 | 职责 |
| --- | --- |
| `tokens.css` | `:root` 与 `[data-theme="dark"]` 语义颜色变量、圆角、阴影 |
| `base.css` | 全局重置、顶栏、导航、按钮、卡片、`toast`、`notice-bar` |
| `views.css` | 首页、练习设置、错题/收藏、统计表、题库管理卡片与拖拽导入区 |
| `quiz.css` | 题卡、选项、填空、自评、题卡面板、总结页、配图 `.q-img` 与放大预览 `.img-lightbox` |
| `mock.css` | 模拟考工具条、倒计时、题号网格、规则表、主观阅卷滑块、回顾折叠项 |
| `responsive.css` | `@media (max-width:800px)` 移动端窄屏适配 |

### 3.2 `src/js/`（按文件名顺序包裹进单一 IIFE）

| 文件 | 主要函数 / 对象 | 职责 |
| --- | --- | --- |
| `00-utils.js` | `$`, `$$`, `esc`, `isPlainObj`, `pad2`, `fmtClock`, `fmtDur`, `fmtDate`, `shuffle`, `clone`, `formatTpl`, `toast`, `downloadJson` | 通用工具与安全下载 |
| `01-schema.js` | `BANK_ID_RE`, `SAFE_IMG_DATA_RE`, `DEFAULT_TYPES`, `DEFAULT_MOCK`, `isValidBankId`, `isSafeImageDataUrl`, `defaultBankConfig`, `normalizeQuestion`, `normalizeBank`, `validateBank`, `sectionMatches`, `computeMockMeta` | 题库规范化、前后端一致校验、模拟考元数据计算 |
| `02-storage.js` | `APP_META_KEY`, `lsGet`, `lsSet`, `lsRemove`, `BankStore` | `localStorage` 安全包装与 IndexedDB 异步存储（带内存降级） |
| `03-bank-manager.js` | `BUILTIN_BANKS`, `CUSTOM_BANKS`, `BANK_MAP`, `APP_META`, `loadAppMeta`, `saveAppMeta`, `getAllBanks`, `isBuiltinBank`, `getBankById`, `readHashBankId`, `writeHashBankId`, `resolveInitialBankId`, `setActiveBankContext`, `switchBank`, `loadCustomBanks`, `installCustomBank`, `removeCustomBank`, `getBankTemplateBundle` | 题库注册、切库生命周期、`#bank=<id>` hash 同步、自定义库导入/移除与模板生成 |
| `04-state.js` | `defaultState`, `defaultPF`, `sanitizeState`, `loadStateForKey`, `loadState`, `save`, `recOf`, `grade`, `snap`, `restore`, `regrade`, `toggleFav`, `pendingWrongCount`, `orphanWrongIds`, `orphanFavIds`, `resetCurrentBankState` | 单库状态管理、唯一判分写入口与不可变快照幂等改判、缺题 ID 过滤 |
| `05-question-utils.js` | `safeQ`, `gradeMode`, `correctKeys`, `optText`, `keysText`, `answerText`, `normFill`, `checkFill`, `resolveImageSrc`, `renderRichText`, `plainPreviewHtml`, `metaHtml`, `refHtml`, `analysisHtml`, `openLightbox`, `closeLightbox` | 题型判分工具、安全图片富文本渲染、列表 `[图]` 摘要与放大预览 |
| `06-layout.js` | `applyBankAccent`, `applyBankBranding`, `applyTheme`, `renderNav`, `go`, `practiceTick`, `savePractice`, `practiceElapsedSec`, `openNewPracticeSetup` | 动态品牌/主题色、导航角标、视图切换与练习活跃计时 |
| `07-view-home.js` | `overallStats`, `renderHome` | 动态首页 Hero、可选提示卡、章节组卡片与切库胶囊 |
| `08-view-practice-setup.js` | `kpAll`, `pfList`, `pfTitle`, `asgOptionsHtml`, `renderPracticeSetup` | 动态标签练习设置（无作业/知识点/待批改题时自动隐藏对应控件） |
| `09-view-practice.js` | `startPractice`, `getSt`, `jumpPractice`, `prevPractice`, `nextPractice`, `askFinishPractice`, `finishPractice`, `exitPracticeToHome`, `abandonPractice`, `practiceStats`, `renderPractice`, `optionsHtml`, `fillAreaHtml`, `selfAreaHtml`, `cardPanelHtml`, `renderPracticeQuestion`, `bindPracticeBody`, `selfChoose`, `renderPracticeSummary` | 练习会话、回看、题卡、填空/客观/自评交互与总结页 |
| `10-view-mock.js` | `weightedPick`, `examSectionFor`, `renderMock`, `renderMockSetup`, `mockStart`, `examAnswerState`, `renderExamRunning`, `askSubmitExam`, `submitExam`, `renderExamGrading`, `userAnsText`, `renderExamResult` | 完全由 `bank.json` 的 `mock.sections` 驱动的模拟考引擎（支持单选/判断/多选/主观） |
| `11-view-lists.js` | `renderWrong`, `renderFavs` | 错题本与收藏（含缺题 ID 提示与一键清理） |
| `12-view-stats.js` | `renderStats` | 统计报表、模拟考记录、导出全部进度与清空当前题库 |
| `13-view-banks.js` | `renderBanks` | 题库切换、拖拽/选择 JSON 导入、校验预览、导出与删除 |
| `14-backup.js` | `exportProgress`, `exportAllProgress`, `applyImportedStateToBank`, `parseProgressPayload`, `importProgressFile` | v2 单库/全库备份与旧版 `os-exam-quiz` 兼容导入 |
| `99-app.js` | `render`, `init` | 主渲染分发、捕获阶段配图放大监听、`hashchange`、考试定时器、异步加载自定义库 |

## 4. 关键机制说明

### 4.1 题库切换生命周期（`switchBank(id)`）
1. 先结算并保存旧题库的进行中练习（`savePractice()`）或普通状态（`save()`）。
2. 刷新全局上下文变量（`CURRENT_BANK` / `RAW` / `QS` / `QM` / `GROUPS` / `ASGS` / `ASSETS` / `TYPE_ORDER` / `TYPE_CLASS` / `SUBJ_TYPES` / `MOCK_CFG` / `KEY`）。
3. 载入新题库进度并重置内存态 `PS` / `MR` / `PF` / `WTab`；同步 `APP_META.activeBankId` 与 URL hash `#bank=<id>`。
4. 若新题库上次停留在未完成练习中，自动恢复 `PS` 并进入 `practice` 视图，否则进入首页。
5. 调用 `applyBankBranding()`（更新 `document.title`、Logo、标题、副标题与 `--accent`/`--accent2`）、`applyTheme()`、`renderNav()`、`render()`。

### 4.2 图片安全渲染与放大预览
- 仅允许 `asset:<key>`（映射到 `ASSETS[key]`）与白名单 MIME 的 `data:image/(png|jpeg|jpg|gif|webp|bmp);base64,...` 渲染为 `<img>`；**禁止** `data:image/svg+xml`、`javascript:` 与外部 HTTP(S) 图片。
- 图片周围的所有文本仍经过 `esc()` 转义。
- `#app` 在**捕获阶段**（`useCapture = true`）监听 `.q-img[data-zoom]` 点击，先拦截事件再打开 `#imgLightbox`，避免点击选项内配图时误触选项作答。
- 深色模式下 `.q-img` 与 `.img-lightbox img` 统一保留白色衬底，确保黑线原理图与公式图清晰可读。

### 4.3 幂等改判快照（`regrade()`）
- 首次判分前写入 `st.snapshot = snap(q.id)`，此后**不再覆盖** `st.snapshot`。
- 每次改判都先 `restore(q.id, st.snapshot)` 回到首次判分之前，再按新结果调用一次 `grade(q.id, newOk)`。无论用户在「会了 / 没会」或填空改判之间反复切换多少次，`S.rec[id].seen` 始终只增加 1 次。

### 4.4 视图路由
```text
render() → home     : renderHome()
         → practice : 未完成 → renderPracticeQuestion()
                      已完成 → renderPracticeSummary()
                      其他   → renderPracticeSetup()
         → mock     : MR 有值 → renderExamResult(MR)
                      未交卷  → 超时? submitExam(true) : renderExamRunning()
                      已交卷  → renderExamGrading()
                      其他    → renderMockSetup()
         → wrong    : renderWrong()
         → favs     : renderFavs()
         → stats    : renderStats()
         → banks    : renderBanks()
```
