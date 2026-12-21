#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
单网页多题库刷题框架 · 校验与打包脚本（仅使用 Python 3.9+ 标准库）

常用用法:
    python build.py                                     # 默认打包 banks/os -> index.html
    python build.py --all                               # 打包 banks/ 下除 example-* 外全部题库
    python build.py --banks os,mybank                   # 指定内置题库列表与顺序
    python build.py --include-example                   # 附带 example-minimal 用于预览多题库切换
    python build.py --out dist/custom.html              # 指定输出 HTML 路径
    python build.py --from-md <源.md> --bank os         # 先解析 OS Markdown 更新题库，再打包
    python build.py --export-bundle os --out os.json    # 导出含 base64 配图的独立 BankBundle JSON
    python build.py --validate path/to/bundle.json      # 仅校验题库 JSON
"""
import argparse
import base64
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC_DIR = ROOT / "src"
BANKS_DIR = ROOT / "banks"
OUT_HTML_DEFAULT = ROOT / "index.html"
COMPAT_OS_JSON = ROOT / "data" / "questions.json"

BANK_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,48}$", re.I)
IMG_MD_RE = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
SAFE_IMG_DATA_RE = re.compile(r"^data:image/(png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=\s]+$", re.I)
EXT_MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
}
DEFAULT_TYPES = {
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
}


def encode_image_file(path: Path) -> str:
    ext = path.suffix.lower()
    mime = EXT_MIME.get(ext)
    if not mime:
        raise ValueError(f"不支持的图片格式: {path.name}")
    b64 = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


def collect_asset_refs(questions: list) -> list:
    refs = []
    seen = set()
    for q in questions:
        if not isinstance(q, dict):
            continue
        fields = [q.get("stem", ""), q.get("answerRaw", ""), q.get("myAnswerRaw", ""), q.get("analysis", "")]
        for o in q.get("options") or []:
            if isinstance(o, dict):
                fields.append(o.get("text", ""))
        for txt in fields:
            if not txt or "![" not in str(txt):
                continue
            for m in IMG_MD_RE.finditer(str(txt)):
                target = m.group(2).strip()
                if target.startswith("asset:"):
                    name = target[6:]
                    if name not in seen:
                        seen.add(name)
                        refs.append(name)
    return refs


def load_bank_bundle(bank_dir: Path) -> dict:
    cfg_path = bank_dir / "bank.json"
    q_path = bank_dir / "questions.json"
    if not q_path.exists():
        raise FileNotFoundError(f"缺少题库文件: {q_path}")
    raw_q = json.loads(q_path.read_text(encoding="utf-8-sig"))
    raw_cfg = json.loads(cfg_path.read_text(encoding="utf-8-sig")) if cfg_path.exists() else {}
    return build_bundle(raw_q, raw_cfg, assets_dir=bank_dir / "assets", source_name=q_path.name)


def build_bundle(raw_q: dict, raw_cfg: dict = None, assets_dir: Path = None, source_name: str = "") -> dict:
    cfg = dict(raw_cfg) if isinstance(raw_cfg, dict) else {}
    if isinstance(raw_q.get("config"), dict) and not cfg:
        cfg = dict(raw_q["config"])
    meta_in = raw_q.get("meta") if isinstance(raw_q.get("meta"), dict) else {}

    cfg.setdefault("schemaVersion", 1)
    cfg.setdefault("id", raw_q.get("id") or "custom")
    cfg.setdefault("title", meta_in.get("title") or cfg["id"])
    if not isinstance(cfg.get("types"), dict):
        cfg["types"] = dict(DEFAULT_TYPES)
    else:
        cfg["types"].setdefault("order", list(DEFAULT_TYPES["order"]))
        cfg["types"].setdefault("subjective", list(DEFAULT_TYPES["subjective"]))
        cfg["types"].setdefault("classes", dict(DEFAULT_TYPES["classes"]))

    questions = raw_q.get("questions") if isinstance(raw_q.get("questions"), list) else []
    groups = list(raw_q.get("groups") or [])
    for q in questions:
        if isinstance(q, dict) and q.get("group") and q["group"] not in groups:
            groups.append(q["group"])
    assignments = list(raw_q.get("assignments") or [])

    assets = {}
    if isinstance(raw_q.get("assets"), dict):
        for k, v in raw_q["assets"].items():
            if isinstance(v, str) and SAFE_IMG_DATA_RE.match(v.strip()):
                assets[k] = v.strip()

    if assets_dir is not None and assets_dir.exists():
        for name in collect_asset_refs(questions):
            if name in assets:
                continue
            cand = (assets_dir / name).resolve()
            try:
                cand.relative_to(assets_dir.resolve())
            except ValueError:
                continue
            if cand.exists() and cand.is_file() and cand.suffix.lower() in EXT_MIME:
                assets[name] = encode_image_file(cand)

    answered = sum(1 for q in questions if isinstance(q, dict) and q.get("hasAnswer"))
    pending = len(questions) - answered
    meta = {
        "title": cfg["title"],
        "source": meta_in.get("source") or source_name or cfg["id"],
        "total": len(questions),
        "answered": answered,
        "pending": pending,
        "images": len(assets),
    }

    return {
        "format": "quiz-bank-bundle",
        "schemaVersion": 1,
        "config": cfg,
        "meta": meta,
        "groups": groups,
        "assignments": assignments,
        "questions": questions,
        "assets": assets,
    }


def validate_bank(bundle: dict):
    errors = []
    warnings = []
    cfg = bundle.get("config")
    if not isinstance(cfg, dict):
        return ["缺少 config 对象"], warnings, {}

    bid = cfg.get("id", "")
    if not isinstance(bid, str) or not BANK_ID_RE.match(bid):
        errors.append(f"config.id 不合法: {bid!r}")
    if not cfg.get("title") or not isinstance(cfg.get("title"), str):
        errors.append("config.title 不能为空")

    questions = bundle.get("questions")
    if not isinstance(questions, list) or not questions:
        errors.append("questions 不能为空")
        return errors, warnings, {}

    known_types = set((cfg.get("types") or {}).get("order") or DEFAULT_TYPES["order"])
    assets = bundle.get("assets") if isinstance(bundle.get("assets"), dict) else {}
    seen_ids = set()
    counts = Counter()

    for idx, q in enumerate(questions):
        if not isinstance(q, dict):
            errors.append(f"第 {idx + 1} 题不是对象")
            continue
        qid = q.get("id")
        if not qid or not isinstance(qid, str):
            errors.append(f"第 {idx + 1} 题缺少 id")
            continue
        if qid in seen_ids:
            errors.append(f"存在重复题号: {qid}")
        seen_ids.add(qid)

        qtype = q.get("type", "")
        if qtype not in known_types:
            errors.append(f"{qid} 存在未配置的题型: {qtype!r}")
        else:
            counts[qtype] += 1

        stem = q.get("stem", "")
        if not isinstance(stem, str) or not stem.strip():
            errors.append(f"{qid} 缺少题干 stem")

        if qtype in ("单选题", "多选题", "判断题"):
            opts = q.get("options") or []
            if len(opts) < 2:
                errors.append(f"{qid} 选项不足: {len(opts)}")
            elif q.get("hasAnswer"):
                keys = {o.get("key") for o in opts if isinstance(o, dict)}
                ans = q.get("answer") or {}
                if qtype in ("单选题", "多选题"):
                    ak = ans.get("keys") or []
                    if not ak or not set(ak) <= keys:
                        errors.append(f"{qid} 答案键不在选项中")
                    if qtype == "单选题" and len(ak) != 1:
                        errors.append(f"{qid} 单选题答案键数={len(ak)}")
                    if qtype == "多选题" and len(ak) < 2:
                        errors.append(f"{qid} 多选题答案键数<2")
                elif qtype == "判断题":
                    if ans.get("value") not in ("对", "错"):
                        errors.append(f"{qid} 判断题答案异常: {ans.get('value')!r}")
        elif qtype == "填空题" and q.get("hasAnswer"):
            blanks = (q.get("answer") or {}).get("blanks") or []
            if not blanks or any(not (b or {}).get("alts") for b in blanks):
                errors.append(f"{qid} 填空题答案异常")

    for name in collect_asset_refs(questions):
        if name not in assets:
            errors.append(f"缺少内嵌图片资源 asset:{name}")
        elif not SAFE_IMG_DATA_RE.match(assets[name]):
            errors.append(f"图片资源格式不合法或存在安全风险: {name}")

    answered = sum(1 for q in questions if isinstance(q, dict) and q.get("hasAnswer"))
    report = {
        "id": bid,
        "title": cfg.get("title"),
        "total": len(questions),
        "answered": answered,
        "pending": len(questions) - answered,
        "groups": len(bundle.get("groups") or []),
        "assignments": len(bundle.get("assignments") or []),
        "images": len(assets),
        "types": dict(counts),
    }
    return errors, warnings, report


def assemble_html(bundles: list) -> str:
    shell_path = SRC_DIR / "index.html"
    if not shell_path.exists():
        raise FileNotFoundError(f"缺少 HTML 骨架: {shell_path}")
    tpl = shell_path.read_text(encoding="utf-8")
    for ph in ("__APP_CSS__", "__BANKS_JSON__", "__APP_JS__"):
        if ph not in tpl:
            raise ValueError(f"src/index.html 缺少占位符: {ph}")

    css_files = sorted((SRC_DIR / "css").glob("*.css"))
    js_files = sorted((SRC_DIR / "js").glob("*.js"))
    if not css_files or not js_files:
        raise ValueError("src/css 或 src/js 下未找到源码文件")

    css = "\n".join(f"/* === css/{p.name} === */\n" + p.read_text(encoding="utf-8").strip() for p in css_files)
    js_body = "\n".join(f"/* === js/{p.name} === */\n" + p.read_text(encoding="utf-8").strip() for p in js_files)
    if "</script" in js_body.lower():
        raise ValueError("src/js 中包含未转义的 </script 字面量")
    js = "(function(){\n'use strict';\n" + js_body + "\n})();"

    payload = json.dumps(bundles, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    html = tpl.replace("__APP_CSS__", css).replace("__BANKS_JSON__", payload).replace("__APP_JS__", js)
    return html


def discover_banks(args) -> list:
    if args.banks:
        ids = [x.strip() for x in args.banks.split(",") if x.strip()]
        return ids
    if args.all:
        ids = sorted(
            p.name for p in BANKS_DIR.iterdir()
            if p.is_dir() and (p / "questions.json").exists() and not p.name.startswith("example-")
        )
    else:
        ids = ["os"]
    if args.include_example and (BANKS_DIR / "example-minimal" / "questions.json").exists():
        if "example-minimal" not in ids:
            ids.append("example-minimal")
    return ids


def run_from_md(md_path: Path, bank_id: str):
    if not BANK_ID_RE.match(bank_id or ""):
        print(f"[x] 非法题库 ID: {bank_id!r}")
        sys.exit(1)
    sys.path.insert(0, str(ROOT / "tools" / "parsers"))
    import md_to_bank  # noqa: E402

    if not md_path.exists():
        print(f"[x] 找不到源文件: {md_path}")
        sys.exit(1)
    bank_dir = BANKS_DIR / bank_id
    out_json = bank_dir / "questions.json"
    assets_dir = bank_dir / "assets"
    if bank_id == "os":
        import os_md  # noqa: E402
        data, collected, report, errors = os_md.parse(md_path, assets_dir=assets_dir)
    else:
        data, collected, report, errors = md_to_bank.parse(md_path, assets_dir=assets_dir, require_asg=False)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if errors:
        print("\n[x] Markdown 校验未通过:")
        for e in errors:
            print("   -", e)
        sys.exit(2)
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    md_to_bank.copy_assets(collected, assets_dir)
    cfg_path = bank_dir / "bank.json"
    if not cfg_path.exists():
        cfg = md_to_bank.default_bank_json(bank_id, data["meta"]["title"])
        cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[ok] 已生成默认配置: {cfg_path}")
    print(f"[ok] 已更新题库: {out_json}（配图 {len(collected)} 张）")


def main():
    parser = argparse.ArgumentParser(description="校验题库并打包单文件多题库刷题网页")
    parser.add_argument("--banks", help="逗号分隔的内置题库 ID 列表（如 os,cn）")
    parser.add_argument("--all", action="store_true", help="打包 banks/ 下除 example-* 外全部题库")
    parser.add_argument("--include-example", action="store_true", help="附带 example-minimal 示例题库")
    parser.add_argument("--out", default=str(OUT_HTML_DEFAULT), help="输出 HTML（或导出 bundle）路径")
    parser.add_argument("--no-compat-copy", action="store_true", help="不更新 data/questions.json 兼容副本")
    parser.add_argument("--from-md", help="先从源 Markdown 解析更新题库再打包")
    parser.add_argument("--bank", default="os", help="配合 --from-md 使用的目标题库 ID")
    parser.add_argument("--validate", help="仅校验指定题库 JSON（或 BankBundle JSON）")
    parser.add_argument("--config", help="配合 --validate 指定外部 bank.json 配置")
    parser.add_argument("--export-bundle", help="将指定内置题库导出为含 base64 配图的独立 JSON")
    args = parser.parse_args()

    # 模式 1：仅校验
    if args.validate:
        target = Path(args.validate)
        if not target.exists():
            print(f"[x] 找不到文件: {target}")
            sys.exit(1)
        raw_q = json.loads(target.read_text(encoding="utf-8-sig"))
        raw_cfg = json.loads(Path(args.config).read_text(encoding="utf-8-sig")) if args.config else None
        bundle = build_bundle(raw_q, raw_cfg, assets_dir=target.parent / "assets", source_name=target.name)
        errors, warnings, report = validate_bank(bundle)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if warnings:
            print("\n[!] 警告:")
            for w in warnings:
                print("   -", w)
        if errors:
            print("\n[x] 校验未通过:")
            for e in errors:
                print("   -", e)
            sys.exit(2)
        print("\n[ok] 校验通过")
        return

    # 模式 2：导出独立可导入 BankBundle JSON
    if args.export_bundle:
        bank_dir = BANKS_DIR / args.export_bundle
        bundle = load_bank_bundle(bank_dir)
        errors, _, report = validate_bank(bundle)
        if errors:
            print("[x] 校验未通过:")
            for e in errors:
                print("   -", e)
            sys.exit(2)
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"[ok] 已导出 BankBundle: {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")
        return

    # 模式 3：先解析 Markdown 再打包
    if args.from_md:
        run_from_md(Path(args.from_md), args.bank)

    # 默认模式：打包单文件 index.html
    bank_ids = discover_banks(args)
    if not bank_ids:
        print("[x] 未发现可打包的题库")
        sys.exit(1)

    bundles = []
    reports = []
    all_errors = []
    seen_bank_ids = set()
    for bid in bank_ids:
        bdir = BANKS_DIR / bid
        try:
            bundle = load_bank_bundle(bdir)
        except Exception as e:
            all_errors.append(f"[{bid}] 加载失败: {e}")
            continue
        real_id = bundle["config"]["id"]
        if real_id in seen_bank_ids:
            all_errors.append(f"存在重复题库 ID: {real_id}")
        seen_bank_ids.add(real_id)
        errors, warnings, report = validate_bank(bundle)
        reports.append(report)
        for w in warnings:
            print(f"[!] [{bid}] {w}")
        for e in errors:
            all_errors.append(f"[{bid}] {e}")
        bundles.append(bundle)

    print(json.dumps({"banks": reports}, ensure_ascii=False, indent=2))
    if all_errors:
        print("\n[x] 校验未通过:")
        for e in all_errors:
            print("   -", e)
        sys.exit(2)

    html = assemble_html(bundles)
    out_html = Path(args.out)
    out_html.parent.mkdir(parents=True, exist_ok=True)
    out_html.write_text(html, encoding="utf-8")
    print(f"\n[ok] 成品: {out_html} ({out_html.stat().st_size / 1024:.1f} KB，内置 {len(bundles)} 个题库)")

    # 同步 data/questions.json 兼容副本（仅默认输出且含 os 题库时）
    if not args.no_compat_copy and out_html.resolve() == OUT_HTML_DEFAULT.resolve():
        os_q = BANKS_DIR / "os" / "questions.json"
        if os_q.exists():
            COMPAT_OS_JSON.parent.mkdir(parents=True, exist_ok=True)
            COMPAT_OS_JSON.write_text(os_q.read_text(encoding="utf-8"), encoding="utf-8")
            print(f"[ok] 兼容副本: {COMPAT_OS_JSON} ({COMPAT_OS_JSON.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
