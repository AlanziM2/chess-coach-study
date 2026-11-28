"""Build Chrome and Firefox packages from the shared source.

    python tools/build.py

Creates:
  dist/chrome/                     load unpacked in chrome://extensions
  dist/firefox/                    load in about:debugging (Load Temporary Add-on -> manifest.json)
  dist/chess-coach-chrome.zip
  dist/chess-coach-firefox.zip     upload to addons.mozilla.org for signing
"""
import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SHARED = ["content", "sidepanel", "lib", "engine", "icons", "README.md"]
TARGETS = {
    "chrome": {"manifest": "manifest.json", "extra": ["background.js"]},
    "firefox": {"manifest": "manifest.firefox.json", "extra": ["background.firefox.js"]},
}


def build(name, spec):
    out = DIST / name
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for item in SHARED + spec["extra"]:
        src = ROOT / item
        if src.is_dir():
            shutil.copytree(src, out / item)
        else:
            shutil.copy2(src, out / item)
    manifest = json.loads((ROOT / spec["manifest"]).read_text(encoding="utf-8"))
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    # Every file the manifest points at must exist in the package.
    refs = [manifest.get("background", {}).get("service_worker")]
    refs += manifest.get("background", {}).get("scripts", [])
    for cs in manifest.get("content_scripts", []):
        refs += cs.get("js", []) + cs.get("css", [])
    refs.append((manifest.get("side_panel") or {}).get("default_path"))
    refs.append((manifest.get("sidebar_action") or {}).get("default_panel"))
    refs += list(manifest.get("icons", {}).values())
    missing = [r for r in refs if r and not (out / r).exists()]
    if missing:
        raise SystemExit(f"{name}: manifest references missing files: {missing}")
    zip_path = DIST / f"chess-coach-{name}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(out.rglob("*")):
            if f.is_file():
                z.write(f, f.relative_to(out).as_posix())
    size = zip_path.stat().st_size / 1e6
    print(f"{name}: {out.relative_to(ROOT)}  +  {zip_path.relative_to(ROOT)} ({size:.1f} MB)")


if __name__ == "__main__":
    for target, spec in TARGETS.items():
        build(target, spec)
