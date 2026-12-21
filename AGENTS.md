# AGENTS.md

本文件是给**在本仓库中工作的其他 agent / 开发者**的入口。目标：不读完整源码也能在几分钟内理解项目结构、数据契约、运行方式和修改边界；需要细节时再按索引跳到 `docs/`。

## 项目一句话

把一份 Markdown 格式的《操作系统原理》作业题库解析成 JSON，内嵌进一个**单文件、零依赖、可离线**的刷题网页 `index.html`（练习、错题本、收藏、模拟考、统计、进度导入导出都在浏览器本地完成）。部署方式为 GitHub Pages 静态托管或本地双击打开。

## 必读文档

| 文档 | 内容 | 什么时候读 |
| --- | --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 总体架构、构建管线、运行时状态机、练习/模拟考流程、渲染约定、模块分区与全部 78 个函数的索引 | 第一次接触项目 / 要改逻辑 |
| [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) | 源 Markdown 解析规则、题库 JSON schema、localStorage 状态 schema、导入导出格式、不变量 | 要改数据结构 / 题库 / 存档 |
| [`docs/DEV_GUIDE.md`](docs/DEV_GUIDE.md) | 构建与验证命令、常见改动 playbook、DOM/CSS 钩子、已知坑、人工验收清单 | 动手修改前 / 提交前 |
| [`README.md`](README.md) | 面向普通用户/同学的功能介绍与部署说明 | 对外说明维护 |

## 目录与真相来源（Source of Truth）

```text
.
├── AGENTS.md              # 本文件：agent 入口
├── README.md              # 公开项目说明（用户向，中文、脱敏）
├── build.py               # 解析 Markdown → 校验 → 注入模板 → 输出 index.html / data/questions.json
├── template.html          # 唯一的页面源码（HTML + CSS + 全部 JS，IIFE，无框架）
├── data/questions.json    # build.py 生成的题库数据（中间产物，可读，不手改）
└── docs/
    ├── ARCHITECTURE.md
    ├── DATA_MODEL.md
    └── DEV_GUIDE.md
```

`index.html` **是生成物**：由 `build.py` 把 `data/questions.json` 的压缩 JSON 替换进 `template.html` 的 `__QUESTIONS_JSON__` 占位符得到。不要手改 `index.html`——下次构建会被覆盖；所有页面改动请改 `template.html` 后重跑构建。

## 常用命令

```bash
# 重新生成题库 JSON 与 index.html（Python 3.9+，仅标准库）
python build.py "path/to/作业题目与正确答案汇总.md"

# 或先把源文件放到默认位置 data/题库汇总.md，然后：
python build.py
```

- 构建先做结构 + 数量校验；校验失败会打印 `[x] 校验未通过` 并以退出码 `2` 结束，**不会**写文件。
- 仓库**当前不含自动化测试脚本**；改动后按 `docs/DEV_GUIDE.md` 的人工验收清单在浏览器里逐项过一遍（重点：练习导航/续做、模拟考、错题本、导入导出、窄屏）。

## 铁律（修改时必须保持）

1. **单文件、零外部依赖、零网络请求**：`template.html` 不得引入外部脚本/字体/图片/接口；题库数据通过 `<script id="qdata" type="application/json">` 内嵌。
2. **数据流单向**：源 Markdown →（`build.py`）→ `data/questions.json` →（内嵌）→ `index.html`。若改字段，`build.py` 与 `template.html` 必须同步改，并更新 `docs/DATA_MODEL.md`。
3. **所有动态文本必须经过 `esc()`**（题库题干/选项/答案/解析、用户输入、导入数据等），不要用 `innerHTML` 直接拼接未转义内容。
4. **判分唯一入口是 `grade(id, ok)`**：它同时更新作答统计 `S.rec` 与错题本 `S.wrong`。"改判"必须走快照回滚 `regrade()`（`snap()` → `restore()` → 重新 `grade()`），否则统计与错题本会重复计数。
5. **练习进度字段同步**：`PS`（内存会话）与 `S.practice`（localStorage 存档）是同一形状；任何影响练习状态的改动都要调用 `savePractice()`，并保持 `loadState()` / `init()` / `importProgressFile()` 对 `S.practice` 的形状校验一致。
6. **localStorage 键名固定为 `os_quiz_state_v1`**；结构变化时同步 `defaultState()`、`loadState()`、`importProgressFile()`、清空逻辑与本文件/`docs/DATA_MODEL.md`。当前 `v:1` 仅作标记，没有迁移框架。
7. **模拟考只从 `hasAnswer === true` 的题目抽题**；未作答的题记 0 分但不写入错题本与作答统计；主观题仅当"有作答文本或自评 > 0"才记入统计。
8. **公开仓库，禁止写入个人信息**：不提交本机绝对路径、用户名、学号/真实姓名、私人目录名等；`README.md` 与 `docs/` 保持中性、脱敏的中文表述。测试/临时文件不要提交。
9. 所有界面文案为简体中文；代码保持 ES5 风格（`var`、`function`、字符串拼接），不引入构建工具或 npm 依赖。
10. 提交前 `git status` 自查；`index.html` 若出现仅排版不同的未提交差异，属外部格式化，不要把它当源码修改（以 `template.html` 为准，重新构建即可覆盖）。

## 高频改动速查

| 想做什么 | 去哪里 |
| --- | --- |
| 更新/修正题库、答案 | 改源 Markdown → 重跑 `python build.py <源文件>`（见 `DATA_MODEL.md`） |
| 改判分规则 / 模拟考配比 | `template.html` 中 `gradeMode()`、`submitExam()`、`renderExamGrading()`、`MOCK_*` 常量、`docs/DEV_GUIDE.md` playbook |
| 加筛选项 / 题型 / 导航页 | `docs/DEV_GUIDE.md` 的 playbook（含必须同步修改的位置清单） |
| 改存档结构 / 导入导出 | `defaultState`、`loadState`、`importProgressFile`、`renderStats` 清空、`DATA_MODEL.md` |
| 改样式 / 主题 | `template.html` 顶部 `:root` / `[data-theme="dark"]` CSS 变量与 `@media (max-width:800px)` |
| 公开文档/README | 保持脱敏，不写个人路径与身份信息 |

## 完成任何修改前的检查清单

- [ ] 若改了 `template.html` / `build.py`：已重新运行 `python build.py <源文件>` 且校验通过。
- [ ] `index.html` 能用 `file://` 双击打开，控制台无报错（F12 Console）。
- [ ] 基本流程：开始练习 → 单选/判断/多选/填空/简答或待批改题各答一次 → 上一题回看 → 题卡跳题 → 刷新页面后仍在原题 → 暂存退出后首页可继续 → 完成练习出总结。
- [ ] 模拟考：开始 → 作答/标记/题号跳转 → 交卷 → 主观题滑块自评 → 出成绩并可回顾。
- [ ] 错题本、收藏、统计数字与作答一致；重置会清空进度但保留当前主题。
- [ ] 导出的 JSON 再导入后进度（含未完成练习存档）恢复。
- [ ] 窄屏（约 390px 宽）无横向滚动条；浅色/深色都正常。
- [ ] 没有把临时文件、个人路径或测试产物加入提交。
