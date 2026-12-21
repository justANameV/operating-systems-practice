# 新增题库指南（BANK_AUTHORING）

只需准备一份 JSON 文件即可使用本框架刷题——既可以**直接拖入网页「题库」页**使用，也可以放进 `banks/<id>/` 用 `build.py` 打包进单个 `index.html`。

## 方式 A：最简 JSON（直接拖入网页即可）

适合快速导入，框架会自动补齐默认配置、分组与判断题选项：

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

## 方式 B：内置多题库目录（推荐长期维护）

在 `banks/` 下新建目录（例如 `banks/cn/`）：

```text
banks/cn/
├── bank.json         # 配置标题、简称、Logo、配色、模拟考规则、备考提示
├── questions.json    # 题目列表（与上面结构一致）
└── assets/           # 可选：存放 PNG/JPG/GIF/WEBP 配图
```

参考 [`banks/example-minimal/`](../banks/example-minimal/) 复制修改即可。写完后执行：

```bash
# 校验题库
python build.py --validate banks/cn/questions.json --config banks/cn/bank.json

# 将全部内置题库打包进同一个 index.html
python build.py --all
```

### 在题目中使用配图

1. 将图片（推荐 `.png` 或 `.jpg`）放入 `banks/cn/assets/`，例如 `fig1.png`。
2. 在 `stem`、`options[].text`、`answerRaw` 或 `analysis` 中插入 Markdown 图片语法：
   ```text
   如图所示，请回答问题：![示意图](asset:fig1.png)
   ```
3. 运行 `python build.py` 时，脚本会自动将图片转为 base64 内嵌到 `index.html` 中，完全离线可用。

若想直接拖入网页使用且带配图，可以先运行：

```bash
python build.py --export-bundle cn --out cn-bundle.json
```

或直接在 JSON 顶层添加 `"assets": { "fig1.png": "data:image/png;base64,..." }`。

## 给 AI 的造题提示词模板

把下面提示词和你的课程资料一起发给任意 AI，即可直接生成合法可导入的 JSON 题库：

```text
请把我提供的题目整理成符合以下 schema 的纯 JSON 文件（不要包含注释或多余文字）：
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
        // 单选/多选：{"keys": ["A"], "texts": ["..."]}（多选 keys 至少 2 个）
        // 判断题：{"value": "对"} 或 {"value": "错"}
        // 填空题：{"blanks": [{"no": 1, "alts": ["答案1", "等价写法"]}]}
        // 简答/算法/论述：{"text": "参考答案全文"}
      },
      "analysis": "解析（无则空串）",
      "kp": ["知识点1", "知识点2"]
    }
  ]
}
要求：
1. 每道题 id 唯一，题干 stem 不能为空。
2. 客观题 options 至少 2 项，答案 keys 必须全部在 options 的 key 中。
3. 判断题 options 固定为 [{"key":"A","text":"对"},{"key":"B","text":"错"}]。
4. 如某题无参考答案，设 hasAnswer: false, answerRaw: "", answer: null。
```
