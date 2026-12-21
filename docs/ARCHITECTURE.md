# 架构说明（ARCHITECTURE）

> 面向需要理解或修改本项目的开发者 / agent。数据字段与存储结构见 [`DATA_MODEL.md`](DATA_MODEL.md)，改动步骤与坑见 [`DEV_GUIDE.md`](DEV_GUIDE.md)。

## 1. 定位与约束

- **形态**：单文件静态网页（`index.html`），可直接 `file://` 双击打开，也可原样放到 GitHub Pages。无后端、无账号、无云同步、无第三方库、无网络请求。
- **题库**：370 题，来源为课程作业汇总 Markdown。360 题带参考答案（可自动判分或对照自评），10 题处于"待批改"状态（仅有待批改的作答参考，不自动判分、不进入模拟考抽题池）。
- **技术栈**：原生 ES5 风格 JavaScript + CSS3 + 一个 Python 3 标准库构建脚本。所有 JS 在一个 IIFE 内，DOM 通过 `innerHTML` 模板字符串重建并在每次渲染后重新绑定事件。
- **持久化**：进度全部保存在浏览器 `localStorage`（键 `os_quiz_state_v1`）；用户可导出/导入 JSON 文件迁移。

## 2. 仓库结构与数据流

```mermaid
flowchart LR
    MD["源 Markdown<br/>（作业题目与正确答案汇总）"] -->|"python build.py &lt;src&gt;"| PY["build.py<br/>解析 + 校验"]
    PY -->|"写 data/questions.json"| JSON["题库 JSON<br/>（indent=1，可读）"]
    PY -->|"替换 __QUESTIONS_JSON__ 占位符"| HTML["index.html<br/>（单文件成品）"]
    TPL["template.html<br/>页面源码"] -->|"template.replace"| HTML
    JSON -.->|"同样的数据，压缩后内嵌"| HTML
```

| 路径 | 角色 | 是否手改 |
| --- | --- | --- |
| `template.html` | 唯一页面源码：HTML 骨架、全部 CSS、全部 JS、`__QUESTIONS_JSON__` 占位符 | ✅ 改页面只改这里 |
| `build.py` | 解析源 Markdown → 校验 → 写 `data/questions.json` 并生成 `index.html` | ✅ |
| `data/questions.json` | 构建产物 / 中间数据（题库，可读可复用） | ❌ 由脚本生成 |
| `index.html` | 交付成品（内嵌题库、单文件、可离线） | ❌ 由脚本生成，重建会覆盖 |
| `data/题库汇总.md` | 可选的默认源文件位置（仓库默认不含源文件；也可命令行传路径） | 视需要 |
| `AGENTS.md` / `README.md` / `docs/` | 文档 | ✅ |

`build.py` 关键点（细节见 `DATA_MODEL.md`）：

- 读取源文件（`utf-8-sig`，统一 `\n`），解析 front matter 用于数量校验。
- 扫描 `## 第…/期中…` 章节组、`### [Axx] 名称` 作业、`#### Axx-Qyy · 题型` 题目；每题正文按 `**字段**` 切分，块在 `---` 或下一个 `## ` 标题处截断。
- `parse_answer()` 按题型把 `正确答案` 解析为结构化对象；`我的答案（待批改，正确性未知）` 原样进入 `myAnswerRaw`。
- 校验失败：打印 JSON 报告与 `[x] 校验未通过`，退出码 `2`，不写文件。缺源文件退出码 `1`；模板缺占位符退出码 `3`。
- 生成 HTML 时题库 JSON 用 `separators=(",",":")` 压缩，并做 `.replace("</", "<\\/")` 防止提前闭合 `<script>`。

## 3. 运行时总览

### 3.1 启动顺序（`init()`）

1. `applyTheme()`：按 `S.theme` 给 `<html>` 设 `data-theme="light|dark"`，更新右上角按钮文案（`深色`/`浅色`）。
2. 更新 `#brandSub`：`"{total} 题 · {answered} 题带答案[ · {pending} 题待批改]"`（动态取 `RAW.meta`）。
3. **自动续做**：若 `S.practice` 存在、`S.lastView === 'practice'`、未 `finished` 且 `list` 非空 → `PS = S.practice`，`PS.lastTick = Date.now()`，`VIEW = 'practice'`。
4. 绑定导航（`#nav [data-view]`）→ `go(view)`、主题切换、导出、导入（隐藏的 `#importFile`）。
5. 启动全局 1 秒定时器：仅当 `S.exam` 存在、未交卷、`durationSec > 0` 时刷新 `#examTimer`；倒计时归零调用 `submitExam(true)`。
6. `renderNav(); render();` 首次渲染。

### 3.2 顶层常量与索引

