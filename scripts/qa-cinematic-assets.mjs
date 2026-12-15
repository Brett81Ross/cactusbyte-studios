import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const assets=JSON.parse(fs.readFileSync('docs/cinematic-artwork-manifest.json','utf8'));
const registry=fs.readFileSync('src/data/apps.ts','utf8');
const ids=[...registry.matchAll(/\{id:"([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(assets.map(a=>a.id).sort(),[...ids,'cactusbyte'].sort());
for(const a of assets){const b=fs.readFileSync(a.asset);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),a.asset_sha256);assert.equal(b.length,a.bytes);assert.ok(b.length<500000);assert.equal(b[0],255);assert.equal(b[1],216);console.log('PASS '+a.id);}
