#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《操作系统原理》汇总 Markdown 解析器（基于通用 tools/parsers/md_to_bank.py 的预设封装）。

用法:
    python tools/parsers/os_md.py <源md路径> -o banks/os/questions.json
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import md_to_bank  # noqa: E402

copy_assets = md_to_bank.copy_assets


def parse(source: Path, assets_dir: Path = None):
    return md_to_bank.parse(
        source,
        assets_dir=assets_dir,
        title="操作系统原理 · 期末刷题",
        require_asg=True,
    )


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
