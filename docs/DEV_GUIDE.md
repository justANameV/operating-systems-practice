# 开发与修改指南（DEV_GUIDE）

> 面向准备动手改本项目的开发者 / agent。架构见 [`ARCHITECTURE.md`](ARCHITECTURE.md)，数据模型见 [`DATA_MODEL.md`](DATA_MODEL.md)，新增题库见 [`BANK_AUTHORING.md`](BANK_AUTHORING.md)。

## 1. 环境与常用命令

- Python 3.9+（仅标准库）；Node.js 18+（仅用于 `node --test` 自动化测试，无需 `npm install`）。

```bash
# 默认构建（banks/os -> index.html + 同步 data/questions.json）
python build.py

# 构建多个内置题库 / 附带示例题库预览多题库切换
python build.py --all
python build.py --banks os,example-minimal
python build.py --include-example --out tests/_tmp_multi.html

# 从固定模板 Markdown 解析更新任意题库与配图并打包（新题库自动生成默认 bank.json）
python build.py --from-md "path/to/作业题目与正确答案汇总.md" --bank os
python build.py --from-md "path/to/cn.md" --bank cn --all
python tools/parsers/md_to_bank.py "path/to/cn.md" --bank cn --title "计算机网络"

# 仅校验题库 JSON
python build.py --validate banks/os/questions.json --config banks/os/bank.json

# 导出含 base64 配图的独立 JSON（可直接拖入浏览器导入）
python build.py --export-bundle os --out os-bundle.json

# 运行自动化测试
python -m unittest discover -s tests -p "test_*.py" -v
node --test tests/test_core.js
```

## 2. 常见改动 Playbook

### 2.1 新增或修改内置题库
1. 参考 [`BANK_AUTHORING.md`](BANK_AUTHORING.md) 在 `banks/<id>/` 下放入 `bank.json`、`questions.json` 和可选的 `assets/*.png`。
2. `python build.py --validate banks/<id>/questions.json --config banks/<id>/bank.json` 检查通过。
3. 运行 `python build.py --all` 或 `python build.py --banks os,<id>` 打包进 `index.html`。

### 2.2 修改模拟考配比 / 分值 / 合格线
- 直接修改对应题库的 `banks/<id>/bank.json` 中 `mock.sections`（支持 `types` 或 `subjective: true`，`mode: "auto" | "self"`，`count`、`points`、`passScore`），无需改 JS 代码。
- 重跑 `python build.py` 即可生效。

### 2.3 修改界面或核心逻辑
- HTML 骨架：`src/index.html`
- 样式：`src/css/{tokens,base,views,quiz,mock,responsive}.css`
- JS 逻辑：`src/js/00-utils.js` ~ `99-app.js`
- 改完后重跑 `python build.py` + `tests/test_build.py` + `tests/test_core.js`。

### 2.4 新增测试覆盖
- 构建/校验/Markdown 解析回归：加到 `tests/test_build.py`。
- 纯前端逻辑（转义、富文本图片、填空判定、判分快照、存档清洗、模拟考计算、备份解析）：加到 `tests/test_core.js`（通过 `node:vm` 直接加载 `src/js/*.js` 真实源码）。

## 3. 关键 DOM 与 CSS 契约

- 静态钩子（`src/index.html`）：`#brandHome`, `#brandLogo`, `#brandTitle`, `#brandSub`, `#nav [data-view]`, `#themeBtn`, `#exportBtn`, `#importBtn`, `#importFile`, `#app`, `#toast`, `#imgLightbox`, `#imgLightboxImg`, `#imgLightboxCap`, `#imgLightboxClose`, `#banks-data`。
- 图片缩放机制：`#app` 在捕获阶段监听 `IMG[data-zoom]` 点击；在任意富文本区域用 `renderRichText()` 渲染即可自动支持点击放大。
- 阅卷滑块：`renderExamGrading()` 使用 `data-si` / `data-sv` 索引映射，避免将任意题号直接拼入 CSS 选择器。

## 4. 已知坑（Gotchas）

1. **`index.html` 和 `data/questions.json` 是生成物**：不要手改，下次 `build.py` 会覆盖。
2. **不要覆盖 `st.snapshot`**：`regrade()` 依赖首次判分前的不可变快照，覆盖它会导致多次改判重复计数（`tests/test_core.js` 已有回归测试）。
3. **不要在 `bank.json` 的 `description`/`tips.items` 写 HTML**：都会经 `esc()` 纯文本渲染，写标签只会原样显示。
4. **不要允许 `data:image/svg+xml`**：图片白名单仅接受位图格式（png/jpg/jpeg/gif/webp/bmp），防止 SVG 内嵌脚本 XSS。
5. **自定义题库删除与进度**：移除自定义题库时默认弹窗询问是否同时清空对应 `localStorage` 进度；只删题库不删进度时，重新导入同 ID 可无缝恢复进度。
6. **公开仓库规范**：不要提交本机绝对路径、个人隐私信息或临时调试产物（如 `tests/_tmp_*.html`）。

## 5. 人工验收清单（改动后抽检）

1. 双击 `index.html`（`file://`），F12 Console 无红色报错、无外部网络请求。
2. **操作系统题库**：370 题 / 370 已验证答案 / 17 张配图；抽查 `A07-Q03`、`A12-Q20`（双图并排）、`A05-Q09`（大图），浅/深色清晰，点击可放大、`Esc` 可关闭。
3. **练习流程**：单选/多选/判断/填空/简答各答一题；填空与自评连续切换改判 3 次确认统计不翻倍；展开/收起题卡后刷新仍保留展开状态。
4. **模拟考**：30 题（20×2 + 5×2 + 5×10 = 100 分），主观滑块实时算分，保存并逐题回顾。
5. **多题库切换**：用 `python build.py --include-example --out tests/_tmp_multi.html` 打开，在「题库」页切换 OS 与计网示例，确认标题/Logo/主题色/模拟考规则/进度均独立隔离；或在默认 `index.html` 导入 `banks/example-minimal` 导出的 JSON 验证 IndexedDB 持久化（刷新仍在）。
6. **备份导入导出**：验证旧版 `os-exam-quiz` JSON、v2 单库 JSON、v2 全库 JSON 均可恢复。
7. **窄屏（约 390px 宽）**：所有页面（含「题库」页与图片放大预览）无横向滚动条。
