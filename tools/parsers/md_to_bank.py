#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
通用固定模板 Markdown -> 题库 questions.json + assets/ 转换器（仅使用 Python 3.9+ 标准库）。

支持的固定路标（详见 docs/BANK_AUTHORING.md）：
  ## 任意章节/分组名            （可选；无则归入“默认分组”）
  ### [任意ID] 练习集名称       （可选；如 ### [A01] 第一章作业）
  #### 题号 · 题型              （必需；题号可含字母/数字/-/_，如 CN-01、A12-Q01、Q001）
  **题干**                      （必需）
  **选项**                      （客观题必需；支持 `- `A` 文本` 或 `- A. 文本`）
  **正确答案**                  （可选；单/多选支持 `C:文本;` 或简写 `C` / `ABC`；判断支持 对/错/T/F；填空 `(1) 答案;别名`）
  **我的答案（...）**           （可选；待批改参考答案）
  **解析**                      （可选）
  **知识点**: 词1、词2          （可选，行内标签）
  ![说明](相对路径.png)         （可选；自动复制到 assets/ 并改写为 asset:<filename>）

用法:
    python tools/parsers/md_to_bank.py <源.md> -o banks/cn/questions.json
    python tools/parsers/md_to_bank.py <源.md> --bank cn --title "计算机网络"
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
OPTION_RE = re.compile(r"^-\s*(?:`([A-Z])`|([A-Z])[.、:：])\s*(.*)$")
ASG_RE = re.compile(r"^###\s+\[([A-Za-z0-9_-]+)\]\s+(.+?)\s*$")
Q_HEAD_RE = re.compile(r"^####\s+([A-Za-z0-9][A-Za-z0-9_.-]*)\s*[·・]\s*(.+?)\s*$")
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
    """按固定字段标签把一道题的正文切成 OrderedDict。"""
    lines = strip_trailing_hr(block.split("\n"))
    sections = OrderedDict()
    current = None
    buf = []
    for line in lines:
        stripped = line.strip()
        m = FIELD_RE.match(stripped)
        kp = KP_RE.match(stripped)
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


def parse_answer(qtype: str, raw: str, options: list = None):
    """
    返回 (has_answer, answer_obj)。
    单选/多选同时支持 `C:选项文本;` 与简写字母 `C` / `ABC`（简写时自动从选项补全 texts）。
    """
    if not raw or "原页面未提供" in raw or ("未提交" in raw and "解析" in raw):
        return False, None

    if qtype in ("单选题", "多选题"):
        s = raw.strip()
        m = re.match(r"^([A-Z]+)\s*[:：]\s*(.*)$", s, re.S)
        if m:
            keys = list(m.group(1))
            texts = [t.strip().rstrip(";；").strip() for t in re.split(r"[;；]", m.group(2)) if t.strip()]
            return True, {"keys": keys, "texts": texts}
        m_short = re.match(r"^([A-Z]+)$", s)
        if m_short:
            keys = list(m_short.group(1))
            opt_map = {o["key"]: o["text"] for o in (options or [])}
            texts = [opt_map.get(k, "") for k in keys if opt_map.get(k)]
            return True, {"keys": keys, "texts": texts}
        raise ValueError(f"{qtype}答案无法解析: {raw[:60]!r}")

    if qtype == "判断题":
        v = raw.strip()
        if v in ("对", "正确", "√", "T", "True", "true"):
            return True, {"value": "对"}
        if v in ("错", "错误", "×", "F", "False", "false"):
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
            # 容错：单空直接写答案文本（不含编号）
            alts = [a.strip() for a in re.split(r"[;；]", raw.strip()) if a.strip()]
            if alts:
                blanks.append({"no": 1, "alts": alts})
        if not blanks:
            raise ValueError(f"填空题答案无法解析: {raw[:60]!r}")
        blanks.sort(key=lambda b: b["no"])
        return True, {"blanks": blanks}

    return True, {"text": raw.strip()}


def rewrite_images(text: str, source_dir: Path, collected: dict, warnings: list, qid: str):
    """将本地图片 `![alt](relpath)` 改写为 `![alt](asset:<filename>)`，并记录待复制文件。"""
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
        if asset_name in collected and collected[asset_name] != candidate:
            stem_safe = re.sub(r"[^A-Za-z0-9._-]+", "_", candidate.stem)
            idx = 2
            while f"{stem_safe}_{idx}{ext}" in collected:
                idx += 1
            asset_name = f"{stem_safe}_{idx}{ext}"

        collected[asset_name] = candidate
        return f"![{alt}](asset:{asset_name})"

    return IMG_MD_RE.sub(repl, text)


