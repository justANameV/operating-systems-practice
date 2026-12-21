# 数据模型（DATA_MODEL）

> 本文档定义四类契约：`BankBundle` / `bank.json`（题库包）、`questions.json`（题目数组与配图引用）、`localStorage` / `IndexedDB`（运行期存储）、进度导入导出文件。

## 1. 题库包 `BankBundle`

`build.py` 注入 `index.html` 的内置题库数组，以及浏览器「题库」页导出的 `.json` 文件，统一采用 `BankBundle` 结构：

```json
{
  "format": "quiz-bank-bundle",
  "schemaVersion": 1,
  "config": { "...": "见 §1.1" },
  "meta": { "title": "...", "source": "...", "total": 370, "answered": 370, "pending": 0, "images": 17 },
  "groups": ["..."],
  "assignments": [],
  "questions": [ "..." ],
  "assets": {
    "A07-Q03-1.png": "data:image/png;base64,..."
  }
}
```

运行期导入同时兼容**极简 JSON**（例如仅含 `{ "id": "...", "title": "...", "questions": [...] }`），由 `normalizeBank()` 自动补全默认 `config`、`groups`、`meta`、`storageKey` 与 `options`（判断题缺省补 `A.对`/`B.错`）。

### 1.1 `config`（`banks/<id>/bank.json`）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `schemaVersion` | number | 否 | 默认 `1` |
| `id` | string | 是 | 唯一标识，匹配 `/^[a-z0-9][a-z0-9_-]{0,48}$/i` |
| `title` | string | 是 | 完整标题（用于 `<title>`、顶栏、首页） |
| `shortName` | string | 否 | 简称（用于切换胶囊与 toast） |
| `logo` | string | 否 | 1–3 位角标文字（如 `OS`、`CN`） |
| `storageKey` | string | 否 | `localStorage` 进度键；默认 `quiz_state_<id>_v1`；OS 题库固定 `os_quiz_state_v1` |
| `legacyApps` | string[] | 否 | 兼容的旧版备份 `app` 名称 |
| `theme` | object | 否 | `{ accent, accent2, accentDark, accent2Dark }`，仅接受 `#RGB`~`#RRGGBBAA` |
| `description` | string | 否 | 首页纯文本描述，支持 `{total}` / `{answered}` / `{pending}` / `{images}` 占位符（渲染时经过 `esc()`） |
| `labels` | object | 否 | `{ group, assignment, pendingHint }` |
| `tips` | object \| null | 否 | `{ title, subtitle, items: string[] }`（**纯文本**，渲染时经过 `esc()`；留空则不显示提示卡） |
| `types` | object | 否 | `{ order: string[], subjective: string[], classes: { [type]: cssClass } }` |
| `mock` | object | 否 | 模拟考规则（见下） |

`config.mock` 字段：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 是否启用模拟考 |
| `minutes` | `120` | 默认倒计时分钟数（`0` 表示不限时） |
| `recentAvoidCount` | `2` | 对最近 N 次模拟考抽过的题降权 |
| `recentWeight` | `0.25` | 降权系数（`0 < w <= 1`） |
| `historyLimit` | `50` | 最多保存历史成绩条数 |
| `setupHistoryLimit` | `8` | 模拟考设置页显示最近条数 |
| `statsHistoryLimit` | `10` | 统计页显示最近条数 |
| `sections` | 20 单选 + 5 判断 + 5 主观 | 数组，每项 `{ id, label, match: { types?: string[], subjective?: boolean }, mode: "auto"\|"self", count, points, passScore? }` |

### 1.2 题目对象（`questions[]`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 题库内唯一题号 |
| `group` | string | 所属分组（缺失时归一化为 `"默认分组"`） |
| `asg` / `asgName` | string | 可选的作业/练习集 ID 与名称 |
| `chapters` | string | 可选章节说明 |
| `type` | string | 必须存在于 `config.types.order` |
| `stem` | string | 题干，支持内嵌图片 `![说明](asset:<文件名>)` 或安全 base64 data URI |
| `options` | `{key,text}[]` | 客观题至少 2 项；文本同样支持图片 |
| `hasAnswer` | boolean | 是否存在已验证参考答案 |
| `answerRaw` | string | 参考答案原文（可含图片） |
| `answer` | object \| null | 单选/多选 `{keys, texts}`；判断 `{value:"对"\|"错"}`；填空 `{blanks:[{no, alts}]}`；主观 `{text}` |
| `myAnswerRaw` | string | 待批改时的作答参考原文（可含图片） |
| `analysis` | string | 解析（可含图片） |
| `kp` | string[] | 知识点标签数组 |