在 IIFE 顶部从 `#qdata` 解析 `RAW` 后得到（全局可读，渲染函数直接使用）：

| 名称 | 含义 |
| --- | --- |
| `RAW` | 完整题库对象 `{meta, groups, assignments, questions}` |
| `QS` | `RAW.questions` 数组 |
| `QM` | `{ [id]: question }` 索引 |
| `GROUPS` | `RAW.groups`，6 个章节组标题（有顺序） |
| `ASGS` | `RAW.assignments`，每项 `{id,name,group,chapters,primaryChapter,status,teacherFocus}` |
| `SUBJ_TYPES` | `{简答题, 算法设计题, 论述题}`（注意：**不含填空题**） |
| `TYPE_ORDER` | `['单选题','多选题','判断题','填空题','简答题','算法设计题','论述题']` |
| `TYPE_CLASS` | 题型 → 徽章 CSS 类（`b-single`/`b-multi`/`b-judge`/`b-fill`/`b-short`/`b-algo`/`b-essay`） |
| `MOCK_SINGLE=20`, `MOCK_JUDGE=5`, `MOCK_SUBJ=5`, `MOCK_MINUTES=120` | 模拟考配比常量（当前分值 2/2/10 在代码中另有硬编码，见 DEV_GUIDE） |
| `KEY='os_quiz_state_v1'` | localStorage 键名 |

### 3.3 全局运行态（页面生命周期内）

| 变量 | 生命周期 | 说明 |
| --- | --- | --- |
| `S` | 持久化 | 全部进度数据；`save()` 序列化到 localStorage；字段 schema 见 `DATA_MODEL.md` |
| `PS` | 内存（可随 `S.practice` 持久化） | 当前练习会话；`null` 表示没有进行中/已完成的练习对象；未完成时与 `S.practice` 同一形状、同一引用 |
| `MR` | 内存 | 模拟考成绩回顾对象（刚保存的成绩或历史成绩）；`null` 表示不显示成绩页 |
| `PF` | 内存（不持久化） | 练习设置页的筛选条件：`{group, asg, type, kp, scope:'all'|'unseen'|'wrong'|'fav', includeNoAns:true, order:'seq'|'rand'}` |
| `WTab` | 内存（默认 `'pending'`） | 错题本 tab：`pending` / `done` / `all` |
| `VIEW` | 内存 | 当前页：`home` / `practice` / `mock` / `wrong` / `favs` / `stats` |

### 3.4 视图路由与渲染

没有路由库/URL hash。`render()` 是唯一渲染分发器：

```
render() → home   : renderHome()
         → practice: PS 存在且未完成 → renderPracticeQuestion()
                     PS 存在且已完成 → renderPracticeSummary()
                     否则            → renderPracticeSetup()
         → mock    : renderMock() 内部再分：MR 有值 → renderExamResult(MR)
                                          S.exam 未交卷 → 超时? submitExam(true) : renderExamRunning()
                                          S.exam 已交卷 → renderExamGrading()
                                          否则          → renderMockSetup()
         → wrong   : renderWrong()
         → favs    : renderFavs()
         → stats   : renderStats()
```

**渲染模式（重要约定，修改 UI 必读）**：

- 每个 `renderXxx()` 直接写 `$('#app').innerHTML = ...`，随后**立即用 `$('#id').onclick = ...` / `$$('.class').forEach(...)` 重新绑定事件**（因为 DOM 被整体替换）。没有虚拟 DOM、没有事件委托框架；个别列表用 `data-*` + 循环绑定。
- 事件绑定只在当次渲染有效；全局 `#nav`、`#themeBtn`、`#exportBtn`、`#importBtn`、`#importFile` 在 `init()` 中绑定一次（它们在 `#app` 之外，不会被重渲染）。
- 重渲染会重置滚动位置和未保存的 DOM 输入状态：所以文本类输入都要**同步写入状态**（`st.text` / `st.fill` / `ex.answers` 并 `savePractice()`/`save()`），需要保持滚动时手动 `window.scrollTo(0, y)`（练习多选/自评客观题、模拟考选项点击处有处理）。
- 页面级跳转统一走 `go(view)`：写 `S.lastView`、处理练习会话衔接、`VIEW = view`、非练习页时 `save()`、离开 `mock` 清空 `MR`、`renderNav(); render(); window.scrollTo(0,0)`。

### 3.5 导航状态与续做约定

