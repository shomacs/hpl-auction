"""Build the standalone version from the same UI and rules used online."""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).parent
SOURCE = ROOT / "docs"


def inline_fonts(css: str) -> str:
    def embed(match: re.Match) -> str:
        encoded = base64.b64encode((SOURCE / match.group(1)).read_bytes()).decode()
        return f"url(data:font/woff2;base64,{encoded})"

    return re.sub(r"url\((fonts/[\w-]+\.woff2)\)", embed, css)


def module_body(name: str) -> str:
    source = (SOURCE / name).read_text(encoding="utf-8")
    without_imports = re.sub(r"^import .*\n", "", source, flags=re.MULTILINE)
    return without_imports.split("\nexport {")[0] + "\n"


def build() -> str:
    html = (SOURCE / "index.html").read_text(encoding="utf-8")
    css = inline_fonts((SOURCE / "style.css").read_text(encoding="utf-8"))
    image = base64.b64encode((SOURCE / "cricket.webp").read_bytes()).decode()
    css = css.replace("url(cricket.webp)", f"url(data:image/webp;base64,{image})")
    script = "".join(module_body(name) for name in ("engine.js", "brand.js", "app.js"))
    html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
    return html.replace('<script type="module" src="app.js"></script>', f'<script type="module">{script}</script>')


if __name__ == "__main__":
    (ROOT / "HPL-Auction.html").write_text(build(), encoding="utf-8")
