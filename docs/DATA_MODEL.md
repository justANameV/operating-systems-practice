# 数据模型（DATA_MODEL）

> 本文档定义三类契约：**源 Markdown → 题库 JSON**（构建期）、**localStorage 状态**（运行期）、**进度导入导出文件**。改任何字段前先同步本文档与 `build.py` / `template.html`。

## 1. 源 Markdown 约定（`build.py` 的输入）

默认源路径为 `data/题库汇总.md`（不存在则需命令行传参：`python build.py "path/to/汇总.md"`）。文件按 UTF-8 读取（兼容 BOM，统一 `\n`）。

### 1.1 文档结构

| 结构 | 识别规则 | 作用 |
| --- | --- | --- |
| YAML 风格 front matter | 文件开头的 `--- … ---`，逐行解析 `key: value` | 仅取数量声明用于校验（见 §1.5） |
| 章节组 | `## 标题`，且标题以 `第` 或 `期中` 开头，且不含 `作业索引` | 进入 `groups` 顺序列表；后续题目归属该组 |
| 作业 | `### [Axx] 作业名`（`[A-Z]\d+`） | 进入 `assignments`；后续题目归属该作业 |
| 作业元数据 | 作业标题下的 `- key: value` 列表行，识别 `chapters` `primary_chapter` `status` `teacher_focus` | 写入 assignment 对象，并冗余进每道题（`chapters`） |
| 题目 | `#### <ID> · <题型>`，ID 匹配 `[A-Z]\d+-Q\d+`（如 `A10-Q01`），题型为任意文本 | 一道题的开始；题目归属取当时最近的章节组/作业 |
| 题目正文块 | 从题目行到下一个 `#### ` 或 `## ` 标题之前；`parse_fields` 还会在**第一个内容为 `---` 的行**处截断 | 供字段切分 |

### 1.2 题目字段标签

题目块内按行识别 `**字段**`（整行精确匹配）：

| 标签 | 归一化 key | 说明 |
| --- | --- | --- |
| `**题干**` | 题干 | 必需；保留内部换行 |
| `**选项**` | 选项 | 每行形如 ``- `A` 选项文本``（字母 `[A-Z]`） |
| `**正确答案**` | 正确答案 | 存在即进入答案解析；为空或解析失败（校验报错）视为无答案 |
| `**我的答案（待批改，正确性未知）**` | 我的答案 | 任何以 `我的答案` 开头的标签都归一为 `我的答案`；原样进入 `myAnswerRaw`，不参与自动判分 |
| `**解析**` | 解析 | 可选 |
| `**知识点**: xxx`（行内标签，冒号可全/半角） | 知识点 | 不是独立块标题；按 `、` `，` `,` 切分为 `kp` 数组 |

- 其他 `**…**` 行（例如其他说明块）会被当作当前字段的正文（因为 `FIELD_RE` 只匹配上述标签）。
- 字段顺序不限；未出现的字段为空。
- 已知边界：选项行必须严格匹配 ``- `A` 文本``；题干/选项/答案中的 HTML 不做转换，由前端 `esc()` 转义后以 `white-space: pre-wrap` 展示（保留换行）。

### 1.3 答案解析规则（`parse_answer(qtype, raw)`）

先做旧格式兜底：`raw` 为空、或含 `原页面未提供`、或同时含 `未提交` 与 `解析` → `(False, None)`。否则按题型：

| 题型 | `正确答案` 原始写法 | 解析结果 `answer` |
| --- | --- | --- |
| 单选题 | `C:命令方式;`（`字母:文本;…`） | `{keys:["C"], texts:["命令方式"]}` |
| 多选题 | `AD:固定分区; 单一连续分区;` | `{keys:["A","D"], texts:["固定分区","单一连续分区"]}` |
| 判断题 | `对` / `错`（兼容 正确/错误/√/×/T/F/True/False） | `{value:"对"}` 或 `{value:"错"}` |
| 填空题 | 每空一行 `(n) 答案[;替代写法…]`，可中间空行 | `{blanks:[{no:1, alts:["1"]}, {no:2, alts:["wait(s)","Wait(s)"]}]}`，按 `no` 升序 |
| 简答 / 算法设计 / 论述 | 任意多行文本 | `{text:"…"}` |

