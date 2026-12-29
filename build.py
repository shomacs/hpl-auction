"""Build the standalone version from the same UI and rules used online."""
import base64
from pathlib import Path

src = Path(__file__).parent / "docs"
html = (src / "index.html").read_text()
image = base64.b64encode((src / "cricket.webp").read_bytes()).decode()
css = (src / "style.css").read_text().replace("cricket.webp", "data:image/webp;base64," + image)
js = (src / "engine.js").read_text().split("export {")[0]
js += (src / "app.js").read_text().split("\n", 1)[1]
html = html.replace('<link rel="stylesheet" href="style.css">', f"<style>{css}</style>")
html = html.replace('<script type="module" src="app.js"></script>', f'<script type="module">{js}</script>')
Path("HPL-Auction.html").write_text(html)
