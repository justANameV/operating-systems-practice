# 新增题库指南（BANK_AUTHORING）

本框架支持两种做题库方式，按**题量大小**选择即可：

- **大题库 / 长期维护（> 30 题、有简答/代码/配图、想放 Obsidian 复习）**：推荐 **方式 A（固定模板 Markdown → Python 脚本转 JSON）**，最省输出 token、不怕引号转义崩溃、所见即所得。
- **小批量 / 临时刷（≤ 30–50 题、不留笔记）**：用 **方式 B（AI 直出 JSON → 直接拖入网页「题库」页）**。

---

## 方式 A：固定模板 Markdown → 脚本自动转换（推荐）

### 1. 复制下面这段提示词给任意 AI（约 500 token）

把这段提示词和你的原始资料（HTML 文本 / TXT / 题目文字）一起发给 AI，让它直接输出固定模板 Markdown：

```markdown
请把我提供的题目整理为以下固定格式的 Markdown（直接输出内容，不要额外解释）：

规则：
1. 每份文档开头写 `---` 包裹的 `title: 课程名称`。
2. 每个章节/分组用 `## 分组名`（任意名称）；可选子分组用 `### [ID] 作业名`。
3. 每道题以 `#### 题号 · 题型` 开头；题号唯一（只用字母、数字、-、_，如 CN-01）；
   题型仅限：单选题 | 多选题 | 判断题 | 填空题 | 简答题 | 算法设计题 | 论述题。
4. 字段标签独立成行且严格加粗：`**题干**`、`**选项**`、`**正确答案**`、`**解析**`（可选）、`**知识点**: 词1、词2`（可选，行内）。
5. 选项格式：`- A. 选项文本`（或 ``- `A` 选项文本``）。
6. 正确答案简写即可：单选写字母如 `B`，多选如 `AB`，判断写 `对` 或 `错`，填空多空用 `(1) 答案;等价写法` 换行，主观题直接写参考答案全文。
7. 缺失标准答案的题**不要编造**，省略 `**正确答案**`；如有待核对作答可写 `**我的答案（待批改）**`。
8. 忠实保留原文公式、代码与换行；配图保留为 `![说明](assets/文件名.png)`。

格式样例：
---
title: 示例课程复习
---

## 第一章 基础概念

#### EX-01 · 单选题

**题干**

示例题干内容？

**选项**

- A. 选项一
- B. 选项二
- C. 选项三

**正确答案**

B

**解析**

简要解析（无则省略此块）。

**知识点**: 概念一、概念二

#### EX-02 · 判断题

**题干**

示例判断题陈述。

**正确答案**

对

#### EX-03 · 填空题

**题干**

第一空填（），第二空填（）。

**正确答案**

(1) 答案1;别名1
(2) 答案2

#### EX-04 · 简答题

**题干**

简述某原理。

**正确答案**

参考答案全文，支持多行。
```

### 2. 一条命令转换并打包

保存 AI 输出的 Markdown（如 `cn.md`；如有配图，放在同目录 `assets/` 下），然后运行：

```bash
# 一步完成：解析 Markdown + 复制配图 + 校验 + 自动生成默认 bank.json + 打包进 index.html
python build.py --from-md path/to/cn.md --bank cn --all
```

如果只想先生成 `banks/cn/questions.json` 和 `bank.json`（先调整配色/模拟考规则再打包）：

```bash
python tools/parsers/md_to_bank.py path/to/cn.md --bank cn --title "计算机网络"
python build.py --all
```

如果不想打进总站 `index.html`，而是拖进网页「题库」页临时刷：

```bash
python build.py --export-bundle cn --out cn-bundle.json
```

> 转换器 `md_to_bank.py` 会自动忽略不含题目的 `## 目录` / `## 作业索引` / `## 说明` 标题；如源文件包含 `questions_total` 等 front matter 计数，也会自动做强校验。

---

## 方式 B：最简 JSON（直接拖入网页「题库」页）

适合小批量题目，框架会自动补齐默认配置、分组与判断题选项：

```json
{
  "id": "python-basics",
  "title": "Python 基础刷题",
  "questions": [
    {
      "id": "PY-001",
      "group": "第1章 语法基础",
      "type": "单选题",
      "stem": "以下哪个关键字用于定义函数？",
      "options": [
        { "key": "A", "text": "func" },
        { "key": "B", "text": "def" },
        { "key": "C", "text": "function" },
        { "key": "D", "text": "lambda" }
      ],
      "answer": { "keys": ["B"], "texts": ["def"] },
      "analysis": "Python 使用 def 定义普通函数。",
      "kp": ["函数定义"]
    },
    {
      "id": "PY-002",
      "group": "第1章 语法基础",
      "type": "判断题",
      "stem": "Python 中列表（list）是可变对象。",
      "answer": { "value": "对" }
    }
  ]
}
```

### AI 直出 JSON 提示词（小批量用）

```text
请把我提供的题目整理成纯 JSON 文件（不要包含注释或多余文字）：
{
  "id": "英文小写或数字连字符，如 database-review",
  "title": "课程名称 · 刷题题库",
  "questions": [
    {
      "id": "唯一题号，如 DB-001",
      "group": "章节名",
      "type": "仅限：单选题 | 多选题 | 判断题 | 填空题 | 简答题 | 算法设计题 | 论述题",
      "stem": "题干原文",
      "options": [{"key": "A", "text": "..."}, {"key": "B", "text": "..."}],
      "hasAnswer": true,
      "answerRaw": "参考答案原文",
      "answer": {
        "keys": ["A"],
        "texts": ["..."]
      },
      "analysis": "解析（无则空串）",
      "kp": ["知识点1"]
    }
  ]
}
说明：多选 keys 至少 2 个；判断 answer 为 {"value":"对"|"错"}；填空为 {"blanks":[{"no":1,"alts":["答案","别名"]}]}；主观为 {"text":"参考答案全文"}；无答案设 hasAnswer:false, answerRaw:"", answer:null。
```

---

## 配图写法说明

- **推荐（源码方式）**：将图片（PNG/JPG/GIF/WEBP）放到源 Markdown 同级目录（如 `assets/fig1.png`），题目中写 `![说明](assets/fig1.png)`。运行 `md_to_bank.py` / `build.py` 时会自动复制到 `banks/<id>/assets/` 并改写为 `asset:fig1.png`，打包进 `index.html` 时自动转 base64 内嵌。
- **不要保留外链 URL**：学习通等平台的图片链接易过期或防盗链，离线模式也不会加载。