- 多个答案文本按 `;` / `；` 分隔并去尾部标点；填空每个 `(n)` 行按 `;` / `；` 拆成多个可接受写法。
- **无 `正确答案` 字段的题**：`hasAnswer=false, answerRaw="", answer=null`，`myAnswerRaw` 保留 `我的答案` 原文（可能为空）。

### 1.4 输出 JSON 结构（`data/questions.json` 与内嵌的 `RAW`）

顶层对象：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `meta` | object | `{title, source, total, answered, pending}`；`source` 为源文件名；`answered = hasAnswer:true 的题数`；`pending = total - answered` |
| `groups` | string[] | 章节组标题，按文档出现顺序（当前 6 组） |
| `assignments` | object[] | `{id, name, group, chapters, primaryChapter, status, teacherFocus}`，按文档首次出现顺序（当前 12 份：A10…A01） |
| `questions` | object[] | 题目数组，按文档出现顺序 |

题目对象字段（全部必有，缺省为空串/空数组/false/null）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 全局唯一题号，如 `A10-Q01`、`A01-Q06` |
| `asg` | string | 作业 ID，如 `A01` |
| `asgName` | string | 作业名称 |
| `group` | string | 章节组标题（`GROUPS` 中的值） |
| `chapters` | string | 作业覆盖章节（来自作业元数据 `chapters`） |
| `type` | string | `单选题/多选题/判断题/填空题/简答题/算法设计题/论述题` |
| `stem` | string | 题干原文（可含 `\n`） |
| `options` | `{key,text}[]` | 选项；主观题/填空题为空数组；判断题固定两个选项 `A.对`、`B.错` |
| `hasAnswer` | boolean | 是否有可自动判定/可对照的**已验证参考答案**（有 `正确答案` 且解析成功） |
| `answerRaw` | string | `正确答案` 原文（`hasAnswer=false` 时为空串） |
| `answer` | object \| null | 结构化答案，形状见 §1.3；`hasAnswer=false` 时为 `null` |
| `myAnswerRaw` | string | `我的答案（待批改，正确性未知）` 原文（可能为空串；已验证题通常为空） |
| `analysis` | string | 解析原文（可空） |
| `kp` | string[] | 知识点标签（已按 、，, 切分，可空） |

当前数据分布（供核对）：总 370；`hasAnswer=true` 360（其中 320 题来自平台 `正确答案`，40 题 A02 为满分验证的作答答案），`hasAnswer=false` 10（A01，仅有 `myAnswerRaw`）；题型：单选 312、判断 18、多选 4、填空 1、简答 29、算法设计 5、论述 1。

**样例**（真实字段，长文本有截断）：

```json
// 单选题（自动判分）
{"id":"A10-Q01","asg":"A10","asgName":"1至3章大作业","group":"第1–3章 综合：操作系统概述 · 进程管理 · 处理机调度","chapters":"第1章 操作系统概述；第2章 进程管理（含线程）；第3章 处理机调度","type":"单选题","stem":"操作系统为用户提供了三种类型的用户接口，他们是（   ）、系统调用和图形界面。","options":[{"key":"A","text":"API函数"},{"key":"B","text":"陷入指令"},{"key":"C","text":"命令方式"},{"key":"D","text":"中断方式"}],"hasAnswer":true,"answerRaw":"C:命令方式;","answer":{"keys":["C"],"texts":["命令方式"]},"myAnswerRaw":"","analysis":"","kp":[]}

// 判断题
{"id":"A12-Q32","type":"判断题","options":[{"key":"A","text":"对"},{"key":"B","text":"错"}],"hasAnswer":true,"answerRaw":"错","answer":{"value":"错"},"myAnswerRaw":"","analysis":"","kp":["信号量的定义"]}

// 填空题
{"id":"A12-Q40","type":"填空题","options":[],"hasAnswer":true,"answerRaw":"(1) 1\n\n(2) wait(s);Wait(s)\n\n(3) signal(s);Signal(s)","answer":{"blanks":[{"no":1,"alts":["1"]},{"no":2,"alts":["wait(s)","Wait(s)"]},{"no":3,"alts":["signal(s)","Signal(s)"]}]},"myAnswerRaw":"","analysis":"","kp":["信号量实现互斥"]}

// 待批改的单选题（不自动判分，仅有作答参考）
{"id":"A01-Q06","asg":"A01","asgName":"文件系统高阶作业","type":"单选题","options":[{"key":"A","text":"3"},{"key":"B","text":"4"},{"key":"C","text":"5"},{"key":"D","text":"6"}],"hasAnswer":false,"answerRaw":"","answer":null,"myAnswerRaw":"D:6;","analysis":"","kp":[]}

// 主观题
{"id":"A11-Q05","type":"算法设计题","options":[],"hasAnswer":true,"answerRaw":"…","answer":{"text":"…"},"myAnswerRaw":"","analysis":"","kp":["信号量的定义", "生产者-消费者问题"]}
```