- `S.lastView` 记录最近一次进入的视图（由 `go()`、`startPractice()`、`openNewPracticeSetup()`、`exitPracticeToHome()`、`mockStart()`、`submitExam()` 写入）。
- **练习续做**：
  - 页面加载时只有 `S.lastView === 'practice'` 且 `S.practice` 未完成 → 自动进入练习现场（`VIEW = 'practice'`）。
  - `go('practice')` 时若内存 `PS` 为空但 `S.practice` 存在 → 恢复 `PS = S.practice`（`lastTick = Date.now()`）。
  - 暂存退出 `exitPracticeToHome()`：`S.lastView='home'` → `savePractice()` → 回首页；首页据此显示 `继续练习（已答 x / n）` 与 `新的练习` 按钮。
  - 首页"新的练习" / 章节组"去练习" → `openNewPracticeSetup()`：`PS=null`（保留 `S.practice` 作为存档提示条），进设置页，顶部显示"上次练习未完成"恢复条。
  - 设置页"开始练习"：若 `S.practice` 存在先 `confirm`，然后 `PS=null; S.practice=null` 再 `startPractice()`。
- **模拟考续做**：`S.exam` 持久化；刷新后页面默认回到首页（`init` 不自动切 mock），点击"模拟考"后 `renderMock()` 按 `S.exam` 状态恢复答题或阅卷界面。倒计时以绝对时间 `endsAt` 计算，离开页面不影响剩余时间。

## 4. 练习引擎

### 4.1 发起与状态形状

- `startPractice(ids, title, opts)`：`opts.shuffle` 决定是否打乱；创建
  `PS = { list, idx:0, title, states:{}, results:{}, startedAt, elapsedMs:0, lastTick, finished:false, showCard:false }`，`savePractice()` → `VIEW='practice'`。
- `PS.states[qid]`（懒创建 `getSt(q)`）：
  `{ phase:'answering'|'done', sel:[], multi:[], fill:[], text:'', revealed:false, ok:null, snapshot:null, blanks:null }`
  - `sel`：单选/判断题已选 key 数组；`multi`：多选题已选 key 数组；`fill`：填空各空输入值（按索引）；`text`：主观题草稿；`revealed`：自评题是否已展开参考；`ok`：`true|false|null`；`snapshot`：首次判分前的 `{rec, wrong}` 快照；`blanks`：填空题各空判定结果布尔数组。
- `PS.results[qid]`：`'correct' | 'wrong'`；**没有键 = 未作答**。
- `PS.showCard`：题卡面板是否展开（随 `savePractice()` 持久化）。
- 计时：`practiceTick()` 把 `Date.now() - PS.lastTick` 累加到 `PS.elapsedMs`（近似"活跃用时"，页面关闭期间不计）；`savePractice()` 自动调用 `practiceTick()`；`practiceElapsedSec()` 返回秒数（未完成时加上当前片段）。刷新后 `lastTick = Date.now()`，不会把离线时间算进去。

### 4.2 判分模式矩阵（`gradeMode(q)`）

| 条件 | 模式 | 交互与判分 |
| --- | --- | --- |
| `type==='填空题' && hasAnswer` | `fill` | 按空输入 → `提交判定` 模糊匹配（`normFill`：去空白、转小写、全角括号转半角、分号统一、去尾分号），全对才 `ok`；已判可一键改判（`overrideFill` → `regrade`） |
| `type∈{单选题,多选题,判断题} && hasAnswer` | `auto` | 单选/判断点击即判；多选勾选后点"确认答案"（集合完全相等才 `ok`）。判后不可改答，可看反馈与解析 |
| 其他（简答/算法设计/论述，或 `hasAnswer===false` 的待批改题） | `self` | 先作答（客观题可选选项，主观题可写要点）→ "查看参考答案/查看作答参考" → 自评 `会了/没会`；判后仍可切换改判（`selfChoose` → 已判则 `regrade`） |

补充：

- 无 `hasAnswer` 的客观题（如待批改的单选题）在自评模式下仍可点选项，但**不会自动判对错**；`refHtml(q)` 对 `hasAnswer=false` 且 `myAnswerRaw` 非空时展示"作答参考（待批改，正确性未知，仅供参考）"块。
- `correctKeys(q)`：单选/多选取 `answer.keys`；判断题找 `options` 中 `text === answer.value` 的选项 key。
- `answerText(q)`：用于展示正确答案（选择题拼成 `A. xxx；B. yyy`，判断题 `对/错`，填空 `(1) a / b；…`，主观题取 `answer.text`）。

### 4.3 判分写入与快照回滚（关键不变量）

```
grade(id, ok)  —— 唯一写统计与错题本的地方
  rec = S.rec[id] ||= {seen:0, correct:0, wrong:0, last:null, at:0}
  rec.seen++; rec.at=now
  ok  → rec.correct++; rec.last='correct'; 若 S.wrong[id] 存在则 corrected=true
  否  → rec.wrong++;   rec.last='wrong';    S.wrong[id] = {count+1, corrected:false, at:now}
  save()

snap(id)  → {rec: 当前 rec 深拷贝或 null, wrong: 当前 wrong 条目深拷贝或 null}
restore(id, sn) → 按快照还原/删除 rec 与 wrong 条目
```