### 1.3 配图资源（`assets`）

- **源码磁盘形式**：`banks/<id>/assets/<filename>`，题目 JSON 中写作 `![说明](asset:<filename>)`。
- **打包/导出 JSON 形式**：`bundle.assets["<filename>"] = "data:image/png;base64,..."`。
- **安全白名单**：仅接受 `png`、`jpeg`、`jpg`、`gif`、`webp`、`bmp` 的 base64 data URI；拒绝 `svg+xml` 与外链 URL。

### 1.4 构建与运行期校验规则

1. `config.id` 合法，`config.title` 非空，`questions` 非空。
2. 题号 `id` 唯一；`type` 均在 `config.types.order` 内；`stem` 非空。
3. 单选/多选/判断至少 2 个选项；有答案时答案键必须在选项内（单选 = 1 键、多选 ≥ 2 键、判断为 `对`/`错`）。
4. 填空题有答案时 `blanks` 非空且每空 `alts` 非空。
5. `build.py` 额外强校验：所有 `asset:<name>` 必须存在于 `assets` 字典且符合安全 MIME 白名单。

## 2. 运行期存储

### 2.1 IndexedDB：`quiz_framework_banks_v1`

- Object Store：`banks`（`keyPath: "id"`）。
- 记录结构：`{ id, updatedAt, bundle: BankBundle }`。
- 若浏览器禁用 IndexedDB，运行期导入的自定义题库会自动降级为仅当前会话内存有效，并在「题库」页提示。

### 2.2 全局偏好：`localStorage["quiz_app_meta_v1"]`

```json
{ "v": 1, "activeBankId": "os", "theme": "light" }
```

首次升级时若该键不存在，会自动从旧键 `os_quiz_state_v1` 读取 `theme` 继承深/浅色偏好。

### 2.3 单题库进度：`localStorage[bank.config.storageKey]`

OS 题库固定使用 `os_quiz_state_v1`；其他题库默认 `quiz_state_<bankId>_v1`。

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
  "prefs": { "timer": true },
  "lastView": "home"
}
```

- `rec[qid]`：`{ seen, correct, wrong, last: "correct"|"wrong"|null, at }`
- `wrong[qid]`：`{ count, corrected: boolean, at }`
- `exam`：在原有字段基础上新增 `sectionMeta`、`objMax`、`subMax`、`totalPoints`，用于历史成绩精确还原当时的模拟考分值配置。
- `mockHistory[]`：保存 `at, total, obj, sub, objMax, subMax, totalPoints, used, qids, sectionMeta, answers, subScores`。
- `practice`：`{ list, idx, title, states, results, startedAt, elapsedMs, lastTick, finished, showCard }`；`states[qid].snapshot` 始终保持**首次判分前**的 `{ rec, wrong }` 快照，确保多次改判幂等。

## 3. 进度导出 / 导入格式

### 3.1 v2 单库导出（顶栏「导出进度」）
```json
{
  "app": "quiz-framework",
  "formatVersion": 2,
  "scope": "single",
  "bankId": "os",
  "storageKey": "os_quiz_state_v1",
  "exportedAt": "2026-12-21T13:00:00.000Z",
  "state": { "...": "当前题库 S" }
}
```

### 3.2 v2 全库导出（统计页「导出全部题库进度」）
```json
{
  "app": "quiz-framework",
  "formatVersion": 2,
  "scope": "all",
  "exportedAt": "2026-12-21T13:00:00.000Z",
  "appMeta": { "v": 1, "activeBankId": "os", "theme": "light" },
  "banks": {
    "os": { "storageKey": "os_quiz_state_v1", "state": { "..." } }
  }
}
```

### 3.3 导入兼容矩阵
`parseProgressPayload()` 同时接受：
1. v2 全库备份（批量恢复匹配的可用题库）；
2. v2 单库备份（自动匹配目标 `bankId` 并在必要时切换过去）；
3. 旧版 OS 备份（`app: "os-exam-quiz"`，自动路由到 `os` 题库）；
4. 通用 `{ state: { rec: {} } }` 或裸状态对象 `{ rec: {} }`（导入到当前激活题库）。

所有导入状态都会先经过 `sanitizeState()` 清洗（过滤已从题库移除的无效练习题号、兜底数组/对象字段、保留全局主题）。
