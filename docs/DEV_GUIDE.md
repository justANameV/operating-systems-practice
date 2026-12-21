# 开发与修改指南（DEV_GUIDE）

> 面向准备动手改本项目的开发者 / agent。架构全貌见 [`ARCHITECTURE.md`](ARCHITECTURE.md)，字段与存储结构见 [`DATA_MODEL.md`](DATA_MODEL.md)。

## 1. 环境与命令

- Python 3.9+（仅标准库）；无 npm / 构建工具 / 第三方包。
- 验证页面只需现代浏览器（Chrome / Edge / Firefox / Safari）；`localStorage`、`<details>` 等基础能力。

```bash
# 默认源文件：data/题库汇总.md
python build.py

# 或显式指定源 Markdown（推荐，源文件无需进仓库）
python build.py "path/to/作业题目与正确答案汇总.md"
```

构建行为：

1. 解析并校验，终端打印 JSON 报告（`total / answered / unanswered / types / groups / assignments / frontMatter`）。
2. 校验失败：打印 `[x] 校验未通过` 及错误列表，退出码 `2`，**不写任何文件**。
3. 成功：写 `data/questions.json`（`indent=1`），再把压缩 JSON 注入 `template.html` 的 `__QUESTIONS_JSON__` 写成 `index.html`。

可选：只检查内嵌脚本语法（需 Node.js，不依赖浏览器）：

```bash
python - <<'PY'
import re, pathlib
h = pathlib.Path('index.html').read_text(encoding='utf-8')
s = re.findall(r'<script>(.*?)</script>', h, re.S)[0]
pathlib.Path('_app_check.js').write_text(s, encoding='utf-8')
PY
node --check _app_check.js && rm _app_check.js
```

**仓库当前没有自动化测试套件**，功能验证依赖 §2 的人工验收清单（可选：用无头 Chrome + CDP 写一次性脚本自动过一遍，但不要提交临时脚本/截图）。

## 2. 人工验收清单（改动后逐项过）

打开 `index.html`（Chrome，F12 Console 保持无红色报错）：

1. **首页**：副标题/说明数字取自 `RAW.meta`（题量、带答案、待批改）；有存档时出现"继续练习（已答 x / n）"。
2. **设置与练习**
   - 章节组 / 作业 / 题型 / 知识点 / 范围 / 顺序筛选联动正确，`#pfCount` 随条件变化。
   - 分别做一题：单选（点错→红反馈+正确答案）、判断、多选（少选/多选判错、全对判对）、填空（正确+错误+一键改判）、简答/论述（展开参考答案→自评会了/没会→切换改判）、待批改客观题（不自动判分→展开作答参考→自评）。
   - 上一题/下一题回看：已答题保留选中/对错高亮/反馈条/解析；题卡面板题号颜色正确；滑块与题号点击跳转正确。
   - 刷新页面（练习中）：自动回到同一题、同一作答状态、题卡开启状态保留；暂存退出→首页显示继续按钮→刷新后仍可继续；"新的练习"显示恢复条；放弃后存档清空、设置页为普通状态。
   - 完成练习：有未答会有确认；总结页答对/答错/未作答数字正确；重做错题/重做未作答/再来一组可用；完成后 `S.practice === null`。
3. **错题本 / 收藏 / 统计**
   - 答错与自评没会进入错题本并带角标；重做答对或自评会了→"已订正"置灰保留（只在未订正 tab 消失）；再答错恢复未订正；手动移除正常；查看答案/解析展开正常。
   - 收藏切换、列表、练这题/全部收藏正常；统计页各项数字与作答一致；清空进度后恢复初始但保留主题（light/dark）。
4. **模拟考**（可先在设置页关计时，再开计时验证 120:00 倒计时）
   - 抽到 30 题（20 单选 + 5 判断 + 5 主观题），全部 `hasAnswer=true`，不含待批改题。
   - 答题中刷新→回首页→点"模拟考"能续答（答案、标记、题号导航保留）；不显示对错；主观题文本刷新保留。
   - 交卷：未答提醒；自动判分正确（单/判各 2 分）；未作答不进错题本/作答统计；主观题自评 0–10 滑块实时更新总分；≥6 记正确、<6 且已作答进错题本；未作答且 0 分不记录。
   - 保存成绩后出结果页（总分、客观/主观、逐题回顾）；历史成绩列表可点开回顾；超出 50 条会丢弃最旧；`recentMocks` 保留最近 2 组。
   - 计时到 0 自动交卷（在模拟考页内直接进入阅卷；在别的页面则只交卷并提示，回模拟考页进入阅卷）。
