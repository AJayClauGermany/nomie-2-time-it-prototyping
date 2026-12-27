"""Fetches the small models that sort notes and hear speech, and makes them small enough for a phone.

    pip install -r scripts/requirements.txt && python scripts/models.py     (or: npm run models)

They end up in public/models, which is not part of the repository, so that the app serves them itself and nobody
else learns who uses it. Without them the app works, and says that this copy came without them.

Every file is pinned to a revision and checked. What is done to them:

- meanings: vectors of 29,528 pieces of words, from 32 to 8 bits
- things:   finds "the noodles from that place" for a tracker called Takeaway. Three quarters of it is a vocabulary for
            many languages in both cases. The input is lower case anyway, so only lower case English stays, in 8 bits
- speech:   as published, in 8 bits

Their licences: potion-base-8M and Moonshine are MIT, GLiNER2.5-small is Apache 2.0.
"""

import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "models"
RAW = ROOT / "node_modules" / ".cache" / "models"

GLINER = "standardapplied/gliner2.5-small-v1-onnx/resolve/f82cec62d3da67c24e3eae356d2eb40bed7dbd0f"
POTION = "minishlab/potion-base-8M/resolve/bf8b056651a2c21b8d2565580b8569da283cab23"
MOONSHINE = "onnx-community/moonshine-base-ONNX/resolve/b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad"
SOURCES = {
    "gliner-encoder.onnx": (f"{GLINER}/onnx/encoder.onnx", "cc4d7770761519bcf7952e0da747f666acc309e6b378c195ac1983df0e1831b5"),
    "gliner-boundary.onnx": (f"{GLINER}/onnx/boundary.onnx", "0c66bf7dfdb8567a9a5837c106279d4e9e232e08435cb96b8834a216e09ac667"),
    "gliner-tokenizer.json": (f"{GLINER}/tokenizer.json", "cbc8ae6037812709c9c26f2a160f8dc48b0440bcb79c8141804259ae2d6adac3"),
    "potion.safetensors": (f"{POTION}/model.safetensors", "f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2"),
    "potion-vocab.txt": (f"{POTION}/vocab.txt", "1394523a67ddd404a825428018c0582a6998bcfa044ecbcbf1f4d71adb94c61c"),
    "moonshine-encoder.onnx": (f"{MOONSHINE}/onnx/encoder_model_int8.onnx", "4edb38db96b52ddee5a3b25d2211bb6394f9a9a2d95f67bce0e8c861da018a4d"),
    "moonshine-decoder.onnx": (f"{MOONSHINE}/onnx/decoder_model_merged_int8.onnx", "45febab0347ffbe1326459e092ae20a2cfda10ca33ab018b3c299247284de61b"),
    "moonshine-tokenizer.json": (f"{MOONSHINE}/tokenizer.json", "7b913404bdd039af4756783218af4440bc07fb7d6d8258d677e34f95b3ec416f"),
}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch(name: str) -> Path:
    path, want = SOURCES[name]
    file = RAW / name
    if file.exists() and sha(file.read_bytes()) == want:
        return file
    for wait in (5, 20, 60, 120, 0):
        try:
            with urllib.request.urlopen(f"https://huggingface.co/{path}", timeout=300) as r:
                data = r.read()
            break
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            # It turns people without an account away when too many of them ask from one address.
            print(f"{name}: {e}{f', again in {wait} s' if wait else ''}", file=sys.stderr)
            if not wait:
                sys.exit(1)
            time.sleep(wait)
    if sha(data) != want:
        sys.exit(f"{name} is not the file this was written for: {sha(data)}")
    file.write_bytes(data)
    print(f"{name}: {len(data) / 1e6:.1f} MB")
    return file


def dump(name: str, value: object) -> None:
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


def meanings() -> None:
    import numpy as np

    data = fetch("potion.safetensors").read_bytes()
    size = int.from_bytes(data[:8], "little")
    info = json.loads(data[8 : 8 + size])["embeddings"]
    if info["dtype"] != "F32":
        sys.exit(f"Expected 32 bits, got {info['dtype']}")
    vectors = np.frombuffer(data[8 + size :][slice(*info["data_offsets"])], "<f4").reshape(info["shape"])
    # Each has a scale of its own, since rare words are long and common ones are short.
    scale = np.maximum(np.abs(vectors).max(axis=1), 1e-9) / 127
    small = np.round(vectors / scale[:, None]).astype("i1")
    (OUT / "meanings.bin").write_bytes(scale.astype("<f4").tobytes() + small.tobytes())
    words = fetch("potion-vocab.txt").read_text("utf8").split("\n")
    dump("meanings.json", words[: info["shape"][0]])


def things() -> None:
    import onnx
    from onnx import numpy_helper
    from onnxruntime.quantization import QuantType, quantize_dynamic

    tokenizer = json.loads(fetch("gliner-tokenizer.json").read_text("utf8"))
    vocab = tokenizer["model"]["vocab"]
    word = re.compile(r"^▁?[a-z]+(?:'[a-z]+)?$")
    sign = re.compile(r"^▁?(?:\d{1,4}|[^\sA-Z]{1,2})$")
    keep = [i for i, (s, _) in enumerate(vocab) if i < 4 or word.match(s) or (sign.match(s) and ord(s[-1]) < 0x250) or s == "▁"]
    special = [t for t in tokenizer["added_tokens"] if t["id"] >= len(vocab)]

    model = onnx.load(str(fetch("gliner-encoder.onnx")))
    table = max(model.graph.initializer, key=lambda x: x.dims[0] if x.dims else 0)
    table.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(table)[keep + [t["id"] for t in special]], table.name))
    # Weights that pass through a node that does nothing would not be made smaller.
    names = {x.name for x in model.graph.initializer}
    through = {n.output[0]: n.input[0] for n in model.graph.node if n.op_type == "Identity" and n.input[0] in names}
    for n in model.graph.node:
        for i, x in enumerate(n.input):
            if x in through:
                n.input[i] = through[x]
    left = [n for n in model.graph.node if not (n.op_type == "Identity" and n.output[0] in through)]
    del model.graph.node[:]
    model.graph.node.extend(left)
    pruned = RAW / "gliner-pruned.onnx"
    onnx.save(model, str(pruned))
    quantize_dynamic(str(pruned), str(OUT / "things-encoder.onnx"), weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=["MatMul", "Gather"], extra_options={"MatMulConstBOnly": True})
    quantize_dynamic(str(fetch("gliner-boundary.onnx")), str(OUT / "things-boundary.onnx"), weight_type=QuantType.QInt8, per_channel=True)
    pruned.unlink()
    dump("things.json", {"pieces": [vocab[i][0] for i in keep], "scores": [round(vocab[i][1], 3) for i in keep], "special": [t["content"] for t in special]})


def speech() -> None:
    (OUT / "speech-encoder.onnx").write_bytes(fetch("moonshine-encoder.onnx").read_bytes())
    (OUT / "speech-decoder.onnx").write_bytes(fetch("moonshine-decoder.onnx").read_bytes())
    vocab = json.loads(fetch("moonshine-tokenizer.json").read_text("utf8"))["model"]["vocab"]
    dump("speech.json", {"layers": 8, "heads": 8, "size": 52, "pieces": sorted(vocab, key=vocab.get)})


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    meanings()
    things()
    speech()
    files = sorted(f for f in OUT.iterdir() if f.name != "manifest.json")
    dump("manifest.json", {f.name: {"bytes": f.stat().st_size, "sha256": sha(f.read_bytes())} for f in files})
    for f in files:
        print(f"{f.stat().st_size / 1e6:7.1f} MB  {f.name}")


main()
