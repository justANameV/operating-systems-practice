#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把《操作系统原理_作业题目与正确答案汇总.md》解析成题库 JSON，
再注入 template.html，生成可直接双击打开 / 上传 GitHub Pages 的单文件 index.html。

用法:
    python build.py                # 使用默认源文件路径
    python build.py <源md路径>     # 指定源文件
"""
import json
import re
import sys
from collections import Counter, OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_SOURCE = ROOT / "data" / "题库汇总.md"  # 默认源文件；也可通过命令行参数指定
TEMPLATE = ROOT / "template.html"
OUT_HTML = ROOT / "index.html"
OUT_JSON = ROOT / "data" / "questions.json"

SUBJECTIVE_TYPES = {"简答题", "算法设计题", "论述题", "填空题"}
OBJECTIVE_TYPES = {"单选题", "多选题", "判断题"}

FIELD_RE = re.compile(r"^\*\*(题干|选项|正确答案|解析|我的答案[^*]*)\*\*\s*$")
KP_RE = re.compile(r"^\*\*知识点\*\*\s*[:：]\s*(.*)$")
OPTION_RE = re.compile(r"^-\s*`([A-Z])`\s*(.*)$")
Q_HEAD_RE = re.compile(r"^([A-Z]\d+-Q\d+)\s*·\s*(.+?)\s*$")


def clean(text: str) -> str:
    return text.strip("\n").strip()


def parse_fields(block: str):
    """按字段标签把一道题的正文切成 {题干, 选项, 正确答案, 解析, 知识点}"""
    # 去掉最后一个 --- 之后的内容（下一份作业的标题/元数据）
    lines = block.split("\n")
    cut = len(lines)
    for i, line in enumerate(lines):
        if line.strip() == "---":
            cut = i
            break
    lines = lines[:cut]

    sections = OrderedDict()
    current = None
    buf = []
    for line in lines:
        m = FIELD_RE.match(line.strip())
        kp = KP_RE.match(line.strip())
        if m:
            if current:
                sections[current] = clean("\n".join(buf))
            key = m.group(1)
            if key.startswith("我的答案"):
                key = "我的答案"
            current = key
            buf = []
        elif kp:
            if current:
                sections[current] = clean("\n".join(buf))
                current = None
                buf = []
            sections["知识点"] = kp.group(1).strip()
        else:
            if current:
                buf.append(line)
    if current:
        sections[current] = clean("\n".join(buf))
    return sections


def parse_answer(qtype: str, raw: str):
    """返回 (has_answer, answer_obj)"""
    if not raw or "原页面未提供" in raw or "未提交" in raw and "解析" in raw:
        return False, None
    if qtype == "单选题":
        m = re.match(r"^([A-Z]+)\s*[:：]\s*(.*)$", raw, re.S)
        if not m:
            raise ValueError(f"单选题答案无法解析: {raw[:60]!r}")
        keys = list(m.group(1))
        texts = [t.strip().rstrip(";；").strip() for t in re.split(r"[;；]", m.group(2)) if t.strip()]
        return True, {"keys": keys, "texts": texts}
    if qtype == "多选题":
        m = re.match(r"^([A-Z]+)\s*[:：]\s*(.*)$", raw, re.S)
        if not m:
            raise ValueError(f"多选题答案无法解析: {raw[:60]!r}")
        keys = list(m.group(1))
        texts = [t.strip().rstrip(";；").strip() for t in re.split(r"[;；]", m.group(2)) if t.strip()]
        return True, {"keys": keys, "texts": texts}
    if qtype == "判断题":
        v = raw.strip()
        if v in ("对", "正确", "√", "T", "True"):
            return True, {"value": "对"}
        if v in ("错", "错误", "×", "F", "False"):
            return True, {"value": "错"}
        raise ValueError(f"判断题答案无法解析: {raw[:60]!r}")
    if qtype == "填空题":
        blanks = []
        for line in raw.split("\n"):
            m = re.match(r"^\((\d+)\)\s*(.*)$", line.strip())
            if m:
                alts = [a.strip().rstrip(";；").strip() for a in re.split(r"[;；]", m.group(2)) if a.strip()]
                blanks.append({"no": int(m.group(1)), "alts": alts})
        if not blanks:
            raise ValueError(f"填空题答案无法解析: {raw[:60]!r}")
        blanks.sort(key=lambda b: b["no"])
        return True, {"blanks": blanks}
    # 主观题
    return True, {"text": raw.strip()}


def parse(source: Path):
    text = source.read_text(encoding="utf-8-sig").replace("\r\n", "\n")

    # 读取 YAML 风格 front matter（用于校验题量/答案数）
    fm = {}
    mfm = re.match(r"^---\n(.*?)\n---", text, re.S)
    if mfm:
        for line in mfm.group(1).split("\n"):
            kv = re.match(r"^([\w]+):\s*(.*)$", line)
            if kv:
                fm[kv.group(1)] = kv.group(2).strip()

    lines = text.split("\n")

    groups = []          # 章节组标题（按出现顺序）
    assignments = OrderedDict()  # id -> meta
    current_group = None
    current_asg = None

    # 按整篇文档顺序扫描，维护 group / assignment 归属，并收集题目块
    ordered = []
    cur_qid = None
    cur_qtype = None
    cur_group = None
    cur_asg = None
    cur_lines = []

    def flush_q():
        nonlocal cur_qid, cur_qtype, cur_lines
        if cur_qid is not None:
            ordered.append({"id": cur_qid, "type": cur_qtype, "group": cur_group,
                            "asg": cur_asg, "body": "\n".join(cur_lines)})
        cur_qid, cur_qtype, cur_lines = None, None, []

    for line in lines:
        mg = re.match(r"^##\s+(.+?)\s*$", line)
        if mg and (mg.group(1).startswith("第") or mg.group(1).startswith("期中")) and "作业索引" not in mg.group(1):
            current_group = mg.group(1)
            if current_group not in groups:
                groups.append(current_group)
        ma = re.match(r"^###\s+\[([A-Z]\d+)\]\s+(.+?)\s*$", line)
        if ma:
            current_asg = ma.group(1)
            if current_asg not in assignments:
                assignments[current_asg] = {
                    "id": current_asg,
                    "name": ma.group(2).strip(),
                    "group": current_group,
                    "chapters": "",
                    "primaryChapter": "",
                    "status": "",
                    "teacherFocus": "",
                }
        if current_asg and line.startswith("- "):
            kv = re.match(r"^-\s*([\w_]+)\s*[:：]\s*(.*)$", line)
            if kv:
                k, v = kv.group(1), kv.group(2).strip()
                meta = assignments[current_asg]
                if k == "chapters":
                    meta["chapters"] = v
                elif k == "primary_chapter":
                    meta["primaryChapter"] = v
                elif k == "status":
                    meta["status"] = v
                elif k == "teacher_focus":
                    meta["teacherFocus"] = v

        mq = re.match(r"^####\s+([A-Z]\d+-Q\d+)\s*·\s*(.+?)\s*$", line)
        if mq:
            flush_q()
            cur_qid, cur_qtype = mq.group(1), mq.group(2).strip()
            cur_group, cur_asg = current_group, current_asg
        elif cur_qid is not None and not line.startswith("## "):
            cur_lines.append(line)
    flush_q()

    result = []
    errors = []
    for item in ordered:
        qid, qtype, group, asg_id = item["id"], item["type"], item["group"], item["asg"]
        block = item["body"]
        sec = parse_fields(block)
        stem = sec.get("题干", "").strip()
        options = []
        for line in sec.get("选项", "").split("\n"):
            mo = OPTION_RE.match(line.strip())
            if mo:
                options.append({"key": mo.group(1), "text": mo.group(2).strip()})
        raw_answer = sec.get("正确答案", "").strip()
        my_raw = sec.get("我的答案", "").strip()
        has_answer, ans = False, None
        if raw_answer:
            try:
                has_answer, ans = parse_answer(qtype, raw_answer)
            except ValueError as e:
                errors.append(f"{qid} {e}")
        kp_raw = sec.get("知识点", "")
        kps = [k.strip() for k in re.split(r"[、，,]", kp_raw) if k.strip()]
        a = assignments.get(asg_id, {})
        result.append({
            "id": qid,
            "asg": asg_id,
            "asgName": a.get("name", ""),
            "group": group or a.get("group", ""),
            "chapters": a.get("chapters", ""),
            "type": qtype,
            "stem": stem,
            "options": options,
            "hasAnswer": has_answer,
            "answerRaw": raw_answer if has_answer else "",
            "answer": ans,
            "myAnswerRaw": my_raw,
            "analysis": sec.get("解析", "").strip(),
            "kp": kps,
        })

    # ---------- 校验 ----------
    counts = Counter(q["type"] for q in result)
    known_types = set(OBJECTIVE_TYPES) | {"填空题", "简答题", "算法设计题", "论述题"}
    if len(result) == 0:
        errors.append("未解析到任何题目")
    for t in counts:
        if t not in known_types:
            errors.append(f"存在未知题型: {t}")

    # 与源文件 front matter 声明的数量核对（源文件更新后自动跟随）
    def fm_int(*keys):
        for k in keys:
            v = fm.get(k, "")
            if v.isdigit():
                return int(v)
        return None

    answered = sum(1 for q in result if q["hasAnswer"])
    pending = len(result) - answered
    total_expected = fm_int("questions_total")
    if total_expected is not None and len(result) != total_expected:
        errors.append(f"总题数 {len(result)} != 源文件声明 {total_expected}")
    verified_expected = fm_int("questions_with_verified_answer", "questions_with_official_answer")
    if verified_expected is not None and answered != verified_expected:
        errors.append(f"有答案题数 {answered} != 源文件声明 {verified_expected}")
    pending_expected = fm_int("questions_pending_grading")
    if pending_expected is not None and pending != pending_expected:
        errors.append(f"待批改/无答案题数 {pending} != 源文件声明 {pending_expected}")

    for q in result:
        if not q["stem"]:
            errors.append(f"{q['id']} 缺题干")
        if q["type"] in OBJECTIVE_TYPES:
            if len(q["options"]) < 2:
                errors.append(f"{q['id']} 选项不足: {len(q['options'])}")
            if q["hasAnswer"]:
                keys = {o["key"] for o in q["options"]}
                if q["type"] in ("单选题", "多选题"):
                    if not q["answer"] or not set(q["answer"]["keys"]) <= keys:
                        errors.append(f"{q['id']} 答案键不在选项中")
                    if q["type"] == "单选题" and len(q["answer"]["keys"]) != 1:
                        errors.append(f"{q['id']} 单选题答案键数={len(q['answer']['keys'])}")
                    if q["type"] == "多选题" and len(q["answer"]["keys"]) < 2:
                        errors.append(f"{q['id']} 多选题答案键数<2")
                if q["type"] == "判断题":
                    if q["answer"]["value"] not in ("对", "错"):
                        errors.append(f"{q['id']} 判断题答案异常")
        elif q["type"] == "填空题" and q["hasAnswer"]:
            if len(q["answer"]["blanks"]) < 1 or any(not b["alts"] for b in q["answer"]["blanks"]):
                errors.append(f"{q['id']} 填空答案异常")
        if not q["group"] or not q["asg"]:
            errors.append(f"{q['id']} 缺章节/作业归属")

    report = {
        "total": len(result),
        "answered": answered,
        "unanswered": pending,
        "types": dict(counts),
        "groups": {g: sum(1 for q in result if q["group"] == g) for g in groups},
        "assignments": {a: sum(1 for q in result if q["asg"] == a) for a in assignments},
        "pendingIds": [q["id"] for q in result if not q["hasAnswer"]][:20],
        "frontMatter": {k: fm.get(k) for k in ("questions_total", "questions_with_verified_answer", "questions_pending_grading")},
    }

    data = {
        "meta": {
            "title": "操作系统原理 · 期末刷题",
            "source": source.name,
            "total": len(result),
            "answered": answered,
            "pending": pending,
        },
        "groups": groups,
        "assignments": list(assignments.values()),
        "questions": result,
    }
    return data, report, errors


def main():
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not source.exists():
        print(f"[x] 找不到源文件: {source}")
        sys.exit(1)
    data, report, errors = parse(source)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if errors:
        print("\n[x] 校验未通过:")
        for e in errors:
            print("   -", e)
        sys.exit(2)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")

    if not TEMPLATE.exists():
        print("[!] 题库 JSON 已生成；未找到 template.html，跳过 index.html 生成")
        return
    tpl = TEMPLATE.read_text(encoding="utf-8")
    if "__QUESTIONS_JSON__" not in tpl:
        print("[x] template.html 中缺少 __QUESTIONS_JSON__ 占位符")
        sys.exit(3)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    html = tpl.replace("__QUESTIONS_JSON__", payload)
    OUT_HTML.write_text(html, encoding="utf-8")
    print(f"\n[ok] 题库: {OUT_JSON} ({OUT_JSON.stat().st_size/1024:.1f} KB)")
    print(f"[ok] 成品: {OUT_HTML} ({OUT_HTML.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    main()