def parse(
    source: Path,
    assets_dir: Path = None,
    title: str = None,
    require_asg: bool = False,
    known_types: set = None,
):
    text = source.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
    source_dir = source.resolve().parent
    allowed_types = set(known_types) if known_types else set(KNOWN_TYPES)

    # 读取可选 YAML front matter
    fm = {}
    mfm = re.match(r"^---\n(.*?)\n---", text, re.S)
    if mfm:
        for line in mfm.group(1).split("\n"):
            kv = re.match(r"^([\w]+):\s*(.*)$", line)
            if kv:
                fm[kv.group(1)] = kv.group(2).strip()

    lines = text.split("\n")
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
            current_group = mg.group(1).strip()
            current_asg = None
            continue

        ma = ASG_RE.match(line)
        if ma:
            flush_q()
            current_asg = ma.group(1).strip()
            if current_asg not in assignments:
                assignments[current_asg] = {
                    "id": current_asg,
                    "name": ma.group(2).strip(),
                    "group": current_group or "默认分组",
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

        mq = Q_HEAD_RE.match(line)
        if mq:
            flush_q()
            cur_qid, cur_qtype = mq.group(1).strip(), mq.group(2).strip()
            cur_group = current_group or "默认分组"
            cur_asg = current_asg or ""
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

        stem = rewrite_images(sec.get("题干", "").strip(), source_dir, collected_assets, warnings, qid)
        options = []
        for line in sec.get("选项", "").split("\n"):
            mo = OPTION_RE.match(line.strip())
            if mo:
                key = mo.group(1) or mo.group(2)
                opt_txt = rewrite_images(mo.group(3).strip(), source_dir, collected_assets, warnings, qid)
                options.append({"key": key, "text": opt_txt})

        if qtype == "判断题" and not options:
            options = [{"key": "A", "text": "对"}, {"key": "B", "text": "错"}]

        raw_answer = rewrite_images(sec.get("正确答案", "").strip(), source_dir, collected_assets, warnings, qid)
        my_raw = rewrite_images(sec.get("我的答案", "").strip(), source_dir, collected_assets, warnings, qid)
        analysis = rewrite_images(sec.get("解析", "").strip(), source_dir, collected_assets, warnings, qid)

        has_answer, ans = False, None
        if raw_answer:
            try:
                has_answer, ans = parse_answer(qtype, raw_answer, options)
            except ValueError as e:
                errors.append(f"{qid} {e}")

        kp_raw = sec.get("知识点", "")
        kps = [k.strip() for k in re.split(r"[、，,]", kp_raw) if k.strip()]
        a = assignments.get(asg_id, {}) if asg_id else {}
        result.append({
            "id": qid,
            "asg": asg_id,
            "asgName": a.get("name", ""),
            "group": group or a.get("group", "") or "默认分组",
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

    # 仅保留真正包含题目的分组与练习集（自动忽略“作业索引”“章节总览”等说明标题）
    groups = []
    used_asgs = set()
    for q in result:
        if q["group"] and q["group"] not in groups:
            groups.append(q["group"])
        if q["asg"]:
            used_asgs.add(q["asg"])
    used_assignments = [a for aid, a in assignments.items() if aid in used_asgs]

    # ---------- 校验 ----------
    counts = Counter(q["type"] for q in result)
    if not result:
        errors.append("未解析到任何题目（请检查是否使用 `#### 题号 · 题型` 格式）")
    for t in counts:
        if t not in allowed_types:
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
    all_ans_expected = fm_int("questions_with_answer")
    verified_expected = fm_int("questions_with_verified_answer", "questions_with_official_answer")
    ai_expected = fm_int("questions_with_ai_supplied_answer")
    if all_ans_expected is not None:
        if answered != all_ans_expected:
            errors.append(f"有答案题数 {answered} != 源文件声明 {all_ans_expected}")
    elif verified_expected is not None and ai_expected is not None:
        if answered != verified_expected + ai_expected:
            errors.append(f"有答案题数 {answered} != 源文件声明 {verified_expected}+{ai_expected}")
    elif verified_expected is not None and answered != verified_expected:
        errors.append(f"有答案题数 {answered} != 源文件声明 {verified_expected}")
    pending_expected = fm_int("questions_pending_grading")
    if pending_expected is not None and pending != pending_expected:
        errors.append(f"待批改/无答案题数 {pending} != 源文件声明 {pending_expected}")

    for q in result:
        if not q["stem"]:
            errors.append(f"{q['id']} 缺少题干")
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
        if require_asg and not q["asg"]:
            errors.append(f"{q['id']} 缺练习集/作业归属")

    final_title = title or fm.get("title") or source.stem
    report = {
        "total": len(result),
        "answered": answered,
        "unanswered": pending,
        "images": len(collected_assets),
        "types": dict(counts),
        "groups": {g: sum(1 for q in result if q["group"] == g) for g in groups},
        "assignments": {a["id"]: sum(1 for q in result if q["asg"] == a["id"]) for a in used_assignments},
        "pendingIds": [q["id"] for q in result if not q["hasAnswer"]][:20],
        "warnings": warnings,
        "frontMatter": {
            k: fm.get(k)
            for k in (
                "questions_total",
                "questions_with_answer",
                "questions_with_verified_answer",
                "questions_with_ai_supplied_answer",
                "questions_pending_grading",
            )
        },
    }

    data = {
        "meta": {
            "title": final_title,
            "source": source.name,
            "total": len(result),
            "answered": answered,
            "pending": pending,
            "images": len(collected_assets),
        },
        "groups": groups,
        "assignments": used_assignments,
        "questions": result,
    }
    return data, collected_assets, report, errors


def copy_assets(collected_assets: dict, assets_dir: Path):
    if not collected_assets or assets_dir is None:
        return
    assets_dir.mkdir(parents=True, exist_ok=True)
    for asset_name, src_path in collected_assets.items():
        shutil.copy2(src_path, assets_dir / asset_name)


def default_bank_json(bank_id: str, title: str) -> dict:
    logo = re.sub(r"[^A-Za-z0-9]", "", bank_id).upper()[:2] or title[:2]
    return {
        "schemaVersion": 1,
        "id": bank_id,
        "title": title,
        "shortName": title.split("·")[0].strip()[:8] or bank_id,
        "logo": logo,
        "storageKey": f"quiz_state_{bank_id}_v1",
        "theme": {
            "accent": "#0f766e",
            "accent2": "#0d9488",
            "accentDark": "#2dd4bf",
            "accent2Dark": "#5eead4",
        },
        "description": "共 {total} 题，其中 {answered} 题带参考答案。",
        "labels": {
            "group": "章节",
            "assignment": "练习集",
            "pendingHint": "含待批改 / 暂无参考答案的题",
        },
        "types": {
            "order": ["单选题", "多选题", "判断题", "填空题", "简答题", "算法设计题", "论述题"],
            "subjective": ["简答题", "算法设计题", "论述题"],
            "classes": {
                "单选题": "b-single",
                "多选题": "b-multi",
                "判断题": "b-judge",
                "填空题": "b-fill",
                "简答题": "b-short",
                "算法设计题": "b-algo",
                "论述题": "b-essay",
            },
        },
        "mock": {
            "enabled": True,
            "minutes": 60,
            "recentAvoidCount": 2,
            "recentWeight": 0.25,
            "historyLimit": 50,
            "setupHistoryLimit": 8,
            "statsHistoryLimit": 10,
            "sections": [
                {"id": "single", "label": "单选题（自动判分）", "match": {"types": ["单选题"]}, "mode": "auto", "count": 20, "points": 2},
                {"id": "judge", "label": "判断题（自动判分）", "match": {"types": ["判断题"]}, "mode": "auto", "count": 5, "points": 2},
                {"id": "subj", "label": "主观题（交卷后自评）", "match": {"subjective": True}, "mode": "self", "count": 5, "points": 10, "passScore": 6},
            ],
        },
    }


def main():
    parser = argparse.ArgumentParser(description="将固定模板 Markdown 解析为 questions.json 与 assets/")
    parser.add_argument("source", help="源 Markdown 文件路径")
    parser.add_argument("--bank", help="目标题库 ID（设置后自动输出到 banks/<id>/questions.json，并在缺失时创建 bank.json）")
    parser.add_argument("--title", help="题库标题（默认取 front matter title 或文件名）")
    parser.add_argument("-o", "--out", help="输出 questions.json 路径")
    parser.add_argument("--assets-dir", help="输出配图目录（默认输出 JSON 同级 assets/）")
    parser.add_argument("--require-asg", action="store_true", help="强制要求每道题归属 ### [ID] 练习集")
    args = parser.parse_args()

    source = Path(args.source)
    if not source.exists():
        print(f"[x] 找不到源文件: {source}")
        sys.exit(1)

    if args.out:
        out_json = Path(args.out)
    elif args.bank:
        out_json = Path("banks") / args.bank / "questions.json"
    else:
        out_json = Path("questions.json")

    assets_dir = Path(args.assets_dir) if args.assets_dir else (out_json.parent / "assets")
    data, collected_assets, report, errors = parse(
        source,
        assets_dir=assets_dir,
        title=args.title,
        require_asg=args.require_asg,
    )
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

    if args.bank:
        cfg_path = out_json.parent / "bank.json"
        if not cfg_path.exists():
            cfg = default_bank_json(args.bank, data["meta"]["title"])
            cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"[ok] 已生成默认配置: {cfg_path}")


if __name__ == "__main__":
    main()