5. **导入 / 导出**：导出文件含未完成练习存档；清空或换浏览器后导入可恢复进度并自动进入练习现场（若存档存在）；非法文件提示"导入失败：文件格式不正确"；旧主题在不合法时保留。
6. **外观**：浅色/深色下文字、徽章、选项、反馈条、进度条对比正常；390px 左右窄屏下首页、设置、题卡、答题、模拟考、统计无横向滚动条。

## 3. 修改前必读的"真相来源"

- 改页面/逻辑：改 `template.html`（**不要改 `index.html`**，它是生成物；重新构建会覆盖其排版差异）。
- 改题库/解析：改源 Markdown 与/或 `build.py`，然后重跑构建。
- 改数据字段/存档：同步 `build.py`、`template.html`、`docs/DATA_MODEL.md`；必要时提升 `S.v` 并在 `loadState()` / `importProgressFile()` 兼容旧数据。
- 改文档：日常改动后更新对应 `docs/` 的函数索引/字段表，保持 AGENTS/README 链接有效。

## 4. 常见改动 Playbook

### 4.1 更新题库（最常用）

1. 修改源 Markdown（字段格式见 `docs/DATA_MODEL.md` §1）；如题目数量/答案数变化，更新其 front matter 的 `questions_total` / `questions_with_verified_answer` / `questions_pending_grading`（若存在则会被强校验）。
2. `python build.py "path/to/源.md"`，确认报告数字与终端 `[ok]`。
3. 人工检查受影响题目（题干、选项、答案、解析、知识点）。
4. 提交时源 Markdown 是否入库按版权与团队约定决定；`data/questions.json` 与 `index.html` 是构建产物，正常一起提交以更新 Pages。

### 4.2 改模拟考配比 / 分值

当前配比与分值：**单选 20×2=40，判断 5×2=10，主观 5×10=50，满分 100，默认 120 分钟**。它不是集中配置的，改动需同步以下位置（在 `template.html` 内搜索）：

| 位置 | 现状 |
| --- | --- |
| 顶层常量 | `MOCK_SINGLE = 20, MOCK_JUDGE = 5, MOCK_SUBJ = 5, MOCK_MINUTES = 120` |
| `renderMockSetup()` 规则表与提示 | 表行用 `× 2 分`/`× 10 分` 和 `MOCK_* * 2` / `MOCK_* * 10` 计算；提示含"满分 100 分"、历史成绩 `/ 100`、"最近 2 次…（1/4）"静态文案 |
| `mockStart()` | 三个池子分别抽 `MOCK_SINGLE / MOCK_JUDGE / MOCK_SUBJ`；`weightedPick` 内权重 `0.25`（近期题） |
| `submitExam()` | 客观题每题 `var sc = 2;`（硬编码）→ 改客观每题分值要改这里 |
| `renderExamGrading()` | 客观得分 `/ 50 分`、主观 `0–10`、`≥6` 掌握线、底部 `/ 100`、说明文案 |
| `finishExamBtn` 处理器 | 主观 `grade(id, sc>=6)`、记录 `used`、`mockHistory > 50`、`recentMocks.slice(-2)` |
| `renderExamResult()` | 总 `/ 100`、客观/主观 `/ 50`、逐题 `+2/+0`、`自评 x / 10`、`attempted && sc>=6` |
| 其他 | `mockHistory` 展示切片 `slice(0,8)`（设置页）/`slice(0,10)`（统计页）；首页/README/文档中的配比说明 |

改完务必按 §2 第 4 项全过一遍。

### 4.3 改判分规则 / 难度阈值

- 判分模式判定：`gradeMode(q)`（`fill` / `auto` / `self`）。
- 客观题判对：`correctKeys(q)` 与作答集合比较；单选/判断在 `bindPracticeBody` 的 `.opt` 点击分支；多选在 `#submitMulti` 分支。
- 填空归一化：`normFill(s)`（去空白、小写、全角括号/分号归一、去尾分号）；判定在 `bindPracticeBody` 的 `#submitFill`。（不支持多空顺序打乱或同音字。）
- 自评：`selfAreaHtml()`（文案与按钮）、`selfChoose()`（首次判分/改判）、`regrade()`（快照回滚改判）。
- 统计/错题本写入：只走 `grade(id, ok)`。若新增"部分得分"概念，需要扩展 `rec` 字段与展示（`overallStats`、`renderStats`、`renderHome` 等），并同步 DATA_MODEL。
- 注意 `grade()` 每次调用会使 `rec.seen + 1`；不要在渲染或提示路径里误调用。任何"回退上一次判定"必须 `restore(snapshot)` 后重判。

