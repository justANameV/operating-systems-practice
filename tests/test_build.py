import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools" / "parsers"))

import build  # noqa: E402
import md_to_bank  # noqa: E402
import os_md  # noqa: E402


class TestBuildAndValidator(unittest.TestCase):
    def test_os_bank_integrity_and_images(self):
        bundle = build.load_bank_bundle(ROOT / "banks" / "os")
        errors, warnings, report = build.validate_bank(bundle)
        self.assertEqual(errors, [], f"OS bank errors: {errors}")
        self.assertEqual(report["total"], 370)
        self.assertEqual(report["answered"], 370)
        self.assertEqual(report["pending"], 0)
        self.assertEqual(report["groups"], 6)
        self.assertEqual(report["assignments"], 12)
        self.assertEqual(report["images"], 17)
        for name, uri in bundle["assets"].items():
            self.assertTrue(uri.startswith("data:image/png;base64,"), name)

    def test_example_bank_valid(self):
        bundle = build.load_bank_bundle(ROOT / "banks" / "example-minimal")
        errors, _, report = build.validate_bank(bundle)
        self.assertEqual(errors, [])
        self.assertEqual(report["total"], 6)

    def test_cn_bank_integrity_and_images(self):
        bundle = build.load_bank_bundle(ROOT / "banks" / "cn")
        errors, _, report = build.validate_bank(bundle)
        self.assertEqual(errors, [], f"CN bank errors: {errors}")
        self.assertEqual(report["total"], 262)
        self.assertEqual(report["answered"], 262)
        self.assertEqual(report["pending"], 0)
        self.assertEqual(report["groups"], 6)
        self.assertEqual(report["assignments"], 11)
        self.assertEqual(report["images"], 7)

    def test_validator_rejects_bad_banks(self):
        base = {
            "config": {"id": "bad id!", "title": "Bad"},
            "questions": [
                {
                    "id": "Q1",
                    "type": "单选题",
                    "stem": "stem",
                    "options": [{"key": "A", "text": "1"}, {"key": "B", "text": "2"}],
                    "hasAnswer": True,
                    "answer": {"keys": ["A", "B"]},
                },
                {
                    "id": "Q1",  # duplicate
                    "type": "未知题型",
                    "stem": "",
                    "options": [],
                    "hasAnswer": False,
                },
                {
                    "id": "Q2",
                    "type": "多选题",
                    "stem": "multi",
                    "options": [{"key": "A", "text": "1"}, {"key": "B", "text": "2"}],
                    "hasAnswer": True,
                    "answer": {"keys": ["C"]},
                },
                {
                    "id": "Q3",
                    "type": "填空题",
                    "stem": "fill ![x](asset:missing.png)",
                    "options": [],
                    "hasAnswer": True,
                    "answer": {"blanks": []},
                },
            ],
            "assets": {},
        }
        errors, _, _ = build.validate_bank(base)
        joined = "\n".join(errors)
        self.assertIn("config.id", joined)
        self.assertIn("单选题答案键数", joined)
        self.assertIn("重复题号", joined)
        self.assertIn("未知题型", joined)
        self.assertIn("缺少题干", joined)
        self.assertIn("答案键不在选项中", joined)
        self.assertIn("填空题答案异常", joined)
        self.assertIn("missing.png", joined)

    def test_validator_rejects_svg_asset(self):
        bundle = {
            "config": {"id": "svgtest", "title": "SVG Test"},
            "questions": [
                {
                    "id": "Q1",
                    "type": "简答题",
                    "stem": "看图 ![x](asset:evil.svg)",
                    "options": [],
                    "hasAnswer": False,
                }
            ],
            "assets": {"evil.svg": "data:image/svg+xml;base64,PHN2Zz4="},
        }
        errors, _, _ = build.validate_bank(bundle)
        self.assertTrue(any("evil.svg" in e for e in errors))

    def test_assemble_html_single_file_and_escaping(self):
        b = build.load_bank_bundle(ROOT / "banks" / "example-minimal")
        b["questions"][0]["analysis"] = "注意 </script> 转义"
        html = build.assemble_html([b])
        for ph in ("__APP_CSS__", "__BANKS_JSON__", "__APP_JS__"):
            self.assertNotIn(ph, html)
        self.assertNotIn('<script src=', html.lower())
        self.assertNotIn('<link rel="stylesheet" href=', html.lower())
        self.assertIn("<\\/script>", html)

    def test_os_md_parser_keeps_internal_hr_and_rewrites_images(self):
        with tempfile.TemporaryDirectory() as td:
            d = Path(td)
            img_dir = d / "img"
            img_dir.mkdir()
            (img_dir / "fig1.png").write_bytes(b"\x89PNG\r\n\x1a\n")
            md = d / "sample.md"
            md.write_text(
                "---\n"
                "questions_total: 1\n"
                "questions_with_verified_answer: 1\n"
                "questions_pending_grading: 0\n"
                "---\n\n"
                "## 第1章 测试\n\n"
                "### [A01] 测试作业\n\n"
                "- chapters: 第1章\n\n"
                "#### A01-Q01 · 简答题\n\n"
                "**题干**\n\n"
                "第一行\n\n"
                "---\n\n"
                "分隔线后的正文![图1](img/fig1.png)\n\n"
                "**正确答案**\n\n"
                "答案内容\n\n"
                "---\n",
                encoding="utf-8",
            )
            data, collected, report, errors = os_md.parse(md, assets_dir=d / "out_assets")
            self.assertEqual(errors, [])
            self.assertEqual(report["images"], 1)
            q = data["questions"][0]
            self.assertIn("分隔线后的正文", q["stem"])
            self.assertIn("![图1](asset:fig1.png)", q["stem"])
            self.assertIn("fig1.png", collected)

    def test_md_to_bank_generic_course_and_shorthand_answers(self):
        with tempfile.TemporaryDirectory() as td:
            d = Path(td)
            (d / "assets").mkdir()
            (d / "assets" / "net1.png").write_bytes(b"\x89PNG\r\n\x1a\n")
            md = d / "cn.md"
            md.write_text(
                "---\n"
                "title: 计算机网络复习\n"
                "---\n\n"
                "## 目录说明\n\n"
                "这段不是题目，不应进入 groups。\n\n"
                "## TCP/IP 协议栈\n\n"
                "#### CN-01 · 单选题\n\n"
                "**题干**\n\n"
                "HTTP 默认端口是？![图](assets/net1.png)\n\n"
                "**选项**\n\n"
                "- A. 21\n"
                "- B. 80\n"
                "- C. 443\n\n"
                "**正确答案**\n\n"
                "B\n\n"
                "**知识点**: HTTP、端口\n\n"
                "#### CN-02 · 多选题\n\n"
                "**题干**\n\n"
                "属于传输层协议的有？\n\n"
                "**选项**\n\n"
                "- `A` TCP\n"
                "- `B` UDP\n"
                "- `C` IP\n\n"
                "**正确答案**\n\n"
                "AB\n\n"
                "#### CN-03 · 判断题\n\n"
                "**题干**\n\n"
                "IP 是无连接协议。\n\n"
                "**正确答案**\n\n"
                "T\n\n"
                "#### CN-04 · 填空题\n\n"
                "**题干**\n\n"
                "建立连接需要（）次握手。\n\n"
                "**正确答案**\n\n"
                "3;三\n",
                encoding="utf-8",
            )
            data, collected, report, errors = md_to_bank.parse(md)
            self.assertEqual(errors, [])
            self.assertEqual(data["meta"]["title"], "计算机网络复习")
            self.assertEqual(data["groups"], ["TCP/IP 协议栈"])
            self.assertEqual(report["total"], 4)
            self.assertEqual(report["images"], 1)
            self.assertIn("net1.png", collected)

            q1, q2, q3, q4 = data["questions"]
            self.assertEqual(q1["answer"], {"keys": ["B"], "texts": ["80"]})
            self.assertEqual(q1["kp"], ["HTTP", "端口"])
            self.assertIn("![图](asset:net1.png)", q1["stem"])
            self.assertEqual(q2["answer"], {"keys": ["A", "B"], "texts": ["TCP", "UDP"]})
            self.assertEqual(q3["options"], [{"key": "A", "text": "对"}, {"key": "B", "text": "错"}])
            self.assertEqual(q3["answer"], {"value": "对"})
            self.assertEqual(q4["answer"], {"blanks": [{"no": 1, "alts": ["3", "三"]}]})

    def test_md_to_bank_front_matter_ai_supplied_answers(self):
        with tempfile.TemporaryDirectory() as td:
            md = Path(td) / "ai.md"
            md.write_text(
                "---\n"
                "questions_total: 2\n"
                "questions_with_answer: 2\n"
                "questions_with_verified_answer: 1\n"
                "questions_with_ai_supplied_answer: 1\n"
                "questions_pending_grading: 0\n"
                "---\n\n"
                "## 第一章\n\n"
                "#### T-01 · 判断题\n\n"
                "**题干**\n\n"
                "题1。\n\n"
                "**正确答案**\n\n"
                "对\n\n"
                "#### T-02 · 简答题\n\n"
                "**题干**\n\n"
                "题2。\n\n"
                "**正确答案**\n\n"
                "AI 补充参考答案。\n",
                encoding="utf-8",
            )
            _, _, report, errors = md_to_bank.parse(md)
            self.assertEqual(errors, [])
            self.assertEqual(report["total"], 2)
            self.assertEqual(report["answered"], 2)


if __name__ == "__main__":
    unittest.main()
