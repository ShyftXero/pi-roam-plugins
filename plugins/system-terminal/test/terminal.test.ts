import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp,cp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1';
import { owner, person, testServer } from '@earendil-works/pi-roam/v1/testing';
import { SystemTerminal } from '../contract.ts';
const path = (s:string) => fileURLToPath(new URL(s, import.meta.url));
test('owner gets one backing session, stable across concurrent calls and isolated server restart; non-owner refused', async () => {
  const root = await mkdtemp(join(tmpdir(),'system-terminal-fixture-'));
  const stub = join(root,'rcarmo.webterm');
  await cp(path('./stubs/rcarmo.webterm/'),stub,{recursive:true});
  let t;
  try {
    t = await testServer({plugins:[path('../'),stub]},context);
    const eli = await owner(t,context);
    const open = async () => (await t.client(eli,context)).root(async ctx => (await ctx.get(SystemTerminal,{})).open({},ctx),context);
    const [left,right] = await Promise.all([open(),open()]);
    assert.ok(left.session);
    assert.deepEqual(left,right);
    assert.equal(left.created,true);
    const visitor = await person(t,{name:'Not owner'},context);
    const client = await t.client(visitor,context);
    await assert.rejects(client.root(async ctx => (await ctx.get(SystemTerminal,{})).open({},ctx),context));
    assert.equal((await t.workers(context))[left.session],undefined,'launcher must not start an agent');
    t = await t.restart(context);
    assert.deepEqual(await open(),{session:left.session,created:false},'the same session, no longer newly made');
  } finally { await t?.close(context); await rm(root,{recursive:true,force:true}); }
});