**为什么要快照**：自评改判、填空改判需要"撤销上一次 grade 的影响再按新结果 grade"。流程（`regrade(q, st, newOk)`）：

1. `cur = snap(q.id)` —— 保存"当前（旧判定）"状态；
2. `restore(q.id, st.snapshot)` —— 回到首次判分之前；
3. `grade(q.id, newOk)` —— 用新结果写一次；
4. `st.snapshot = cur; st.ok = newOk; PS.results[q.id] = newOk ? 'correct' : 'wrong'; savePractice(); renderPracticeQuestion();`

首次判定前必须先 `st.snapshot = snap(q.id)`。`selfChoose()` 在 `phase !== 'done'` 时负责首次快照，`phase === 'done'` 且 `ok` 改变时调用 `regrade()`。自评首次点击时若 `st.snapshot === null` 会补做快照。

统计口径：`S.rec` 记录的是"判定次数"（含自评与模拟考客观题），总正确率 = `Σcorrect / (Σcorrect + Σwrong)`；错题本 `corrected` 只是状态位。

### 4.4 练习导航、题卡与结束

- 底部按钮：有上一题（`idx>0`）显示 `上一题`；否则底部右侧为 `下一题`；最后一题按钮为 `完成练习`。`nextPractice()` 在最后一题会调用 `askFinishPractice()`，否则 `jumpPractice(idx+1)`。未作答也可随意前后翻。
- `jumpPractice(i)`：夹取范围、改 `idx`、`savePractice()`、`render()`、回到顶部。
- 顶部进度条 `#barJump` 与按钮 `#cardToggle` 切换 `PS.showCard`；题卡面板 `cardPanelHtml()`：
  - 题号网格 `.gn`：`ok`（答对/会了）/`bad`（答错/没会）/`cur`（当前题）/无状态色（未作答）；点击 `data-jump="i"` 跳题；
  - 滑块 `#cardSlider`：`oninput` 只更新 `#sliderLabel`，`onchange` 才 `jumpPractice(value-1)`；
  - 面板底部：`完成并查看结果`（`#finishEarlyBtn` → `askFinishPractice`）、`放弃本次练习`（`#abandonBtn` → `abandonPractice`，确认后清空 `S.practice` 与 `PS`、回设置页，但已判分记录/错题本不回滚）。
- `exitPracticeToHome()`：`S.lastView='home'` → `savePractice()` → 回首页，toast"练习进度已保存，可随时继续"。
- **完成练习** `askFinishPractice()`：若存在未作答题目 `confirm` 提醒（提示会记为"未作答"）→ `finishPractice()`：累计计时、`PS.finished=true; PS.endedAt=now; S.practice=null; save(); render()`。`renderPractice()` 据 `PS.finished` 显示 `renderPracticeSummary()`。总结页数据由 `PS.results` 统计（答对/答错/未作答），提供重做错题、重做未作答、再来一组（清 `PS`/`S.practice` 回设置页）、返回首页；离开已完成的总结页时 `go()` 会把 `PS` 置空。

### 4.5 选项/填空/自评的交互绑定（`bindPracticeBody`）

- `fill`：输入 `oninput` 写 `st.fill[i]` 并 `savePractice()`；`#submitFill` 会兜底重读所有输入框再判；已判后 `#overrideFill` 切换对错（`regrade(q, st, !st.ok)`）。
- `auto`：`.opt[data-k]` 点击；多选题只切换 `st.multi` 并重渲染（保留滚动位置），`#submitMulti` 才判分；单选/判断点击即写 `st.sel` + 快照 + `grade` + `savePractice` + 重渲染。
- `self`：`#subjText`（主观题）`oninput` 写 `st.text`；`#revealBtn` 设 `st.revealed=true`；`#selfOk`/`#selfBad` 调 `selfChoose`；客观自评题（无答案的选择题）的 `.opt` 只切换选择状态（`st.sel`/`st.multi`），不判分。
- 收藏按钮 `#favBtn`（每题都有）→ `toggleFav(q.id)`，只重渲染当前题，不影响作答状态。

## 5. 模拟考

### 5.1 生命周期

```mermaid
stateDiagram-v2
    [*] --> Setup: renderMockSetup （S.exam=null 且 MR=null）
    Setup --> Running: mockStart()
    Running --> Grading: askSubmitExam()/submitExam() （手动或倒计时归零）
    Grading --> Saved: finishExamBtn（自评完成）
    Saved --> Setup: 返回模拟考（MR=null）
    Running --> Running: 刷新后点击模拟考（S.exam 仍在）
    Grading --> Grading: 刷新后点击模拟考（S.exam.submitted=true）
```

