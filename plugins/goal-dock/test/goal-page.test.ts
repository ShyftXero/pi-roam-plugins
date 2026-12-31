import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cp,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKGROUND_CONTEXT as context,sessionOf } from '@earendil-works/pi-roam/v1';
import { makeWorkspace,Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { openPage,owner,DESKTOP } from '@earendil-works/pi-roam/v1/testing';
import { SessionGoal } from '../goals-wire.ts';
const source=process.env.RCARMO_SOURCE;
const local=fileURLToPath(new URL('../',import.meta.url));

test('saved goal chip joins the tray above the field; criteria edit in the Goals pane; abandoning hides the chip', {skip:!source},async()=>{
  const root=await mkdtemp(join(tmpdir(),'goaldock-page-'));
  let page;
  try {
    await cp(join(source!,'shared'),join(root,'shared'),{recursive:true});
    for (const dep of ['@lezer','@codemirror','@marijn','crelt','style-mod','w3c-keyname']) {
      await cp(join(source!,'node_modules',dep),join(root,'node_modules',dep),{recursive:true}).catch(err=>{if(err.code!=='ENOENT')throw err});
    }
    for(const plugin of ['goals','plan']) {
      const dir=join(root,'plugins',plugin);
      await cp(join(source!,'plugins',plugin),dir,{recursive:true});
      const path=join(dir,'plugin.json');const manifest=JSON.parse(await readFile(path,'utf8'));manifest.default='on';await writeFile(path,JSON.stringify(manifest));
    }
    await writeFile(join(root,'package.json'),JSON.stringify({workspaces:['plugins/*'],chord:{plugins:['plugins/goals','plugins/plan']}}));
    page=await openPage({plugins:[local,root],as:owner,viewport:DESKTOP},context);
    const {pi,session}=await page.server.host.root(async ctx=>{
      const things=await ctx.get(Things,{});const pi=await things.pi({},ctx);
      const made=await makeWorkspace(things,SessionWorkspace,{workspace:pi,name:'Goal fixture',input:{},by:{kind:'person',person:page!.as.person}},ctx);
      return {pi,session:sessionOf(made.workspace)};
    },context);
    await page.open(`/w/${pi}/${session}?app=pi.coding.app`);
    const b=page.browser;
    await b.wait('document.querySelector("[data-composer-field]")');
    assert.equal(await b.evaluate('!!document.querySelector("[data-lotek-goal-trigger]")'),false);
    const client=await page.server.client(page.as,context);
    await client.root(async ctx=>{
      const goal=await ctx.get(SessionGoal,{session});
      await goal.setGoal!({objective:'Fixture goal',maxTokens:5000000,activate:false},ctx);
    },context);
    await b.wait('document.querySelector("[data-lotek-goal-trigger]")');
    assert.equal(await b.evaluate('!!(document.querySelector("[data-lotek-goal-dock]").compareDocumentPosition(document.querySelector("[data-composer-field]")) & Node.DOCUMENT_POSITION_FOLLOWING)'),true);
    await b.click('[data-lotek-goal-trigger]');
    await b.wait('document.querySelector("[data-lotek-goal-popup]")');
    assert.equal(await b.evaluate('Array.from(document.querySelectorAll("[data-lotek-goal-popup] button")).some(n=>n.textContent==="Resume")'),true);
    await b.evaluate(`Array.from(document.querySelectorAll('[data-lotek-goal-popup] button')).find(n=>n.textContent.includes('budgets in Goals')).click()`);
    const text='input[aria-label="New completion criterion"]';
    await b.wait(`document.querySelector('[data-goals-pane] ${text}')`);
    await b.type(`[data-goals-pane] ${text}`,'DOC test passes');
    await b.evaluate(`Array.from(document.querySelectorAll('[data-goals-pane] button')).find(n=>n.textContent==='Add').click()`);
    await b.wait(`document.querySelector('[data-goals-pane] input[type="checkbox"]')`);
    await b.click('[data-goals-pane] input[type="checkbox"]');
    await b.wait(`document.querySelector('[data-goals-pane] input[type="checkbox"]').checked`);
    await b.click('[data-goals-pane] button[aria-label="Remove criterion 1"]');
    await b.wait(`!document.querySelector('[data-goals-pane] button[aria-label="Remove criterion 1"]')`);
    await b.click('[data-lotek-goal-trigger]');
    await b.evaluate(`Array.from(document.querySelectorAll('[data-lotek-goal-popup] button')).find(n=>n.textContent==='Abandon').click()`);
    await b.wait('document.querySelector("[data-lotek-goal-confirm]")');
    await b.evaluate('document.querySelector("[data-lotek-goal-confirm]").click()');
    await b.wait('!document.querySelector("[data-lotek-goal-trigger]")');
    const last=await client.root(async ctx=>(await ctx.get(SessionGoal,{session})).readGoal!({},ctx),context);
    assert.equal(last.status,'stopped');assert.equal(last.budgets.maxTokens,5000000);
    assert.deepEqual(b.errors,[]);
  } finally {await page?.close(context);await rm(root,{recursive:true,force:true});}
});