### 4.4 加一个筛选项（例：按难度）

1. `template.html`：
   - `PF` 默认值加字段（如 `diff: ''`）；
   - `renderPracticeSetup()` 里加 `<select id="pfDiff">`（放在 `.setup-grid` 某格），绑定 `onchange` 更新 `PF.diff` 并 `refresh()`（`#pfCount` 与按钮可用状态靠它更新）；
   - `pfList()` 增加对应 `filter` 条件；
   - `pfTitle()` 视需要把条件拼进标题；
   - 若"范围"需要新枚举，改 `scopeOpts` 与 `pfList()` 的 scope 分支。
2. 如果条件需要持久化到题库，按 4.1 改 `build.py` 与源数据；若只是用户存档偏好，可加进 `S.prefs`（同时 `loadState` / `importProgressFile` 兜底）。
3. 更新 `docs/`。

### 4.5 加一个题型（例如让"连线题"走自评）

1. `build.py`：`known_types` 加入新题型；`parse_answer()` 增加对应分支（返回结构化答案，或对主观类直接 `{text}`）；`SUBJECTIVE_TYPES/OBJECTIVE_TYPES` 按需要加入；校验分支补对应规则；同步 `docs/DATA_MODEL.md`。
2. `template.html`：
   - `TYPE_ORDER` 加题型（设置页下拉与统计表自动出现）；
   - `TYPE_CLASS` 加徽章类并写对应 CSS（`.b-xxx` 的浅色/深色配色；可直接复用现有类）；
   - 主观类把题型加入 `SUBJ_TYPES`（进入模拟考主观池；`userAnsText` 等按它判断）；客观类需改 `gradeMode(q)`、`correctKeys(q)`、`answerText(q)`、练习/模拟考的选项渲染与判分分支（`optionsHtml`、`bindPracticeBody`、`renderExamRunning`、`submitExam`）；
   - `renderPracticeSummary`/`renderExamResult` 里针对主观题型的 `type==='简答题'||...` 判断可改用 `SUBJ_TYPES[q.type]` 减少硬编码；
   - 若新题型有独特交互（非选项/填空/文本域），另加渲染与绑定分支。
3. 重跑构建 + 全量验收。

### 4.6 加一个导航页 / 视图

1. 模板头部 `<nav id="nav">` 加 `<button data-view="xxx">名称</button>`；
2. `render()` 增加分支调用 `renderXxx()`（该函数负责写 `#app.innerHTML` 并绑定事件）；
3. `renderNav()` 无需改（遍历所有 `data-view`），但若该页需要角标可加逻辑；
4. `go('xxx')` 会自动记录 `S.lastView` 并在离开 mock 时清 `MR`；如需进入时恢复某状态，在 `go()` 加钩子；
5. 样式沿用 `.card` / `.sec-title` / `.btn` / `.empty` 等现有类；
6. 更新 `docs/ARCHITECTURE.md` 视图路由与函数索引。

### 4.7 改 localStorage 状态（存档结构）

同时检查/修改：

- `defaultState()`（默认值）
- `loadState()`（对旧数据/外部数据的兜底；如需迁移在这里做）
- `save()` 无需改（整体序列化）
- 使用/展示该字段的渲染函数（首页/统计/设置/错题本等）
- `importProgressFile()`（数组/对象兜底 + 导入后恢复逻辑）
- `renderStats()` 的 `#resetBtn` 处理器（`S = defaultState(); 保留 theme`）
- `init()` 的自动续练习条件与 `PS` 恢复补字段
- `docs/DATA_MODEL.md`、`AGENTS.md` 铁律

### 4.8 改样式 / 主题

- 颜色、圆角、阴影全部走 `template.html` 顶部 `:root` CSS 变量；深色在 `[data-theme="dark"]` 覆盖同名变量；新增颜色请两套都定义。
- 布局断点只有 `@media (max-width:800px)`；窄屏改动需保证 `document.documentElement.scrollWidth <= 视口宽`。
- 渲染函数里尽量只引用语义类（`.card`/`.badge`/`.btn primary` 等），避免内联颜色；`--on-accent` 等变量用于按钮对比度。

### 4.9 清理 / 公开仓库注意事项

- 本仓库面向公开访问：不要提交本机路径、姓名/学号、账号、临时测试脚本、截图、个人目录结构。
- `build.py` 的默认源文件是仓库内 `data/题库汇总.md`（可选），不要写回个人绝对路径；命令行传入路径即可。
- 文档和页面文案保持中性；修改 README 时不要把个人使用经历写进去。
- 提交前：`git status` / `git diff --stat` 核对没有误提交 `_*.js`、`data/shots/`、个人文件。