- `S.exam` 结构：`{startedAt, durationSec, endsAt, qids, answers:{}, flags:[], idx, submitted, objScore, subScores:{}, results:{}}`，中途字段说明见 `DATA_MODEL.md`。
- `mockStart()`：
  - 抽题池：`单选题 && hasAnswer` 取 20；`判断题 && hasAnswer` 取 5；`SUBJ_TYPES && hasAnswer` 取 5。
  - `weightedPick(pool, n, recentSet)`：无放回加权抽样，`recentSet`（来自 `S.recentMocks`，最多最近 2 次）中的题权重 `0.25`，其他为 `1`。
  - `durationSec = S.prefs.timer ? MOCK_MINUTES*60 (7200) : 0`；`endsAt = now + durationSec*1000`（不计时则为 0）。
  - 写 `S.lastView='mock'; save()`。
- 答题界面 `renderExamRunning()`：顶部 `#examTimer`（不计时显示"不限时"）、已答计数、`交卷`；题卡导航 `.gn`（已答 / 当前 `cur` / 标记 `flagged`）；选项点击直接写入 `ex.answers[qid] = [key]` 后重渲染（保持滚动）；主观题 `#examText` 的 `oninput` 写入字符串（不重渲染）；`#flagBtn` 切换标记；`上一题/下一题`、`提交`；`#submitExamBtn2` 在最后一题出现。
- 交卷 `askSubmitExam()`：统计未作答数（`examAnswerState`：客观看数组长度，主观看 trim 后文本非空），有未答先 `confirm` → `submitExam(false)`。
- 定时器归零：`submitExam(true)` 自动交卷并 toast；若当时 `VIEW !== 'mock'`，只保存并返回（不强行切页），回到模拟考页时由 `renderMock()` 进入阅卷。
- 交卷判分 `submitExam()`：
  - 遍历 `ex.qids` 中 `gradeMode(q)==='auto'` 的题（模拟考只含单选/判断）：
    - 未作答（`sel.length===0`）→ `ex.results[id] = {ok:false, score:0, skipped:true}`，**不调用 `grade`**；
    - 已作答 → 与 `correctKeys(q)` 比较，分值 `2`；`ex.results[id]={ok,score}`；答对累加 `ex.objScore`；并 `grade(id, ok)` 写入全局统计/错题本。
  - 置 `ex.submitted=true; ex.submittedAt=now`，保存后进入阅卷/结果。
- 阅卷 `renderExamGrading()`：顶部显示客观题得分 `objScore / 50`；逐题列出主观题的题干、你的作答、参考答案（`refHtml`）、解析、`0–10` 滑块（`input.grade-slider[data-qid]`，`oninput` 写 `ex.subScores[id]` 并刷新界面总分预览 `#gradeTotal`）。
- 完成阅卷 `#finishExamBtn`：
  - 对每道主观题：`attempted = (作答文本非空) || (自评 > 0)`；仅当 `attempted` 时 `grade(id, score >= 6)`（≥6 记为掌握，否则进错题本）；未作答且 0 分不记入统计/错题本。
  - 生成成绩条目 `entry = {at,total,obj,sub,used,qids,answers,subScores}`（`used` = `submittedAt - startedAt` 秒），`S.mockHistory.push(entry)`，超过 50 条丢弃最旧；`S.recentMocks = (旧数组 + [本次 qids]).slice(-2)`；`S.exam=null; save(); MR=entry; VIEW='mock'`。
- 成绩回顾 `renderExamResult(entry)`：满分 100，展示客观/主观分、用时；逐题 `<details class="rev">`（答错或自评未达标的题默认展开 `open`）；客观题正确性由 `answers` 与 `correctKeys` 现场推导，主观题看 `subScores`。`返回模拟考` 清 `MR`；`返回首页` 清 `MR` 并 `go('home')`。设置页历史成绩列表最多展示最近 8 条（倒序），点击 `data-hist` 把对应条目设为 `MR` 回顾；统计页展示最近 10 条。
- 清除重置：`renderStats()` 底部 `#resetBtn` → `S = defaultState(); S.theme = 保留原主题; MR=null; PS=null; save()`。

## 6. 错题本 / 收藏 / 统计

- `renderWrong()`：
  - tabs 由 `WTab` 控制（`pending` 未订正 / `done` 已订正 / `all` 全部），每项计数来自 `S.wrong`；按 `S.wrong[id].at` 倒序。
  - 每项显示 `错 N 次` 徽章（`w.count`）、是否 `已订正`、题干；按钮：`重做这题`（`startPractice([id], '错题重做')`）、`移除`（`delete S.wrong[id]; save()`）、`<details>` 展开答案与解析（`refHtml`/`answerText` + `analysisHtml` + 知识点）。
  - 顶部 `重做全部未订正（N）` → `startPractice(pending, '错题重练')`。
