"""Package the built portfolio's three WordPress pages and their referenced assets."""
from pathlib import Path
import posixpath
import re
import shutil
import zipfile

release = Path(__file__).resolve().parent
dist = release.parents[1] / "dist"
plugin = release / "katrina-eink"
assets = plugin / "assets"
pages = plugin / "pages"
pages.mkdir(exist_ok=True)
assets.mkdir(exist_ok=True)
marker = "__KATRINA_EINK_ASSETS__"

# Only root-relative asset URLs belong to the plugin. Public page and external URLs
# keep their original destinations.
local_url = re.compile(r"""(?<=["'(\s])/(?:_astro/|images/|funsies/|fonts/|halloween/assets/|favicon\.svg)[^"'<>\s)#?]*""")
files = set()

def packaged_url(match):
    name = match.group()[1:]
    source = dist / name
    if not source.exists():
        raise ValueError(f"Missing build asset: {name}")
    if source.is_file():
        files.add(name)
    return marker + "/" + name

for name, path in {
    "home": "index.html",
    "library": "library/index.html",
    "halloween": "halloween/index.html",
}.items():
    html = local_url.sub(packaged_url, (dist / path).read_text())
    # WordPress has a writing branch at /#writing. /musings/ is an Astro-only index.
    html = re.sub(r'href="/musings/?"', 'href="/#writing"', html)
    (pages / f"katrina-eink-{name}.html").write_text(html)

# The room and playground load additional files at runtime.
for directory in ["halloween/assets", "funsies/squishy-butter", "fonts/permanent-marker"]:
    files.update(p.relative_to(dist).as_posix() for p in (dist / directory).rglob("*") if p.is_file())

def copy_asset(name):
    target = assets / name
    target.parent.mkdir(parents=True, exist_ok=True)
    if name.endswith(".css"):
        def relative_css_url(match):
            dependency = match.group()[1:]
            files.add(dependency)
            return posixpath.relpath(dependency, posixpath.dirname(name))
        target.write_text(local_url.sub(relative_css_url, (dist / name).read_text()))
    else:
        shutil.copyfile(dist / name, target)

copied = set()
while files - copied:
    for name in sorted(files - copied):
        copy_asset(name)
        copied.add(name)

archive = release / "katrina-eink.zip"
with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as out:
    for name in ["katrina-eink.php", "render.php"]:
        out.write(plugin / name, f"katrina-eink/{name}")
    for page in sorted(pages.glob("katrina-eink-*.html")):
        out.write(page, f"katrina-eink/pages/{page.name}")
    for name in sorted(files):
        out.write(assets / name, f"katrina-eink/assets/{name}")
print(f"{archive}: {len(files)} assets, {archive.stat().st_size:,} bytes")
