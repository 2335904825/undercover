#!/usr/bin/env python3
"""把样式、Three.js、示例数据与应用逻辑内联，生成可离线双击打开的单文件 index.html。"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
VENDOR = ROOT / "vendor" / "three.min.js"
OUT = ROOT / "index.html"


def read(path: Path) -> str:
    if not path.exists():
        raise FileNotFoundError(f"缺少文件: {path}")
    return path.read_text(encoding="utf-8")


def inline_script_safe(js: str) -> str:
    # 防止脚本内容里出现 </script> 提前结束内联脚本
    return js.replace("</script", "<\\/script")


def main() -> int:
    template = read(SRC / "index.template.html")
    css = read(SRC / "app.css")
    app_js = read(SRC / "app.js")
    samples_js = read(SRC / "samples.js")
    three_js = read(VENDOR)

    html = template
    html = html.replace("/*__APP_CSS__*/", css)
    html = html.replace("/*__THREE_JS__*/", inline_script_safe(three_js))
    html = html.replace("/*__SAMPLES_JS__*/", inline_script_safe(samples_js))
    html = html.replace("/*__APP_JS__*/", inline_script_safe(app_js))

    leftovers = [m for m in ("__APP_CSS__", "__THREE_JS__", "__SAMPLES_JS__", "__APP_JS__") if m in html]
    if leftovers:
        raise RuntimeError(f"模板占位符未替换: {leftovers}")

    OUT.write_text(html, encoding="utf-8", newline="\n")
    size_kb = OUT.stat().st_size / 1024
    print(f"已生成 {OUT} ({size_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
