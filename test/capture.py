#!/usr/bin/env python3
"""Capture BotArena's four screenshots with headless Chromium.

Run from entry/:  python3 test/capture.py

Starts a local static server for game/, opens four real scenes (the app renders
them from its own engine), saves 1280x800 PNGs, converts each to a JPEG under
256 KiB with ffmpeg, and verifies the dimensions and sizes. Nothing is edited by
hand; a scene is chosen only with the query parameters the app documents.
"""

from __future__ import annotations

import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / "game"
OUT = ROOT / "screenshots"

SCENES = [
    (
        "1-arena.jpg",
        "?scene=arena&seed=arena-42&a=sprint&av=1&b=marge&bv=1&step=17&shot=1",
        "Arena, seed arena-42, Sprint v1 vs Marge v1, move 18",
    ),
    (
        "2-replay.jpg",
        "?scene=replay&rseed=arena-42&a=sprint&av=1&b=marge&bv=1&rstep=23&shot=1",
        "Replay of arena-42 at move 24 with seed and log hash",
    ),
    (
        "3-leaderboard.jpg",
        "?scene=leaderboard&shot=1",
        "Computed four-bot round-robin leaderboard",
    ),
    (
        "4-compare.jpg",
        "?scene=compare&family=sprint&x=1&y=2&shot=1",
        "Sprint v1 vs v2 comparison with tasks, changed orders and developer strip",
    ),
]

CHROMIUM = shutil.which("chromium") or shutil.which("chromium-browser") or shutil.which("google-chrome")
FFMPEG = shutil.which("ffmpeg")
FFPROBE = shutil.which("ffprobe")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        pass


def serve(directory: Path) -> tuple[http.server.ThreadingHTTPServer, int]:
    handler = lambda *a, **k: QuietHandler(*a, directory=str(directory), **k)  # noqa: E731
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def wait_for_server(port: int, timeout: float = 5.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/index.html", timeout=1) as response:
                if response.status == 200:
                    return
        except Exception:
            time.sleep(0.05)
    raise RuntimeError("local server did not start")


def capture(port: int, query: str, target: Path) -> None:
    if CHROMIUM is None:
        raise RuntimeError("chromium is not installed")
    cmd = [
        CHROMIUM,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        "--window-size=1280,800",
        "--enable-logging=stderr",
        f"--screenshot={target}",
        f"http://127.0.0.1:{port}/{query}",
    ]
    process = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    deadline = time.time() + 30
    while time.time() < deadline:
        if target.exists() and target.stat().st_size > 1000:
            break
        if process.poll() is not None and target.exists():
            break
        time.sleep(0.1)
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
    if not target.exists() or target.stat().st_size <= 1000:
        raise RuntimeError(f"chromium wrote no screenshot for {query}")


def jpeg(source: Path, target: Path) -> None:
    if FFMPEG is None:
        raise RuntimeError("ffmpeg is not installed")
    # q 2..8: start high quality, loosen only if the file is over 256 KiB.
    for quality in range(2, 9):
        subprocess.run(
            [FFMPEG, "-y", "-loglevel", "error", "-i", str(source), "-q:v", str(quality), str(target)],
            check=True,
        )
        if target.stat().st_size <= 262144:
            return
    raise RuntimeError(f"{target.name} stays over 262144 bytes")


def probe(path: Path) -> tuple[int, int]:
    if FFPROBE is None:
        raise RuntimeError("ffprobe is not installed")
    result = subprocess.run(
        [
            FFPROBE, "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "json", str(path),
        ],
        check=True, text=True, capture_output=True,
    )
    stream = json.loads(result.stdout)["streams"][0]
    return int(stream["width"]), int(stream["height"])


def main() -> int:
    if CHROMIUM is None:
        print("capture: chromium not found", file=sys.stderr)
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    httpd, port = serve(GAME)
    try:
        wait_for_server(port)
        with tempfile.TemporaryDirectory(prefix="botarena-shots-") as tmp:
            tmp_dir = Path(tmp)
            for name, query, description in SCENES:
                png = tmp_dir / f"{Path(name).stem}.png"
                jpg = OUT / name
                print(f"capture: {name} — {description}")
                capture(port, query, png)
                jpeg(png, jpg)
                width, height = probe(jpg)
                size = jpg.stat().st_size
                if max(width, height) > 1280 or min(width, height) < 480:
                    raise RuntimeError(f"{name}: {width}x{height} outside the 1280/480 bounds")
                if size > 262144:
                    raise RuntimeError(f"{name}: {size} bytes over 256 KiB")
                print(f"  {width}x{height}, {size} bytes")
    finally:
        httpd.shutdown()
    print(f"capture: wrote {len(SCENES)} screenshots to {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