- `renderFavs()`：读取 `S.favs`（展示时倒序），`练习全部收藏` → `startPractice(ids,'收藏练习')`，单题 `练这题`，`取消收藏` → `toggleFav`。
- `renderStats()`：
  - 总体：已练题目数（`Object.keys(S.rec).length`）、累计作答次数、总正确率、对/错次数（`overallStats()`）。
  - 章节组表、题型表：已练 / 总题数、作答次数、正确率（章节表附带 `.acc-bar` 进度条，窄屏隐藏）。
  - 模拟考记录表（最近 10 条，`data-hist` 回顾）与"进度管理"区（清空按钮）。
- `renderHome()`：hero（题库说明、继续/开始按钮、模拟考、错题/收藏入口）、4 个总览数字、6 个章节组进度卡片（`去练习` 会设置 `PF.group` 后 `openNewPracticeSetup()`）、期末题型提示静态文案。

## 7. 主题、样式与 DOM 契约

### 7.1 CSS 变量与主题

- `:root` 定义浅色变量：`--bg, --card, --card2, --text, --text2, --muted, --border, --border2, --accent, --accent2, --accent-soft, --on-accent, --green, --green-soft, --green-border, --red, --red-soft, --red-border, --amber, --amber-soft, --amber-border, --purple, --purple-soft, --teal, --teal-soft, --pink, --pink-soft, --shadow, --radius`。
- `[data-theme="dark"]` 覆盖同名颜色变量；`applyTheme()` 改 `<html data-theme>`。
- 题型徽章类由 `TYPE_CLASS` 生成：`.b-single` `.b-multi` `.b-judge` `.b-fill` `.b-short` `.b-algo` `.b-essay`，待批改/无答案类 `.b-warn`。
- 其它主要类：`.card` `.hero` `.stat-grid` `.group-list` `.group-card` `.badge` `.qmeta` `.stem` `.opts` `.opt(.sel/.ok/.bad)` `.k` `.t` `.fb(.good/.bad/.neutral)` `.ref(.ref-pending)` `.ana` `.muted-box` `.fill-list` `.fill-row` `.self-bar` `.qfoot` `.pnav` `.gn(.ok/.bad/.cur/.flagged)` `.exam-bar` `.grade-bar` `.rev` `.sum-card` `.sum-grid` `.w-item` `.stat-table` `.resume-card` 等。
- 响应式：`@media (max-width:800px)` 调整头部换行、导航横向滚动、网格改单列/两列、表格字号与隐藏 `.acc-bar` 等。

### 7.2 必须保持的 DOM 钩子

`init()` 绑定（`#app` 外部，静态存在于模板）：`#nav [data-view]`、`#themeBtn`、`#exportBtn`、`#importBtn`、`#importFile`、`#brandSub`、`#qdata`（题库 JSON script）、`#app`、`#toast`。

`#app` 内部按页渲染、每次渲染后绑定的 id（改动时保持 id 或同步改绑定代码）：

| 页面 | 关键 id |
| --- | --- |
| 首页 | `homeResumeBtn` `homeNewBtn`（条件出现，`data-go` 为通用跳转钩子；`data-group` 章节卡） |
| 练习设置 | `pfGroup` `pfAsg` `pfType` `pfKp` `pfScope` `pfOrder`（`data-o`） `pfNoAns` `pfCount` `pfStart`；恢复条 `resumeSavedBtn` `discardSavedBtn` |
| 练习答题 | `exitPractice` `barJump` `cardToggle` `prevBtn` `nextBtn` `finishBtn` `favBtn`；题卡 `cardSlider` `sliderLabel` `finishEarlyBtn` `abandonBtn`（题号 `data-jump`）；作答 `submitMulti` `submitFill` `overrideFill` `revealBtn` `selfOk` `selfBad` `subjText` |
| 练习总结 | `redoWrongBtn` `redoUnansweredBtn` `againBtn` `homeBtn` |
| 模拟考设置 | `mockStartBtn` `mockTimer`、历史 `data-hist` |
| 模拟考答题 | `examTimer` `submitExamBtn` `submitExamBtn2` `flagBtn` `prevBtn` `nextBtn` `examText`、题号导航 `.gn[data-i]`、选项 `.opt[data-k]` |
| 模拟考阅卷 | `finishExamBtn` `gradeTotal`、滑块 `.grade-slider[data-qid]`、分值 `#sv-<qid>` |
| 模拟考成绩 | `backMockBtn` `backHomeBtn` |
| 错题本 | tab `data-tab`、`redoAllWrong`、单题 `data-redo` / `data-rm` |
| 收藏 | `practiceFavs`、`data-practice` / `data-unfav` |
| 统计 | `resetBtn`、历史 `data-hist` |