### 1.5 构建校验（不通过 → 退出码 2，不写文件）

1. 题目数组非空；所有 `type` 必须在已知集合 `{单选题,多选题,判断题,填空题,简答题,算法设计题,论述题}` 内。
2. 题量与源文件 front matter 声明一致（声明存在且为纯数字时才校验）：
   - `questions_total` ↔ 解析出的总题数；
   - `questions_with_verified_answer`（旧字段 `questions_with_official_answer` 兼容） ↔ `hasAnswer:true` 数量；
   - `questions_pending_grading` ↔ `hasAnswer:false` 数量。
3. 每题：
   - `stem` 非空；
   - 客观题（单选/多选/判断）至少 2 个选项；
   - 有答案时：单选/多选 `answer.keys` 非空且 ⊆ 选项 key 集合；单选 key 数必须为 1；多选 key 数必须 ≥ 2；判断 `answer.value ∈ {对, 错}`；
   - 填空题有答案时 `blanks` 至少 1 个且每个 `alts` 非空；
   - `group` 与 `asg` 均非空（说明题目在某个章节组和作业标题之后）。

### 1.6 构建 I/O 契约

| 项 | 约定 |
| --- | --- |
| 输入 | `sys.argv[1]` 或 `DEFAULT_SOURCE = <repo>/data/题库汇总.md`；缺失 → 打印 `[x] 找不到源文件`，退出码 1 |
| 标准输出 | JSON 报告：`{total, answered, unanswered, types, groups, assignments, pendingIds(前20), frontMatter{...}}`；然后 `[ok]` 两行（题库/成品路径与大小） |
| `data/questions.json` | `json.dumps(data, ensure_ascii=False, indent=1)`，UTF-8 |
| `index.html` | `template.html` 中的 `__QUESTIONS_JSON__` 替换为**紧凑 JSON**（`separators=(",",":")`），且 `</` → `<\/` 防脚本截断。模板缺占位符 → 退出码 3 |
| 模板缺失 | 只生成 `data/questions.json`，打印 `[!]` 提示并以 0 返回 |
| 编码 | 读取模板/写文件均 UTF-8；源文件用 `utf-8-sig` 读取 |

## 2. 运行期状态：`localStorage["os_quiz_state_v1"]`（`S`）

`defaultState()` 的结构如下；除特别注明外所有键在创建/读取时都有兜底：

```json
{
  "v": 1,
  "theme": "light",
  "rec": {},
  "wrong": {},
  "favs": [],
  "mockHistory": [],
  "recentMocks": [],
  "exam": null,
  "practice": null,
  "prefs": { "timer": true }
}
```

另有运行时写入的可选键：

- `lastView`：`"home" | "practice" | "mock" | "wrong" | "favs" | "stats"`。不在 `defaultState()` 中（初次为 `undefined`，按非 practice 处理）；由 `go()` / 练习相关函数 / `mockStart()` / `submitExam()` 写入。

### 2.1 顶层字段

