"""Pack the Blender generator output for Unity JsonUtility."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
art = root / "public/art"
models = json.loads((art / "models.json").read_text())
data = json.loads((art / "arena.json").read_text())
del data["spawns"]
for key in models.keys() - {"palette"}:
    data[key] = models[key]
    for part in data[key]:
        part["surfaces"] = [
            dict(color=models["palette"][name][0], glow=models["palette"][name][1], vertices=coords)
            for name, coords in part["surfaces"].items()
        ]
(root / "Unity/Assets/Resources/Yard.json").write_text(json.dumps(data, separators=(",", ":")))
