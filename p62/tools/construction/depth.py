"""Depth Anything V2 Small on the picked Hd frame. Small only: it is Apache-2.0; Base and Large are not."""
import hashlib
import os
import sys
from pathlib import Path

import cv2
import numpy as np

REPO = "depth-anything/Depth-Anything-V2-Small"
FILENAME = "depth_anything_v2_vits.pth"
INPUT_SIZE = 518
CONFIG = {"encoder": "vits", "features": 64, "out_channels": [48, 96, 192, 384]}
CKPT_DIR = Path.home() / "tools/ComfyUI/custom_nodes/comfyui_controlnet_aux/ckpts" / REPO


def check_licence(licence):
    if licence != "apache-2.0":
        raise RuntimeError(f"Depth model licence is {licence!r}; P62 may only use Apache-2.0 (Small)")


def check_checkpoint(repo, filename):
    if (repo, filename) != (REPO, FILENAME):
        raise RuntimeError("P62 uses Depth Anything V2 Small only")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_small():
    """Download (once) at a pinned revision; return the record for runs.json."""
    from huggingface_hub import HfApi, hf_hub_download
    check_checkpoint(REPO, FILENAME)
    info = HfApi().model_info(REPO)
    licence = getattr(info.card_data, "license", None) or next(
        (t.split(":", 1)[1] for t in (info.tags or []) if t.startswith("license:")), None)
    check_licence(licence)
    path = hf_hub_download(REPO, FILENAME, revision=info.sha, local_dir=CKPT_DIR)
    return {"source": f"https://huggingface.co/{REPO}", "revision": info.sha, "filename": FILENAME,
            "sha256": sha256(path), "licence": licence, "input_size": INPUT_SIZE,
            "device": "cpu", "path": str(path)}


def run_depth(image_path, weights_path):
    """Float relative depth (larger = nearer) at the image's own size."""
    import torch
    src = os.environ.get("STILLDRAWN_CONTROLNET_AUX_SRC",
                         str(Path.home() / "tools/ComfyUI/custom_nodes/comfyui_controlnet_aux/src"))
    sys.path.insert(0, src)
    from custom_controlnet_aux.depth_anything_v2.dpt import DepthAnythingV2
    # infer_image's image2tensor sends the input to cuda/mps when present, while the model stays on
    # the CPU here (deterministic); hide the accelerators so input and model share the CPU.
    torch.backends.mps.is_available = lambda: False
    if torch.cuda.is_available():
        raise RuntimeError("CUDA present: infer_image would move its input off the CPU")
    model = DepthAnythingV2(**CONFIG)
    model.load_state_dict(torch.load(weights_path, map_location="cpu"))
    model = model.to("cpu").eval()
    bgr = cv2.imread(str(image_path))
    if bgr is None:
        raise FileNotFoundError(image_path)
    with torch.no_grad():
        d = model.infer_image(bgr, input_size=INPUT_SIZE)
    return np.asarray(d, np.float32)


def save_depth(depth, npy_path, png_path):
    """The float map (the strokes are built from it) and a 16-bit view of it."""
    np.save(npy_path, depth)
    lo, hi = float(depth.min()), float(depth.max())
    view = np.rint((depth - lo) / (hi - lo) * 65535).astype(np.uint16)
    cv2.imwrite(str(png_path), view)
