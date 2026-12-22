r"""
POP AI GAME STUDIO — Local TripoSR Image-to-3D Worker (CUDA / CPU Fallback)
Configure paths via environment variables (no hardcoded user directories):
  POP_TRIPOSR_DIR    Base folder containing TripoSR-main/, config.yaml, model.ckpt
  POP_TRIPOSR_CKPT   Optional explicit path to model.ckpt
  POP_TRIPOSR_CONFIG Optional explicit path to config.yaml
  HF_HOME / U2NET_HOME Optional cache directories (defaults under POP_TRIPOSR_DIR)
Uses HF_HUB_OFFLINE=1 by default — ZERO automatic downloads!
"""
import os
import sys
import time
import types
from pathlib import Path

_tripo_dir_env = os.environ.get("POP_TRIPOSR_DIR", "").strip()
_tripo_dir = Path(_tripo_dir_env) if _tripo_dir_env else None
_ckpt_path = Path(os.environ["POP_TRIPOSR_CKPT"]) if os.environ.get("POP_TRIPOSR_CKPT") else (_tripo_dir / "model.ckpt" if _tripo_dir else None)
_cfg_path = Path(os.environ["POP_TRIPOSR_CONFIG"]) if os.environ.get("POP_TRIPOSR_CONFIG") else (_tripo_dir / "config.yaml" if _tripo_dir else None)

if _tripo_dir:
    os.environ.setdefault("HF_HOME", str(_tripo_dir / "hf_cache"))
    os.environ.setdefault("U2NET_HOME", str(_tripo_dir / "u2net"))
    _repo_dir = _tripo_dir / "TripoSR-main"
    if _repo_dir.exists():
        sys.path.insert(0, str(_repo_dir))
    elif _tripo_dir.exists():
        sys.path.insert(0, str(_tripo_dir))

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

import numpy as np
from PIL import Image
import torch

# Provide clean pure-NumPy/scikit-image torchmcubes fallback when native CUDA wheel is absent
try:
    import torchmcubes  # noqa: F401
except ImportError:
    from skimage.measure import marching_cubes as _sk_mc

    _shim = types.ModuleType("torchmcubes")

    def _marching_cubes(volume, threshold):
        vol_np = volume.detach().cpu().numpy().astype(np.float32)
        verts, faces, _, _ = _sk_mc(vol_np, level=float(threshold))
        return (
            torch.from_numpy(verts.copy()).float(),
            torch.from_numpy(faces.copy()).long(),
        )

    _shim.marching_cubes = _marching_cubes
    sys.modules["torchmcubes"] = _shim

from tsr.system import TSR
from tsr.utils import remove_background, resize_foreground


def _remap_dino_keys(state_dict):
    """Map transformers v4 DINO ViT state_dict keys to transformers v5 format."""
    remapped = {}
    for k, v in state_dict.items():
        nk = k
        if nk.startswith("image_tokenizer.model.encoder.layer."):
            nk = nk.replace("image_tokenizer.model.encoder.layer.", "image_tokenizer.model.layers.")
            nk = nk.replace(".attention.attention.query.", ".attention.q_proj.")
            nk = nk.replace(".attention.attention.key.", ".attention.k_proj.")
            nk = nk.replace(".attention.attention.value.", ".attention.v_proj.")
            nk = nk.replace(".attention.output.dense.", ".attention.o_proj.")
            nk = nk.replace(".intermediate.dense.", ".mlp.fc1.")
            nk = nk.replace(".output.dense.", ".mlp.fc2.")
        remapped[nk] = v
    return remapped


def main():
    if len(sys.argv) < 3:
        raise SystemExit("Usage: python triposr_worker.py <input_image> <output_glb> [mc_resolution]")
    if not _cfg_path or not _cfg_path.exists():
        raise SystemExit("TripoSR config.yaml not found. Set POP_TRIPOSR_DIR or POP_TRIPOSR_CONFIG.")
    if not _ckpt_path or not _ckpt_path.exists():
        raise SystemExit("TripoSR model.ckpt not found. Set POP_TRIPOSR_DIR or POP_TRIPOSR_CKPT.")

    in_path = sys.argv[1]
    out_glb = sys.argv[2]
    mc_res = int(sys.argv[3]) if len(sys.argv) > 3 else 160

    t0 = time.time()
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    from omegaconf import OmegaConf
    cfg = OmegaConf.load(str(_cfg_path))
    OmegaConf.resolve(cfg)
    model = TSR(cfg)
    ckpt = torch.load(str(_ckpt_path), map_location="cpu", weights_only=False)
    model.load_state_dict(_remap_dino_keys(ckpt), strict=True)
    model.renderer.set_chunk_size(4096 if device.startswith("cuda") else 8192)
    model.to(device)

    img = Image.open(in_path).convert("RGBA")
    try:
        import rembg
        sess = rembg.new_session("u2net")
        img = remove_background(img, sess)
    except Exception:
        pass
    img = resize_foreground(img, 0.85)
    arr = np.array(img).astype(np.float32) / 255.0
    if arr.shape[2] == 4:
        rgb = arr[:, :, :3] * arr[:, :, 3:4] + (1.0 - arr[:, :, 3:4]) * 0.5
    else:
        rgb = arr[:, :, :3]
    pil_in = Image.fromarray((rgb * 255.0).astype(np.uint8))

    with torch.no_grad():
        scene_codes = model([pil_in], device=device)
    meshes = model.extract_mesh(scene_codes, has_vertex_color=True, resolution=mc_res)
    mesh = meshes[0]
    import trimesh.transformations as _tt
    import trimesh.util as _tu
    _tu.allclose = lambda a, b, atol=1e-8: bool(np.allclose(a, b, atol=atol))
    _R = _tt.rotation_matrix(np.pi / 2, [0, 0, 1])[:3, :3]
    mesh.vertices = (mesh.vertices @ _R.T).astype(np.float32)
    Path(out_glb).parent.mkdir(parents=True, exist_ok=True)
    mesh.export(out_glb)

    if device.startswith("cuda"):
        torch.cuda.empty_cache()

    elapsed = round(time.time() - t0, 2)
    print(f"[TRIPOSR_OK] device={device} verts={len(mesh.vertices)} faces={len(mesh.faces)} sec={elapsed} out={out_glb}")


if __name__ == "__main__":
    main()
