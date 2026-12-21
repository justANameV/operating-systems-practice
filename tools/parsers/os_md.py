#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
将《操作系统原理》汇总 Markdown 解析为通用题库 questions.json，
并把题干/选项/答案/解析中引用的本地配图复制到同级 assets/ 目录，
同时将图片链接改写为可移植的 `asset:<filename>` 引用。

用法:
    python tools/parsers/os_md.py <源md路径> -o banks/os/questions.json
    python tools/parsers/os_md.py <源md路径> -o banks/os/questions.json --assets-dir banks/os/assets
"""
import argparse
import json
import re
import shutil
import sys
from collections import Counter, OrderedDict
from pathlib import Path
from urllib.parse import unquote

SUBJECTIVE_TYPES = {"简答题", "算法设计题", "论述题", "填空题"}
OBJECTIVE_TYPES = {"单选题", "多选题", "判断题"}
KNOWN_TYPES = OBJECTIVE_TYPES | SUBJECTIVE_TYPES

FIELD_RE = re.compile(r"^\*\*(题干|选项|正确答案|解析|我的答案[^*]*)\*\*\s*$")
KP_RE = re.compile(r"^\*\*知识点\*\*\s*[:：]\s*(.*)$")
OPTION_RE = re.compile(r"^-\s*`([A-Z])`\s*(.*)$")
IMG_MD_RE = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
ALLOWED_IMG_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}


def clean(text: str) -> str:
    return text.strip("\n").strip()


def strip_trailing_hr(lines):
    """仅移除题目块末尾的独立 `---` 分隔线（避免误截断正文内部的 ---）。"""
    out = list(lines)
    while out and not out[-1].strip():
        out.pop()
    while out and out[-1].strip() == "---":
        out.pop()
        while out and not out[-1].strip():
            out.pop()
    return out


def parse_fields(block: str):
    """按字段标签把一道题的正文切成 {题干, 选项, 正确答案, 解析, 知识点, 我的答案}"""
    lines = strip_trailing_hr(block.split("\n"))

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
    if not raw or "原页面未提供" in raw or ("未提交" in raw and "解析" in raw):
        return False, None
    if qtype in ("单选题", "多选题"):
        m = re.match(r"^([A-Z]+)\s*[:：]\s*(.*)$", raw, re.S)
        if not m:
            raise ValueError(f"{qtype}答案无法解析: {raw[:60]!r}")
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


def rewrite_images(text: str, source_dir: Path, assets_dir: Path, collected: dict, warnings: list, qid: str):
    """
    将 Markdown 中的本地图片 `![alt](relpath)` 改写为 `![alt](asset:<filename>)`，
    并记录待复制文件到 collected ({asset_name: src_path})。
    """
    if not text or "![" not in text:
        return text

    def repl(match):
        alt = match.group(1)
        raw_target = match.group(2).strip()
        if raw_target.startswith(("asset:", "data:")):
            return match.group(0)
        if re.match(r"^https?://", raw_target, re.I):
            warnings.append(f"{qid} 包含外部图片 URL（离线模式下不加载）: {raw_target}")
            return match.group(0)

        rel_decoded = unquote(raw_target).replace("\\", "/")
        candidate = (source_dir / rel_decoded).resolve()
        # 防止路径越界（必须位于源目录或其子目录内）
        try:
            candidate.relative_to(source_dir.resolve())
        except ValueError:
            warnings.append(f"{qid} 图片路径越界，已跳过: {raw_target}")
            return match.group(0)

        if not candidate.exists() or not candidate.is_file():
            warnings.append(f"{qid} 找不到图片文件: {raw_target}")
            return match.group(0)

        ext = candidate.suffix.lower()
        if ext not in ALLOWED_IMG_EXTS:
            warnings.append(f"{qid} 不支持的图片扩展名 ({ext}): {raw_target}")
            return match.group(0)

        asset_name = candidate.name
        # 同名但来自不同子目录时避免冲突
        if asset_name in collected and collected[asset_name] != candidate:
            stem_safe = re.sub(r"[^A-Za-z0-9._-]+", "_", candidate.stem)
            idx = 2
            while f"{stem_safe}_{idx}{ext}" in collected:
                idx += 1
            asset_name = f"{stem_safe}_{idx}{ext}"

        collected[asset_name] = candidate
        return f"![{alt}](asset:{asset_name})"

    rewritten = IMG_MD_RE.sub(repl, text)
    if assets_dir is not None and collected:
        assets_dir.mkdir(parents=True, exist_ok=True)
    return rewritten


def parse(source: Path, assets_dir: Path = None):
    text = source.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
    source_dir = source.resolve().parent

    # 读取 YAML 风格 front matter（用于校验题量/答案数）
    fm = {}
    mfm = re.match(r"^---\n(.*?)\n---", text, re.S)
    if mfm:
        for line in mfm.group(1).split("\n"):
            kv = re.match(r"^([\w]+):\s*(.*)$", line)
            if kv:
                fm[kv.group(1)] = kv.group(2).strip()

    lines = text.split("\n")
    groups = []
    assignments = OrderedDict()
    current_group = None
    current_asg = None

    ordered = []
    cur_qid = None
    cur_qtype = None
    cur_group = None
    cur_asg = None
    cur_lines = []

    def flush_q():
        nonlocal cur_qid, cur_qtype, cur_lines
        if cur_qid is not None:
            ordered.append({
                "id": cur_qid,
                "type": cur_qtype,
                "group": cur_group,
                "asg": cur_asg,
                "body": "\n".join(cur_lines),
            })
        cur_qid, cur_qtype, cur_lines = None, None, []

    for line in lines:
        mg = re.match(r"^##\s+(.+?)\s*$", line)
        if mg:
            flush_q()
            if (mg.group(1).startswith("第") or mg.group(1).startswith("期中")) and "作业索引" not in mg.group(1):
                current_group = mg.group(1)
                if current_group not in groups:
                    groups.append(current_group)
            continue

        ma = re.match(r"^###\s+\[([A-Z]\d+)\]\s+(.+?)\s*$", line)
        if ma:
            flush_q()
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
            continue

        if current_asg and cur_qid is None and line.startswith("- "):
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
        elif cur_qid is not None:
            cur_lines.append(line)
    flush_q()

    result = []
    errors = []
    warnings = []
    collected_assets = OrderedDict()

    for item in ordered:
        qid, qtype, group, asg_id = item["id"], item["type"], item["group"], item["asg"]
        sec = parse_fields(item["body"])

        stem = rewrite_images(sec.get("题干", "").strip(), source_dir, assets_dir, collected_assets, warnings, qid)
        options = []
        for line in sec.get("选项", "").split("\n"):
            mo = OPTION_RE.match(line.strip())
            if mo:
                opt_txt = rewrite_images(mo.group(2).strip(), source_dir, assets_dir, collected_assets, warnings, qid)
                options.append({"key": mo.group(1), "text": opt_txt})

        raw_answer = sec.get("正确答案", "").strip()
        raw_answer = rewrite_images(raw_answer, source_dir, assets_dir, collected_assets, warnings, qid)
        my_raw = rewrite_images(sec.get("我的答案", "").strip(), source_dir, assets_dir, collected_assets, warnings, qid)
        analysis = rewrite_images(sec.get("解析", "").strip(), source_dir, assets_dir, collected_assets, warnings, qid)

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
            "analysis": analysis,
            "kp": kps,
        })

    # ---------- 校验 ----------
    counts = Counter(q["type"] for q in result)
    if not result:
        errors.append("未解析到任何题目")
    for t in counts:
        if t not in KNOWN_TYPES:
            errors.append(f"存在未知题型: {t}")

    seen_ids = set()
    for q in result:
        if q["id"] in seen_ids:
            errors.append(f"重复题号: {q['id']}")
        seen_ids.add(q["id"])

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
                if q["type"] == "判断题" and q["answer"]["value"] not in ("对", "错"):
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
        "images": len(collected_assets),
        "types": dict(counts),
        "groups": {g: sum(1 for q in result if q["group"] == g) for g in groups},
        "assignments": {a: sum(1 for q in result if q["asg"] == a) for a in assignments},
        "pendingIds": [q["id"] for q in result if not q["hasAnswer"]][:20],
        "warnings": warnings,
        "frontMatter": {k: fm.get(k) for k in ("questions_total", "questions_with_verified_answer", "questions_pending_grading")},
    }

    data = {
        "meta": {
            "title": "操作系统原理 · 期末刷题",
            "source": source.name,
            "total": len(result),
            "answered": answered,
            "pending": pending,
            "images": len(collected_assets),
        },
        "groups": groups,
        "assignments": list(assignments.values()),
        "questions": result,
    }
    return data, collected_assets, report, errors


def copy_assets(collected_assets: dict, assets_dir: Path):
    if not collected_assets:
        return
    assets_dir.mkdir(parents=True, exist_ok=True)
    for asset_name, src_path in collected_assets.items():
        dst = assets_dir / asset_name
        shutil.copy2(src_path, dst)


def main():
    parser = argparse.ArgumentParser(description="解析《操作系统原理》汇总 Markdown 为 questions.json 与 assets/")
    parser.add_argument("source", help="源 Markdown 文件路径")
    parser.add_argument("-o", "--out", default="banks/os/questions.json", help="输出 questions.json 路径")
    parser.add_argument("--assets-dir", default=None, help="输出配图目录（默认输出 JSON 同级 assets/）")
    args = parser.parse_args()

    source = Path(args.source)
    if not source.exists():
        print(f"[x] 找不到源文件: {source}")
        sys.exit(1)

    out_json = Path(args.out)
    assets_dir = Path(args.assets_dir) if args.assets_dir else (out_json.parent / "assets")

    data, collected_assets, report, errors = parse(source, assets_dir=assets_dir)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if errors:
        print("\n[x] 校验未通过:")
        for e in errors:
            print("   -", e)
        sys.exit(2)

    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    copy_assets(collected_assets, assets_dir)
    print(f"\n[ok] 题库: {out_json} ({out_json.stat().st_size / 1024:.1f} KB)")
    if collected_assets:
        print(f"[ok] 配图: {assets_dir} ({len(collected_assets)} 张)")


if __name__ == "__main__":
    main()
