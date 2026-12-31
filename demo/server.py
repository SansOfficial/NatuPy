"""Loopback-only NatuPy motion viewer. No Python dependencies beyond this checkout."""
import argparse
import json
import math
import sys
import webbrowser
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "src"))
from natupy import AT_REST, POINTS, VOLUMES_ML, SwayModel, drive_from_poses

FPS = 60
CYCLES = {"run": 44, "walk": 68, "twist": 108, "stop": 144}
STATIC = {"/": "index.html", "/style.css": "style.css", "/app.js": "app.js", "/body.js": "body.js",
          "/runner.glb": "runner.glb",
          "/loaders/GLTFLoader.js": "node_modules/three/examples/jsm/loaders/GLTFLoader.js",
          "/utils/BufferGeometryUtils.js": "node_modules/three/examples/jsm/utils/BufferGeometryUtils.js",
          "/three.module.min.js": "node_modules/three/build/three.module.min.js",
          "/three.core.min.js": "node_modules/three/build/three.core.min.js"}
MIME = {".glb": "model/gltf-binary", ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css"}


def pose(motion, i):
    """In-place cycles, metres and radians. The last value is normalized arm swing."""
    a = math.tau * i / CYCLES[motion]
    if motion == "stop":
        # Smoothly blend two strides into a stationary hold.
        i = max(0, i - 6)
        a = math.tau * i / 48
        u = min(1, i / 12, max(0, (94 - i) / 20))
        f = u**3 * (10 - 15*u + 6*u*u)
    else:
        f = 1
    s, c = math.sin(a), math.cos(a)
    if motion == "twist":
        return 0.028*s, 0.008*c*c, 0.44*s, 0.16*c
    if motion == "walk":
        return 0.022*s, -0.014*math.cos(2*a), 0.095*c, -0.50*c
    return 0.014*f*s, -0.034*f*math.cos(2*a), 0.14*f*c, -0.92*f*c


@lru_cache(maxsize=24)
def simulate(motion, volume, condition, softness, damping):
    if motion not in CYCLES:
        raise ValueError("Unknown motion")
    models = [SwayModel(volume, condition, adult=True, side=side, softness=softness, damping=damping)
              for side in ("L", "R")]
    poses = [pose(motion, i) for i in range(CYCLES[motion])]
    positions = [(x, y, 0) for x, y, _, _ in poses]
    rotations = []
    for _, _, angle, _ in poses:
        c, s = math.cos(angle), math.sin(angle)
        rotations.append([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    drives = drive_from_poses(positions, rotations, FPS, loop=True)
    def offsets(moved):
        return [round(v * 1000, 4) for side in moved for k in POINTS for v in side[k]]

    frames = []
    # Repeated strides need warm-up. The stop starts from rest and may need
    # a longer settling period than one stride at low damping.
    laps = 1 if motion == "stop" else 4
    for lap in range(laps):
        for drive, (x, y, angle, arm) in zip(drives, poses):
            moved = [model.step(1 / FPS, drive, arm) for model in models]
            if lap == laps - 1:
                frames.append([x*1000, y*1000, angle, arm, offsets(moved)])
    if motion == "stop":
        for _ in range(216):
            if max(abs(x) for f in frames[-10:] for x in f[4]) < 0.1:
                break
            moved = [model.step(1 / FPS, AT_REST, 0) for model in models]
            frames.append([0, 0, 0, 0, offsets(moved)])
    rest = [[v*1000 for v in model.rest[k]] for model in models for k in POINTS]
    return json.dumps(dict(fps=FPS, frames=frames, rest=rest, tip=POINTS.index("N3"), volumes=VOLUMES_ML),
                      allow_nan=False, separators=(",", ":")).encode()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/motion":
            query = parse_qs(url.query)
            try:
                data = simulate(query["motion"][0], float(query["volume"][0]), query["support"][0],
                                float(query["softness"][0]), float(query["damping"][0]))
            except (KeyError, ValueError):
                return self.send_error(400, "Invalid motion parameters")
            mime = "application/json"
        elif url.path == "/health":
            data, mime = b"NatuPy-local-2", "text/plain"
        elif url.path in STATIC:
            path = HERE / STATIC[url.path]
            data, mime = path.read_bytes(), MIME[path.suffix]
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    base = f"http://127.0.0.1:{args.port}/"
    if args.open:
        try:
            with urlopen(base + "health", timeout=1) as r:
                if r.read(32) == b"NatuPy-local-2":
                    webbrowser.open(base)
                    sys.exit()
        except OSError:
            pass
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        print(f"NatuPy  {base}   Ctrl+C 退出", flush=True)
        if args.open:
            webbrowser.open(base)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
