import test from 'node:test';import assert from 'node:assert/strict';import {localProvider,providerPolicy} from '../../src/lib/idea-provider.mjs';
const env={IDEA_FORGE_LOCAL_ENABLED:'true',OLLAMA_NO_CLOUD:'1',IDEA_FORGE_LOCAL_MODEL:'qwen2.5:3b'};
test('default disabled',()=>assert.equal(providerPolicy({}).enabled,false));
for(const [k,v] of Object.entries({VERCEL:'1',IDEA_FORGE_EMERGENCY_STOP:'true',OLLAMA_NO_CLOUD:'0',IDEA_FORGE_LOCAL_MODEL:'model-cloud'}))test('blocks '+k,()=>assert.equal(providerPolicy({...env,[k]:v}).enabled,false));
test('research never calls model',async()=>assert.equal((await localProvider(env,()=>{throw Error('unexpected')}).execute({kind:'research'})).state,'blocked-budget'));
test('local discovery returns labeled hypotheses',async()=>{const p=localProvider(env,async(url,opts)=>{assert.equal(url,'http://127.0.0.1:11434/api/generate');assert.equal(opts.redirect,'error');return Response.json({response:JSON.stringify({ideas:[{title:'Test',problem:'Problem',audience:'People'}]})})});assert.equal((await p.execute({kind:'discovery'})).result.kind,'unverified-hypotheses')});
test('malformed response rejected',async()=>assert.rejects(localProvider(env,async()=>Response.json({response:'{}'})).execute({kind:'discovery'})));
