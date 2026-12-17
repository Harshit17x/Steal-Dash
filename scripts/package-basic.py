"""Audit a production Vite build and package only playable files for CrazyGames."""
from pathlib import Path
import re
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
bundle = root / "launch" / "crazygames" / "steal-and-dash.zip"
files = sorted(p for p in dist.rglob("*") if p.is_file())
size = sum(p.stat().st_size for p in files)


def require(condition, message):
    if not condition:
        raise SystemExit(message)


require(0 < len(files) <= 1500, "Build missing or file count too high")
# Count the whole build against the strictest download threshold.
require(size <= 20_000_000, "Mobile download budget exceeded")
ads = (root / "src/sdk/AdManager.ts").read_text(encoding="utf8")
require(re.search(r"^export const ADS_ENABLED\s*=\s*false\s*;", ads, re.M),
        "Turn off ads for Basic Launch")
sdk = "https://sdk.crazygames.com/crazygames-sdk-v3.js"
html = (dist / "index.html").read_text(encoding="utf8")
require(html.count(sdk) == 1, "Expected one SDK script")
require("loading-overlay" in html and "game-canvas" in html, "Missing entry UI")
for path in files:
    relative = path.relative_to(dist).as_posix()
    require(path.resolve().is_relative_to(dist), f"External file {relative}")
    require(path.suffix not in {".map", ".ts", ".mp4", ".zip"}, f"Unexpected file {relative}")
    if path.suffix not in {".html", ".js", ".css"}:
        continue
    data = path.read_text(encoding="utf8")
    if path.suffix == ".js":
        for forbidden in ("__STEAL_DASH_DEBUG__", "localhost:", "127.0.0.1:", "islandRun=jobs"):
            require(forbidden not in data, f"Development code found in {relative}")
        # Game assets are loaded with document-relative URLs.
        for asset in re.findall(r"""['"]((?:\.?/)?assets/[^'"]+?\.(?:glb|png|woff2))['"]""", data):
            require(not asset.startswith("/") and (dist / asset).is_file(), f"Bad runtime URL {asset}")
        continue
    urls = re.findall(r"""(?:src=|href=|url\()\s*['"]?([^\s'")]+)""", data)
    for url in urls:
        if url == sdk or url.startswith(("data:", "#")):
            continue
        target = (path.parent / url.split("?")[0].split("#")[0]).resolve()
        require(not url.startswith("/") and ":" not in url and target.is_relative_to(dist)
                and target.is_file(), f"Unresolved relative URL {url} in {relative}")

bundle.parent.mkdir(exist_ok=True, parents=True)
with ZipFile(bundle, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for path in files:
        archive.write(path, path.relative_to(dist).as_posix())
with ZipFile(bundle) as archive:
    require("index.html" in archive.namelist() and archive.testzip() is None, "Invalid archive")
print(f"Checked {len(files)} files, {size:,} bytes unpacked. ZIP {bundle.stat().st_size:,} bytes")
print(bundle)