## 5. 已知坑（Gotchas）

1. **`index.html` 是生成物**：任何对 `index.html` 的手改都会在下次 `build.py` 时丢失；外部格式化工具产生的排版差异也以 `template.html` 重建结果为准。
2. **题卡/回看是状态驱动的**：回看已答题只展示 `PS.states[qid]` 里保存的状态；新增交互时别忘了把中间输入同步进 `st.*` 并 `savePractice()`，否则刷新或切题会丢。
3. **改判必须用快照**：`regrade()` 用 `restore(st.snapshot)` 回滚后才 `grade`；不要直接再调 `grade`（会重复计数、错题次数+1）。首次判分前必须 `st.snapshot = snap(q.id)`。
4. **`grade()` 里带 `save()`**，但 `PS` 的改动不会被它保存：判分后还要 `savePractice()`。
5. **练习存档清空时机**：完成练习（`finishPractice`）与放弃（`abandonPractice`）都会把 `S.practice` 置 `null`；已作答的判定结果仍保留在 `S.rec` / `S.wrong`，不会回滚。
6. **刷新自动续做只对练习生效**：`init()` 仅在 `S.lastView==='practice'` 时进练习；模拟考刷新后停在首页，点击"模拟考"再由 `renderMock()` 恢复（`S.exam` 仍在）。
7. **模拟考计数规则**：未作答客观题只在 `ex.results` 记 `{skipped:true,score:0}`，**不调用 `grade`**；主观题未写文本且自评 0 同样不记统计。这样不会因大量留白污染错题本。
8. **硬编码内容**：
   - 分值与阈值：`var sc = 2`（客观每题）、`/ 50`、`/ 100`、`0–10`、`>=6`、`+2/+0`、`× 2 分`、`× 10 分`（多处，见 §4.2）。
   - 上限/切片：`mockHistory` 上限 50、`recentMocks` 保留 2、历史展示 8/10 条、`weightedPick` 权重 0.25。
   - 题库特定文案：首页 hero 与设置页复选框里写有 `A02`、`A01` 字样（换题库时同步改 `template.html` 中这两处；`init()` 的副标题已动态）。
   - `renderExamResult` 中主观 vs 客观判断部分用 `SUBJ_TYPES[q.type]`，但总结页错题展示里仍有 `type==='简答题'||...` 的枚举。
9. **渲染会重置滚动与 DOM**：题卡切换、选项点击都会整块重绘；需要保持位置的分支已手动 `window.scrollTo(0,y)`（练习多选/无答案客观选项、模拟考选项）。新增交互若在输入过程中整块重绘，会丢焦点/光标，应只更新局部 DOM 或先把值写回状态。
10. **选项 / 题型比较用严格相等**：题型字符串、字母 key、判断题 `"对"/"错"` 都是硬编码中文/大写字母；修改题库时保持这些字面量一致，或同步改比较代码。
11. **`PF` / `WTab` / `MR` 不持久化**；`PF` 每次回到设置页保留上次条件（内存），刷新后回到默认。`PS.showCard` 则在未完成练习里会持久化。
12. **进度条宽度**：`renderPracticeQuestion` 用 `idx / n` 计算（第一题 0%），属于纯展示细节，改公式不影响逻辑。
13. **不使用 `eval` / 不拼接未转义 HTML**：新增模板时，数据部分统一 `esc()`；属性值也要 `esc()`。`innerHTML` 里的动态 id（如 `sv-<qid>`）用 `esc(id)`；题号本身由解析保证形如 `A10-Q01`。
14. **时间计算**：`ps.elapsedMs` 只统计"打开页面且发生保存动作之间"的活跃时间，页面关闭期间不算；模拟考 `used` 是考试墙钟时长（`submittedAt - startedAt`），自评阅卷时间不计入。
15. **`localStorage` 满了/不可用**：`save()` `catch` 后 toast 提示但内存状态仍生效；刷新会丢。测试时注意隐私模式/禁用存储场景。

## 6. 文档维护约定

- 改了函数名/增删函数：更新 `docs/ARCHITECTURE.md` §8 函数索引（以分区 + 函数职责为主，行号不要写死）。
- 改了题库字段/状态字段/导入格式：更新 `docs/DATA_MODEL.md` 对应表与样例。
- 改了构建参数/校验/命令：更新 `AGENTS.md`、本文档 §1 与 `README.md` 的"更新题库"。
- 对外功能变化：更新 `README.md`（保持脱敏、中性、面向用户）。
