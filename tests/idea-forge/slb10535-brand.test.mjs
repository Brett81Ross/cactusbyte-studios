import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(p,'utf8');
test('Studio uses verified assets rather than legacy registry logos',()=>{const s=read('src/app/studio/page.tsx');assert.match(s,/verifiedBrandAsset\(app.id\)/);assert.doesNotMatch(s,/src=\{(?:a|share)\.logo\}/);assert.match(s,/Logo pending/)});
test('all verified local brand paths exist and approved hub mark unchanged',()=>{for(const [,p] of read('src/data/brand-assets.ts').matchAll(/src: "(\/[^" ]+)"/g))assert.ok(existsSync('public'+p),p);assert.equal(createHash('sha256').update(readFileSync('public/logo2.png')).digest('hex'),'69c95cd90c32454e283a9fa8ff5bc3228db656b4adfb822101a267b4b8c36776')});
test('share QR generated locally with quiet zone and canonical hub destination',()=>{const s=read('src/app/local-share-qr.tsx');assert.match(s,/QRCode.toDataURL/);assert.match(s,/margin:4/);assert.match(s,/errorCorrectionLevel:"H"/);for(const p of ['src/app/branded-share.tsx','src/app/studio/page.tsx']){assert.doesNotMatch(read(p),/api\.qrserver\.com/);assert.match(read(p),/<LocalShareQr/)}assert.match(read('src/app/branded-share.tsx'),/https:\/\/cactusbyte-studios\.vercel\.app\//)});
test('PWA icon dimensions are numeric',()=>{for(const [size,n] of [[192,157],[512,420]]){const s=read(`src/app/pwa-icon-${size}/route.tsx`);assert.ok(s.includes(`width={${n}}`));assert.ok(s.includes(`height={${n}}`))}});