| 字段 | 类型 | 说明 / 约束 |
| --- | --- | --- |
| `v` | number | 版本标记，当前恒为 `1`；代码未使用（无迁移逻辑） |
| `theme` | `"light"` \| `"dark"` | 主题；`applyTheme()` 同步到 `<html data-theme>`。导入时若新值非法则保留原主题 |
| `rec` | `{ [qid]: Rec }` | 作答统计（按题聚合，包含自评与模拟考已作答的客观题） |
| `wrong` | `{ [qid]: Wrong }` | 错题本条目 |
| `favs` | `string[]` | 收藏题号，追加顺序；`renderFavs()` 倒序展示；可重复调用 `toggleFav` 切换 |
| `mockHistory` | `MockEntry[]` | 模拟考成绩记录；只保留最近 50 条（`push` 后超限 `shift`） |
| `recentMocks` | `string[][]` | 最近 2 次模拟考抽中的题号列表；用于降低下次抽中权重；每次完成阅卷后 `concat([qids]).slice(-2)` |
| `exam` | `Exam \| null` | 进行中或已交卷待阅卷的模拟考（刷新可恢复）；保存成绩后置 `null` |
| `practice` | `PracticeSession \| null` | 未完成的练习存档；**已完成/已放弃/已提交总结后为 `null`** |
| `prefs` | `{timer:boolean}` | `timer`：模拟考是否开启 120 分钟计时（默认 `true`，由设置页 `#mockTimer` 修改） |
| `lastView` | string（可选） | 最近页面；仅 `'practice'` 且 `practice` 未完成时驱动"刷新自动回练习现场" |

#### Rec（`S.rec[qid]`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `seen` | number | 被判定的累计次数（初始创建为 0，首次 `grade` 后为 1；每次 `grade` +1） |
| `correct` | number | 判对/自评会了 的累计次数 |
| `wrong` | number | 判错/自评没会 的累计次数 |
| `last` | `"correct"` \| `"wrong"` \| `null` | 最近一次判定结果 |
| `at` | number | 最近一次判定时间戳（ms） |

> 总正确率 = `Σcorrect / (Σcorrect + Σwrong)`；已练题目数 = `Object.keys(rec).length`（即至少判定过一次的题数）。不是"做过题数"的严格定义：只翻看/选中未提交的题不会出现在 `rec`。

#### Wrong（`S.wrong[qid]`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `count` | number | 累计答错次数（进入错题本时 +1；答对不会减小） |
| `corrected` | boolean | 是否已订正：答错/没会 → `false`；重做答对/自评会了 → `true`（条目保留，置灰）；再次答错 → 重置 `false` |
| `at` | number | 最近一次答错/进入错题本的时间（错题本按此倒序） |

- 待订正数量 `pendingWrongCount()` = `corrected === false` 的条目数；导航角标、首页、错题本 tab 均用它。
- 错题条目只有用户手动"移除"或清空进度才会删除。

#### MockEntry（`S.mockHistory[]`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `at` | number | 保存成绩时间戳（ms） |
| `total` | number | 总得分 = `obj + sub`（0–100） |
| `obj` | number | 客观题自动得分（0–50） |
| `sub` | number | 主观题自评得分合计（0–50） |
| `used` | number | 答题用时（秒）= `submittedAt - startedAt`（不含阅卷自评时间） |
| `qids` | string[] | 本次 30 道题的题号（顺序：20 单选、5 判断、5 主观） |
| `answers` | `{ [qid]: string[] \| string }` | 用户作答快照：客观题 `["A"]` 形式；主观题字符串 |
| `subScores` | `{ [qid]: number }` | 主观题自评得分 0–10（仅含主观题；缺省按 0） |

> 成绩回顾（`renderExamResult(entry)`）只用上述字段：客观题正确性与得分由 `answers` 与题库 `correctKeys` 现场推导；主观题看 `subScores`。历史成绩列表：模拟考设置页显示最近 8 条、统计页显示最近 10 条。

