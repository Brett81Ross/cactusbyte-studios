from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parent.parent
manifest=json.loads((root/"SHA256SUMS-CLEANUP.json").read_text())
for name,digest in manifest.items():
 p=root/name
 if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=digest:
  raise SystemExit(f"STOP: missing or changed file: {name}")
print(f"PASS: {len(manifest)} offline cleanup candidate files verified. Deployment HOLD.")
