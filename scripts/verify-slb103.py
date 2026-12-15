from pathlib import Path
import json,hashlib
root=Path(__file__).resolve().parent.parent
manifest=json.loads((root/'SHA256SUMS.json').read_text())
for name,digest in manifest.items():
 file=root/name
 assert file.is_file(),f'Missing: {name}'
 assert hashlib.sha256(file.read_bytes()).hexdigest()==digest,f'Changed: {name}'
print(f'PASS: {len(manifest)} packaged files verified')