#### Exam（`S.exam`，进行中/待阅卷）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `startedAt` | number | 开始时间戳 |
| `durationSec` | number | 计时总秒数；关计时为 `0` |
| `endsAt` | number | 截止时间戳（ms）；关计时为 `0` |
| `qids` | string[] | 抽中的 30 题（顺序固定：20 单选、5 判断、5 主观） |
| `answers` | `{ [qid]: string[] \| string }` | 作答：客观题点击选项写入 `[key]`（单选/判断只保留一个）；主观题写字符串 |
| `flags` | string[] | 被标记回顾的题号 |
| `idx` | number | 当前题索引 0–29 |
| `submitted` | boolean | 是否已交卷 |
| `submittedAt` | number（交卷后写入） | 交卷时间戳 |
| `objScore` | number | 客观题自动得分（交卷后写入） |
| `subScores` | `{ [qid]: number }` | 主观题自评 0–10（阅卷滑块写入） |
| `results` | `{ [qid]: {ok:boolean, score:number, skipped?:true} }` | 交卷后为每道客观题写入；未作答客观题 `{ok:false,score:0,skipped:true}`。主观题不在其中 |

> `S.exam.submitted === true` 且 `S.exam !== null` 即"已交卷、待/在阅卷"；点击"保存成绩并完成"后才写 `mockHistory` 并把 `exam` 置 `null`。

#### PracticeSession（`S.practice` = 未完成时的 `PS`）