`data-*` 约定汇总：`data-view`（导航）、`data-go`（首页快捷跳转）、`data-group`（章节组索引）、`data-o`（排序选项）、`data-k`（选项 key）、`data-i`（填空索引 / 题号导航索引）、`data-jump`（题卡题号索引）、`data-redo` / `data-rm` / `data-practice` / `data-unfav` / `data-tab` / `data-hist` / `data-qid`、`data-theme`（html）。

## 8. 模块分区与函数索引（`template.html`）

`template.html` 的 `<script>`（IIFE）按 15 个注释分区组织（`/* ==== 分区名 ==== */`）。行号随修改漂移，**以分区注释定位为准**；当前 ~78 个函数全部列在下面。

### 8.1 基础数据 / 小工具 / 状态 / 题目工具 / 导航

| 分区 | 函数 | 职责 |
| --- | --- | --- |
| 基础数据 | （无函数，顶层常量） | `RAW/QS/QM/GROUPS/ASGS/SUBJ_TYPES/TYPE_ORDER/TYPE_CLASS/MOCK_*/KEY` |
| 小工具 | `esc(s)` | HTML 转义（`& < > " '`） |
| | `pad2(n)` `fmtClock(sec)` `fmtDur(sec)` `fmtDate(ts)` | 数字补零、`mm:ss`、中文时长、`YYYY-MM-DD HH:mm` |
| | `shuffle(a)` | 返回打乱后的副本（Fisher–Yates） |
| | `clone(o)` | `JSON.parse(JSON.stringify(o))` 深拷贝 |
| | `toast(msg)` | 底部轻提示，2.2 秒自动消失（`#toast`） |
| 状态 | `defaultState()` | 返回全新默认 `S` |
| | `loadState()` | 读取/浅校验/合并默认值；非法 `practice` 置 null |
| | `save()` | `localStorage.setItem(KEY, JSON.stringify(S))`，失败 toast |
| | `recOf(id)` | 取/建 `S.rec[id]` |
| | `grade(id, ok)` | **唯一判分写入口**：更新统计与错题本并 `save()` |
| | `snap(id)` `restore(id,sn)` | 判分前快照 / 还原（改判用） |
| | `toggleFav(id)` | 收藏切换 + `save()` + toast |
| | `pendingWrongCount()` | 未订正错题数 |
| 题目工具 | `gradeMode(q)` | 返回 `fill` / `auto` / `self` |
| | `correctKeys(q)` | 正确选项 key 数组 |
| | `optText(q,k)` `keysText(q,keys)` | 选项文本 / `A. 文本；B. 文本` |
| | `answerText(q)` | 可读正确答案（无答案返回占位） |
| | `normFill(s)` | 填空归一化 |
| | `metaHtml(q)` | 题目标签行（题型/题号/作业/徽章/知识点前 3 个） |
| | `refHtml(q)` | 参考答案块 / 待批改作答参考块 / 无参考提示 |
| | `analysisHtml(q)` | 解析块（无则空串） |
| 导航/主题 | `renderNav()` | 导航高亮 + 错题本角标 |
| | `applyTheme()` | 应用主题属性与按钮文案 |
| | `go(view)` | 切页统一入口（见 §3.4/3.5） |
| | `practiceTick()` | 结算练习活跃用时到 `PS.elapsedMs` |
| | `savePractice()` | 练习会话写回 `S.practice` 并 `save()`（已完成/无会话则清空） |
| | `practiceElapsedSec()` | 练习用时（秒） |
| | `openNewPracticeSetup()` | 进入设置页（保留 `S.practice` 供恢复条展示） |

### 8.2 首页 / 练习设置 / 练习会话

