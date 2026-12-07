"""Package the built portfolio's WordPress pages and their referenced assets, one plugin each."""
from pathlib import Path
import posixpath
import re
import shutil
import zipfile

output = Path(__file__).resolve().parents[1]
dist = output.parent / "dist"

PLUGINS = [
    {
        "release": output / "eink-deployment-20261204",
        "name": "katrina-eink",
        "marker": "__KATRINA_EINK_ASSETS__",
        "pages": {
            "katrina-eink-home": "index.html",
            "katrina-eink-library": "library/index.html",
        },
        # The playground loads additional files at runtime.
        "runtime": ["funsies/squishy-butter", "fonts/permanent-marker"],
    },
    {
        "release": output / "halloween-deployment-20261206",
        "name": "katrina-halloween",
        "marker": "__KATRINA_HALLOWEEN_ASSETS__",
        "pages": {"katrina-eink-halloween": "halloween/index.html"},
        # The room loads additional files at runtime.
        "runtime": ["halloween/assets"],
    },
]

# Only root-relative asset URLs belong to the plugin. Public page and external URLs
# keep their original destinations.
local_url = re.compile(r"""(?<=["'(\s])/(?:_astro/|images/|funsies/|fonts/|halloween/assets/|favicon\.svg)[^"'<>\s)#?]*""")

def package(release, name, marker, pages, runtime):
    plugin = release / name
    assets = plugin / "assets"
    (plugin / "pages").mkdir(exist_ok=True)
    assets.mkdir(exist_ok=True)
    files = set()

    def packaged_url(match):
        name = match.group()[1:]
        source = dist / name
        if not source.exists():
            raise ValueError(f"Missing build asset: {name}")
        if source.is_file():
            files.add(name)
        return marker + "/" + name

    for page, path in pages.items():
        html = local_url.sub(packaged_url, (dist / path).read_text())
        # WordPress has a writing branch at /#writing. /musings/ is an Astro-only index.
        html = re.sub(r'href="/musings/?"', 'href="/#writing"', html)
        (plugin / "pages" / f"{page}.html").write_text(html)

    for directory in runtime:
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

    archive = release / f"{plugin.name}.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as out:
        for name in [f"{plugin.name}.php", "render.php"]:
            out.write(plugin / name, f"{plugin.name}/{name}")
        # Zip only this plugin's pages; pages/ may hold stale files from older builds.
        for page in sorted(pages):
            out.write(plugin / "pages" / f"{page}.html", f"{plugin.name}/pages/{page}.html")
        for name in sorted(files):
            out.write(assets / name, f"{plugin.name}/assets/{name}")
    print(f"{archive}: {len(files)} assets, {archive.stat().st_size:,} bytes")

for config in PLUGINS:
    package(**config)