```json
{
  "list": ["A09-Q01", "A09-Q02", "…"],
  "idx": 0,
  "title": "练习 · 第4章 / A09",
  "states": { "A09-Q01": { "phase": "done", "sel": ["C"], "multi": [], "fill": [], "text": "", "revealed": false, "ok": true, "snapshot": { "rec": null, "wrong": null }, "blanks": null } },
  "results": { "A09-Q01": "correct" },
  "startedAt": 1766000000000,
  "elapsedMs": 12500,
  "lastTick": 1766000012500,
  "finished": false,
  "showCard": false
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `list` | string[] | 本次练习的题号顺序（开始前按 `PF.order` 决定是否打乱） |
| `idx` | number | 当前题索引（0 起） |
| `title` | string | 展示标题（`pfTitle()` 或"错题重练/错题重做/收藏练习/未作答重练"等） |
| `states` | `{ [qid]: QState }` | 每题作答状态（懒创建；见下） |
| `results` | `{ [qid]: "correct" \| "wrong" }` | 已判结果；**缺键 = 未作答**（用于总结页/未答计数/题卡着色） |
| `startedAt` | number | 开始时间 |
| `elapsedMs` | number | 已累计活跃用时（ms）；每次 `savePractice()` 把 `now - lastTick` 累加进去 |
| `lastTick` | number | 上次结算时间；刷新恢复时重置为 `Date.now()`（离线时间不计） |
| `finished` | boolean | 是否已完成；`S.practice` 里只会存 `false` 的会话 |
| `showCard` | boolean | 题卡面板是否展开（随会话持久化） |
| `endedAt` | number（仅内存，完成后写入） | 完成时间（不写入 `S.practice`，因为完成后存档置空） |

**QState（`practice.states[qid]`）**：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `phase` | `"answering" \| "done"` | 是否已判定（自评题展开参考答案不算 done） |
| `sel` | string[] | 单选/判断题已选 key（通常 0 或 1 项）；自评客观题也用它 |
| `multi` | string[] | 多选题（含待批改多选）已选 key |
| `fill` | string[] | 填空题各空输入值，按空索引存放 |
| `text` | string | 主观题草稿文本（或自评客观题无关，恒空） |
| `revealed` | boolean | 自评题是否已展开参考答案 / 作答参考 |
| `ok` | `boolean \| null` | 判定结果；`null` = 未判定 |
| `snapshot` | `{rec: Rec \| null, wrong: Wrong \| null} \| null` | 首次判分前的 `snap(qid)`，用于改判回滚 |
| `blanks` | `boolean[] \| null` | 填空题各空对错（判定后写入） |

### 2.2 判分与统计写入路径（防止口径错乱）

| 动作 | `rec` | `wrong` | 备注 |
| --- | --- | --- | --- |
| 练习客观题判对 | `seen+1, correct+1, last='correct'` | 若已有条目 → `corrected=true` | 一次判分只调用一次 `grade` |
| 练习客观题判错 / 填空判错 / 自评没会 | `seen+1, wrong+1, last='wrong'` | 新建或 `count+1, corrected=false` | 自评会了同理走 `grade(id,true)` |
| 自评/填空改判 | 先 `restore(snapshot)` 再按新结果 `grade` | 同上回滚 | 只能用 `regrade()`，不能直接 `grade` |
| 模拟考客观题作答并交卷 | 同"判对/判错" | 同上 | 未作答不调用 `grade` |
| 模拟考主观题阅卷完成 | 仅在 `attempted`（文本非空或自评 > 0）时 `grade(id, score >= 6)` | 同上 | 未作答且 0 分不记录 |
| 手动移除错题 | 不影响 `rec` | `delete wrong[id]` | 不退还统计 |
| 清空全部进度 | `S = defaultState()` 仅保留 `theme` | 同 | `PS=null; MR=null` |

## 3. 进度导出 / 导入文件契约

### 3.1 导出（`exportProgress()`）

- 文件名：`os-quiz-progress-YYYYMMDD-HHmm.json`（本地时间）。
- 内容（`JSON.stringify(payload, null, 2)`）：

```json
{
  "app": "os-exam-quiz",
  "version": 1,
  "exportedAt": "2026-12-18T14:00:00.000Z",
  "state": { "v": 1, "theme": "light", "rec": {}, "wrong": {}, "favs": [], "mockHistory": [], "recentMocks": [], "exam": null, "practice": null, "prefs": { "timer": true }, "lastView": "home" }
}
```

- `state` 即整个 `S`（包括进行中的 `exam` 和未完成的 `practice` 存档）。

### 3.2 导入（`importProgressFile(file)`）

- 接受两种输入：带 `state` 外壳的导出文件，或裸的 `S` 对象；必须存在 `typeof rec === 'object'`。
- 通过校验后 `confirm` 二次确认（覆盖当前浏览器进度）。
- 合并规则：
  1. `theme`：取旧 `S.theme`；用 `Object.assign(defaultState(), st)` 覆盖；若合并后的 `theme` 不是 `light`/`dark` 则回退为旧主题。
  2. `prefs` 用 `{timer:true}` 兜底；`favs`/`mockHistory`/`recentMocks` 非数组则置 `[]`；`wrong` 非对象置 `{}`。
  3. `practice`：若为对象且 `list` 为非空数组则保留，否则置 `null`；`PS = S.practice || null`；若恢复出练习则给 `PS` 补 `lastTick=Date.now()`、`states/results` 对象、`elapsedMs` 数值，并 `VIEW='practice'`（否则不改 `VIEW`）。`MR=null`。
  4. `save(); applyTheme(); renderNav(); render();` → toast `进度导入成功`；异常 → toast `导入失败：文件格式不正确`。
- 注意：导入是**覆盖**而非合并；浅校验，不检查 `rec/wrong` 内部字段、不校验题号是否存在。

## 4. 兼容性与变更建议

- **加字段**：在 `defaultState()` 加默认值；在 `loadState()` 与 `importProgressFile()` 中补兜底；涉及练习会话则在 `init()` 的恢复逻辑与 `practice` 形状校验里同步；最后改 `build.py`（若属题库 schema）并更新本文档。
- **改语义/删字段**：提升 `S.v` 并在 `loadState()` 写迁移（当前无迁移代码）；或在 `loadState()` 检测旧版本后转换/丢弃旧字段。导入旧文件同样要兼容。
- **题库 schema**：`template.html` 直接读取 `RAW.meta / groups / assignments / questions` 的字段名，变量名不可随意改；`MOCK` 抽题依赖 `type` 与 `hasAnswer` 的取值语义。
- **数量类常量**（历史 50 条、近期 2 次权重 0.25、最近 8/10 条展示、模拟考 20/5/5 题、2/2/10 分、120 分钟）散落在 `template.html` 多处，改动前用 `DEV_GUIDE.md` 的 playbook 搜索清单。