| 分区 | 函数 | 职责 |
| --- | --- | --- |
| 首页 | `overallStats()` | 汇总已练数/对错次数/正确率 |
| | `renderHome()` | 渲染首页（hero、统计、章节组卡片、提醒） |
| 练习设置 | `kpAll()` | 汇总所有知识点（去重排序） |
| | `pfList()` | 按 `PF` 过滤题库（含 `hasAnswer`、`scope` 条件） |
| | `pfTitle()` | 根据 `PF` 生成练习标题 |
| | `asgOptionsHtml(group)` | 生成作业下拉项（随章节组联动） |
| | `renderPracticeSetup()` | 渲染并绑定设置页（含恢复条、联动、计数） |
| 练习会话 | `startPractice(ids,title,opts)` | 新建 `PS` 并进入答题 |
| | `getSt(q)` | 懒创建/读取题目状态 `PS.states[q.id]` |
| | `jumpPractice(i)` `prevPractice()` `nextPractice()` | 跳题 / 上一题 / 下一题（末题触发完成确认） |
| | `askFinishPractice()` `finishPractice()` | 未答确认 → 完成并清空存档 |
| | `exitPracticeToHome()` | 暂存退出到首页 |
| | `abandonPractice()` | 确认后放弃并回设置页 |
| | `practiceStats(ps)` | 统计对/错/未答/已答/总数 |
| | `renderPractice()` | 练习分区路由：答题 / 总结 / 设置 |
| | `optionsHtml(q,st,mode)` | 选项按钮 HTML（自动判分后着色） |
| | `fillAreaHtml(q,st)` | 填空输入/判定结果/改判按钮/参考答案 |
| | `selfAreaHtml(q,st)` | 自评题展开按钮/参考块/会了没会/结果条 |
| | `cardPanelHtml()` | 题卡面板（滑块、题号网格、按钮） |
| | `renderPracticeQuestion()` | 渲染当前题并绑定所有事件（含题卡） |
| | `regrade(q,st,newOk)` | 快照回滚后按新结果重判 |
| | `bindPracticeBody(q,st,mode)` | 按模式绑定作答区事件（fill/auto/self） |
| | `selfChoose(q,st,ok)` | 自评：首次判分或已判改判 |
| | `renderPracticeSummary()` | 练习总结页 |

### 8.3 模拟考 / 错题本 / 收藏 / 统计 / 导入导出 / 初始化

| 分区 | 函数 | 职责 |
| --- | --- | --- |
| 模拟考 | `weightedPick(pool,n,recentSet)` | 加权无放回抽样（近期题权重 0.25） |
| | `renderMock()` | 模拟考分区路由（MR / exam / setup） |
| | `renderMockSetup()` | 设置页（规则表、计时开关、历史成绩） |
| | `mockStart()` | 抽题、创建 `S.exam`、计时设置 |
| | `examAnswerState(q,ex)` | 该题是否已作答（用于导航网格/计数） |
| | `renderExamRunning()` | 模拟考答题界面与绑定 |
| | `askSubmitExam()` | 未答提醒 → `submitExam(false)` |
| | `submitExam(auto)` | 交卷：客观题判分写统计、标记已交卷；支持超时自动 |
| | `renderExamGrading()` | 阅卷页：客观得分 + 主观滑块 + 保存成绩 |
| | `userAnsText(q,v)` | 用户答案展示文本 |
| | `renderExamResult(entry)` | 成绩与逐题回顾 |
| 错题本 | `renderWrong()` | 错题本列表、tabs、重做/移除/展开答案 |
| 收藏 | `renderFavs()` | 收藏列表、练习全部/单题/取消 |
| 统计 | `renderStats()` | 总览、章节/题型正确率、模拟考记录、清空进度 |
| 主渲染 | `render()` | 按 `VIEW` 分发渲染 |
| 导入/导出 | `exportProgress()` | 下载 `{app,version,exportedAt,state}` JSON |
| | `importProgressFile(file)` | 读取、校验、确认覆盖、合并默认值、恢复练习/主题 |
| 初始化 | `init()` | 首屏初始化、自动续练习、全局事件绑定、考试倒计时定时器 |

## 9. 已知边界与设计取舍

- **无自动化测试**：仓库不含测试套件；依赖构建校验 + 人工验收。改动核心流程时请按 `DEV_GUIDE.md` 清单逐项验证。
- **无状态迁移框架**：`S.v` 固定为 1；未来不兼容改结构时需在 `loadState()` 中加版本判断或迁移逻辑，并提升 `v`。
- **导入校验为浅校验**：仅检查 `rec` 为对象并对数组/对象字段兜底；不逐题校验 id 是否存在（未知 id 的统计不会展示但保留在存储中），不校验数值合法性。
- **模拟考抽题池依赖 `hasAnswer`**：待批改题（当前 10 题）永远不会进入模拟考；若源文件答案状态改变，重跑构建后自动生效。
- **题库特定文案**：首页 hero 与设置页复选框文案里写有 `A02`/`A01` 字样（当前题库的作业编号）；换课程/题库时需同步调整 `template.html` 中这两处静态文案。
- **模拟考刷新行为**：刷新不会自动跳回模拟考页（只有练习会在 `lastView==='practice'` 时自动回到现场）；但 `S.exam` 状态仍在，点击"模拟考"可继续。
- **localStorage 隔离**：`file://` 与 Pages 域名属于不同来源，进度不互通；无云同步/账号。
- **浏览器能力**：依赖 `localStorage`、`FileReader`、`Blob`/`URL.createObjectURL`、`<details>`、CSS 变量；样式里 `color-mix()` 仅作头部半透明背景增强并带回退 `background: var(--card)`。
