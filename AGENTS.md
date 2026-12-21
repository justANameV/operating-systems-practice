# AGENTS.md

本文件是给**在本仓库中工作的其他 agent / 开发者**的入口。目标：不读完整源码也能在几分钟内理解项目结构、数据契约、运行方式和修改边界；需要细节时再按索引跳到 `docs/`。

## 项目一句话

一个**单文件、零依赖、可离线**的多题库刷题框架：源码模块化保存在 `src/` 与 `banks/`，由 Python 标准库脚本 `build.py` 校验并内联打包成单个 `index.html`。支持内置多题库切换、浏览器内运行期导入自定义 JSON 题库（IndexedDB 持久化）、各题库独立进度存储（`localStorage`）、题目内嵌配图与点击放大预览。

## 必读文档

| 文档 | 内容 | 什么时候读 |
| --- | --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 总体架构、打包管线、双层存储、题库切换生命周期、富文本图片安全渲染、全部模块与函数索引 | 第一次接触项目 / 要改逻辑 |
| [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) | `BankBundle` / `bank.json` / `questions.json` / `assets` schema、`localStorage` 状态 schema、v2 与旧版导入导出格式 | 要改数据结构 / 题库 / 存档 |
| [`docs/DEV_GUIDE.md`](docs/DEV_GUIDE.md) | 构建与自动化测试命令、常见改动 playbook、DOM/CSS 钩子、已知坑、人工验收清单 | 动手修改前 / 提交前 |
| [`docs/BANK_AUTHORING.md`](docs/BANK_AUTHORING.md) | 新增题库指南、最小 JSON 模板、配图写法与可直接复制给 AI 的造题提示词 | 要新增或整理新题库 |
| [`README.md`](README.md) | 面向普通用户/同学的功能介绍与部署说明 | 对外说明维护 |

## 目录与真相来源（Source of Truth）

```text
.
├── AGENTS.md                        # 本文件：agent 入口
├── README.md                        # 公开项目说明（用户向，中文、脱敏）
├── build.py                         # 题库校验 + CSS/JS/JSON/配图 内联打包器（Python 3.9+ 标准库）
├── index.html                       # 生成物：单文件离线成品（不手改）
├── banks/
│   ├── os/
│   │   ├── bank.json                # 操作系统题库配置（标题、主题色、storageKey、模拟考规则、提示）
│   │   ├── questions.json           # 操作系统题库数据（370 题 / 370 已验证答案）
│   │   └── assets/                  # 17 张 PNG 题目配图（打包时自动转 base64 内嵌）
│   └── example-minimal/             # 最小示例题库（默认不打进线上 index.html）
├── data/questions.json              # 兼容副本（build.py 默认输出时从 banks/os/questions.json 同步）
├── src/
│   ├── index.html                   # 页面骨架（占位符 __APP_CSS__ / __BANKS_JSON__ / __APP_JS__）
│   ├── css/                         # tokens / base / views / quiz / mock / responsive
│   └── js/                          # 00-utils.js ~ 99-app.js，按文件名顺序打包进单一 IIFE
├── tools/parsers/
│   ├── md_to_bank.py                # 通用固定模板 Markdown 解析器（任意课程、含配图重写为 asset:<name>）
│   └── os_md.py                     # 操作系统预设封装（调用 md_to_bank.py，要求归属 [Axx] 作业）
├── tests/
│   ├── test_build.py                # Python unittest：校验器、打包、MD 解析与图片重写
│   └── test_core.js                 # Node node:test：通过 node:vm 测试真实源码与 index.html 语法
└── docs/
    ├── ARCHITECTURE.md
    ├── DATA_MODEL.md
    ├── DEV_GUIDE.md
    └── BANK_AUTHORING.md
```

`index.html` 与 `data/questions.json` **都是生成物**；所有源码改动请改 `src/`、`banks/` 或 `build.py` 后重跑构建。

## 常用命令

```bash
# 1. 默认构建（内置 banks/os -> index.html + 同步 data/questions.json）
python build.py

# 2. 打包多个内置题库
python build.py --banks os,cn
python build.py --all                    # banks/ 下除 example-* 外全部
python build.py --include-example        # 附带 example-minimal 预览多题库切换
python build.py --out path/to/out.html   # 指定输出文件

# 3. 从固定模板 Markdown 更新任意题库与配图，再打包（首次自动生成 bank.json）
python build.py --from-md "path/to/汇总.md" --bank os
python build.py --from-md "path/to/cn.md" --bank cn --all

# 4. 仅校验 / 导出含 base64 配图的独立 JSON BankBundle
python build.py --validate banks/os/questions.json --config banks/os/bank.json
python build.py --export-bundle os --out path/to/os-bundle.json

# 5. 运行无依赖自动化测试
python -m unittest discover -s tests -p "test_*.py" -v
node --test tests/test_core.js
```

## 铁律（修改时必须保持）

1. **单文件、零外部依赖、零网络请求**：不得引入外部脚本/字体/图片 URL/后端接口；配图必须通过 `asset:<filename>`（打包时 base64 内嵌）或安全 MIME 的 `data:image/(png|jpeg|jpg|gif|webp|bmp);base64,...` 呈现。
2. **严禁未转义 HTML 拼接**：所有题库文本、配置文本（`description` / `tips.items`）、用户输入、导入数据均必须经过 `esc()` 或 `renderRichText()`；严禁允许 `data:image/svg+xml` 或外链图片进入 `<img>`。
3. **判分唯一入口是 `grade(id, ok)`**：改判必须走 `regrade(q, st, newOk)`，且 `st.snapshot` 始终保持**首次判分前**的不可变快照（不要覆盖 `st.snapshot`，否则二次改判会重复计数）。
4. **双层存储与进度隔离**：自定义导入题库本体存 **IndexedDB**（`quiz_framework_banks_v1`），避免撑爆 `localStorage`；各题库学习进度独立存 `localStorage[bank.config.storageKey]`；OS 题库固定保留 `os_quiz_state_v1` 以兼容旧进度。
5. **配置驱动，禁止散落魔法数字**：题库标题、主题色、提示文本、题型列表、主观题集合、模拟考配比/分值/合格线/历史上限全部读取 `CURRENT_BANK.config`（`bank.json`）。
6. **缺题 ID 防御性保护**：题库更新可能移除旧题号，访问 `QM[id]` 前需通过 `safeQ(id)` 或存在性过滤，避免渲染崩溃。
7. **练习进度字段同步**：影响练习状态（含 `showCard` 题卡展开状态）的改动必须调用 `savePractice()`。
8. **公开仓库，禁止写入个人信息**：不提交本机绝对路径、用户名、学号/真实姓名、临时测试产物等。
9. **构建与测试双通过**：修改 `src/`、`banks/`、`build.py` 或 `tools/` 后，必须重新运行 `python build.py` 与 Python / Node 两套测试。
