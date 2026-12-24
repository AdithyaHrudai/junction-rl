"""Export the trained agents and dashboard to a static Cloudflare site."""

import json
import shutil

from .distill import LABELS
from .experiment import ROOT, load
from .figure import queue_curves

PUBLIC = ROOT / "dist"


def build(output=PUBLIC):
    output.mkdir(exist_ok=True, parents=True)
    names = {
        "index.html",
        "app.js",
        "style.css",
        "city.js",
        "logo.svg",
        "ibm-plex-sans.woff2",
        "ibm-plex-sans-LICENSE.txt",
        "source-serif-4.woff2",
        "source-serif-4-LICENSE.txt",
    }
    for name in names:
        shutil.copyfile(ROOT / "web" / name, output / name)
    for name in ["transport.js", "simulate.js", "random.js", "_headers"]:
        shutil.copyfile(ROOT / "cloudflare" / name, output / name)
    shutil.copyfile(ROOT / "artifacts" / "report.json", output / "report.json")
    nets = load()
    (output / "figure.json").write_text(json.dumps(queue_curves(nets)))
    data = {
        k: {name: param.tolist() for name, param in nets[k].params.items()}
        for k in ["ppo", "dqn"]
    }
    data["tree"] = nets["tree"]
    data["labels"] = LABELS
    (output / "models.json").write_text(
        json.dumps(data, allow_nan=False, separators=(",", ":"))
    )


if __name__ == "__main__":
    build()
