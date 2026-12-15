import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
// Demo project only. This runner never deploys rules or connects to a production database.
const executable=new URL('../tools/slb103/node_modules/firebase-tools/lib/bin/firebase.js',import.meta.url);
const child=spawn(process.execPath,[fileURLToPath(executable),'emulators:exec','--only','firestore','--project','demo-cactusbyte-slb103','--config','firebase.slb103-emulator.json','node tests/slb103/firestore-emulator.cjs'],{stdio:'inherit',env:{...process.env,CI:'1'}});
const [code]=await once(child,'exit');process.exitCode=code??1;
