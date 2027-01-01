import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp,cp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/pi-roam/v1';
import { makeWorkspace,Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { openPage, owner, DESKTOP, PHONE, type Browser, type Viewport } from '@earendil-works/pi-roam/v1/testing';
const path = (s:string) => fileURLToPath(new URL(s, import.meta.url));
const selector = '[data-coding-sidebar] [data-lotek-terminal-button]';
const drawerButton = '[data-lotek-terminal-button]'; // A phone's sidebar is a drawer, without data-coding-sidebar.
const dialog = '[data-lotek-terminal-dialog]';
const title = `${dialog} [data-window-drag]`;
const grip = `${dialog} [data-window-resize]`;
const maximize = `${dialog} button[aria-label="Maximize terminal"]`;
const restore = `${dialog} button[aria-label="Restore terminal"]`;
const close = `${dialog} button[aria-label="Close terminal"]`;
const pane = `${dialog} [data-test-ghostty]`;

async function withTerminalPage(run: (b: Browser, workspace: string) => Promise<void>, viewport: Viewport = DESKTOP) {
  const root=await mkdtemp(join(tmpdir(),'system-terminal-browser-'));
  let page;
  try {
    const stub=join(root,'rcarmo.webterm'); await cp(path('./stubs/rcarmo.webterm/'),stub,{recursive:true});
    page=await openPage({plugins:[path('../'),stub],as:owner,viewport},context);
    const chat=await page.server.host.root(async ctx=>{
      const things=await ctx.get(Things,{});const pi=await things.pi({},ctx);
      const {workspace}=await makeWorkspace(things,SessionWorkspace,{workspace:pi,name:'Fixture chat',input:{},by:{kind:'person',person:page!.as.person}},ctx);
      return {pi,workspace};
    },context);
    await page.open(`/w/${chat.pi}/${chat.workspace}`);
    // On a phone the button is in the sidebar's drawer: open it first, as a person does, so it mounts before the window.
    if (viewport.phone) await page.browser.click('[data-coding-rail-open]');
    await page.browser.settled(viewport.phone ? drawerButton : selector);
    await run(page.browser, chat.workspace);
    assert.deepEqual(page.browser.errors, []);
  } finally {await page?.close(context);await rm(root,{recursive:true,force:true});}
}

test('owner rail opens an auxiliary Ghostty pane unbound from the current chat, and reopens it', async()=>{
  await withTerminalPage(async (b, workspace) => {
    const original=await b.evaluate<string>('location.pathname');
    await b.evaluate(`{ const foot=document.querySelector('[data-coding-sidebar] [data-coding-rail-foot]');
      const dock=document.createElement('div');dock.dataset.rcarmoRailDock='';
      const meter=document.createElement('div');meter.dataset.rcarmoRailSlot='powertoys-meters';meter.style.order='20';dock.append(meter);foot.before(dock); }`);
    await b.wait(`document.querySelector('${selector}').parentElement.nextElementSibling?.dataset.rcarmoRailSlot === 'powertoys-meters'`);
    assert.equal(await b.evaluate(`document.querySelector('${selector}').innerText`),'System Terminal');
    await b.click(selector);
    await b.wait('document.querySelector("[data-test-ghostty]")');
    const host=await b.evaluate<string>('document.querySelector("[data-test-ghostty]").dataset.testGhostty');
    assert.notEqual(host,workspace);
    assert.equal(await b.evaluate('location.pathname'),original);
    assert.deepEqual(await b.evaluate(`(() => {
      const theme = getComputedStyle(document.querySelector('[data-test-ghostty]'));
      return [theme.colorScheme, theme.getPropertyValue('--semantic-color-background-surface').trim(),
        theme.getPropertyValue('--semantic-color-text-primary').trim()];
    })()`), ['dark','#000','#ecf0ed']);
    assert.equal(await b.text(close), 'Close');
    await b.click(close);
    await b.wait('!document.querySelector("[data-lotek-terminal-dialog]")');
    await b.click(selector);
    await b.wait('document.querySelector("[data-test-ghostty]")');
    assert.equal(await b.evaluate('document.querySelector("[data-test-ghostty]").dataset.testGhostty'),host);
    const icons = () => b.evaluate(`Array.from(document.querySelectorAll('[data-test-ghostty] [data-icon-button] svg path'),
      path => ({color:getComputedStyle(path).fill,visible:path.getBoundingClientRect().width > 0}))`);
    const expectedIcons = Array.from({length:2},()=>({color:'rgb(236, 240, 237)',visible:true}));
    assert.deepEqual(await icons(),expectedIcons);
    await b.size(PHONE);
    assert.deepEqual(await icons(),expectedIcons);
  });
});

// Let React commit pointer/viewport updates and ResizeObserver deliver new pane dimensions.
const painted = (b: Browser) => b.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))');

async function gesture(b: Browser, handle: string, dx: number, dy: number, touch = false) {
  const r = await b.box(handle);
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (touch) await b.swipe(x, y, x + dx, y + dy);
  else await b.drag(handle, x + dx, y + dy);
  await painted(b);
}

async function pressArrow(b: Browser, handle: string, key: 'ArrowLeft' | 'ArrowUp') {
  await b.evaluate(`document.querySelector('${handle}').focus()`);
  for (const type of ['keyDown', 'keyUp']) await b.call('Input.dispatchKeyEvent', { type, key, code: key });
  await painted(b);
}

async function observedSize(b: Browser) {
  // The window chrome tracks the pointer immediately; the terminal needs a trailing fit.
  await b.wait(`(() => { const p = document.querySelector('${pane}'); const box = p.closest('[data-terminal-fit-boundary]');
    return Math.round(Number(p.dataset.fitWidth)) === box.clientWidth && Math.round(Number(p.dataset.fitHeight)) === box.clientHeight; })()`);
  return b.evaluate<{width: number; height: number}>(`(() => {
    const {fitWidth, fitHeight} = document.querySelector('${pane}').dataset;
    return {width: Number(fitWidth), height: Number(fitHeight)};
  })()`);
}

async function assertReachable(b: Browser, { width, height }: { width: number; height: number }) {
  // Do not scroll controls into view: they must already fit, be visible and receive input.
  for (const s of [dialog, title, grip, maximize, close]) {
    const box = await b.box(s);
    assert.ok(box.width > 0 && box.height > 0 && box.x >= -1 && box.y >= -1 &&
      box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${s} outside ${width}×${height}: ${JSON.stringify(box)}`);
    assert.ok(await b.evaluate(`document.querySelector('${s}').contains(document.elementFromPoint(${box.x + box.width / 2}, ${box.y + box.height / 2}))`), `${s} obscured`);
  }
}

test('window moves and resizes its mounted pane, restores its bounds, and fits a rotated phone', async () => {
  await withTerminalPage(async b => {
    await b.click(selector);
    await b.wait(`Number(document.querySelector('${pane}')?.dataset.fitHeight) > 0`);
    await b.evaluate(`window.fixturePane = document.querySelector('${pane}'); void 0`);
    const samePane = () => b.evaluate(`document.querySelector('${pane}') === window.fixturePane`);
    const initial = await b.box(dialog), initialFit = await observedSize(b);
    const corner = await b.box(grip);
    assert.ok(Math.abs(initial.x + initial.width - (corner.x + corner.width)) < corner.width &&
      Math.abs(initial.y + initial.height - (corner.y + corner.height)) < corner.height, 'resize grip at bottom right');

    await gesture(b, grip, -120, -100);
    const smaller = await b.box(dialog), smallerFit = await observedSize(b);
    assert.ok(smaller.width < initial.width && smaller.height < initial.height, 'grip shrinks the window in both axes');
    assert.ok(smallerFit.width < initialFit.width && smallerFit.height < initialFit.height, 'resize reaches the embedded pane');
    assert.equal(smaller.x, initial.x);
    assert.equal(smaller.y, initial.y);

    await gesture(b, title, 60, 40);
    const moved = await b.box(dialog);
    assert.ok(moved.x > smaller.x && moved.y > smaller.y, 'title moves the window in both axes');
    assert.equal(moved.width, smaller.width);
    assert.equal(moved.height, smaller.height);
    await pressArrow(b, title, 'ArrowLeft');
    assert.ok((await b.box(dialog)).x < moved.x, 'title is keyboard movable');
    await pressArrow(b, grip, 'ArrowUp');
    const floating = await b.box(dialog), floatingFit = await observedSize(b);
    assert.ok(floating.height < moved.height, 'grip is keyboard resizable');

    await b.click(maximize);
    await painted(b);
    assert.ok(await b.evaluate(`document.querySelector('${dialog}').hasAttribute('data-maximized')`));
    const full = await b.box(dialog), fullFit = await observedSize(b);
    assert.ok(Math.abs(full.x) <= 1 && Math.abs(full.y) <= 1 && Math.abs(full.width - DESKTOP.width) <= 1 &&
      Math.abs(full.height - DESKTOP.height) <= 1, 'maximized window fills the viewport');
    assert.ok(fullFit.width > floatingFit.width && fullFit.height > floatingFit.height, 'maximize reaches the embedded pane');
    assert.equal(await samePane(), true, 'maximize must not remount Webterm');
    await b.click(restore);
    await painted(b);
    assert.ok(!await b.evaluate(`document.querySelector('${dialog}').hasAttribute('data-maximized')`));
    assert.deepEqual(await b.box(dialog), floating);
    assert.deepEqual(await observedSize(b), floatingFit);
    assert.equal(await samePane(), true, 'restore must not remount Webterm');

    await b.size(PHONE);
    await painted(b);
    await assertReachable(b, PHONE);
    const portrait = await b.box(dialog);
    await gesture(b, grip, 0, -96, true);
    const shrunk = await b.box(dialog);
    assert.ok(shrunk.height < portrait.height, 'one-finger grip swipe resizes');
    await gesture(b, title, 0, 90, true);
    assert.ok((await b.box(dialog)).y > shrunk.y, 'one-finger title swipe moves');
    await assertReachable(b, PHONE);
    const landscape = { width: PHONE.height, height: PHONE.width, phone: true };
    await b.size(landscape);
    await painted(b);
    await assertReachable(b, landscape);
    // A soft keyboard can reduce only the visual viewport; no window resize fires.
    const beforeKeyboard = await b.box(dialog);
    await b.evaluate(`Object.defineProperty(visualViewport, 'height', { configurable:true, value:184 }); visualViewport.dispatchEvent(new Event('resize')); void 0`);
    await painted(b);
    await assertReachable(b, { width: landscape.width, height: 184 });
    await b.evaluate(`delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); void 0`);
    await painted(b);
    assert.deepEqual(await b.box(dialog), beforeKeyboard, 'keyboard dismissal restores the floating bounds');
    assert.equal(await samePane(), true);
  });
});

for (const [name, viewport] of [['phone', PHONE], ['desktop', DESKTOP]] as const) {
  test(`the machine picker of the start button opens above the window (${name})`, { timeout: 60_000 }, async () => {
    await withTerminalPage(async b => {
      await b.click(viewport.phone ? drawerButton : selector);
      const start = `${pane} [data-webterm-empty-open]`, row = '[data-command-row]';
      await b.wait(`document.querySelector('${start}')`);
      await painted(b);
      if (viewport.phone) {
        const { width, height } = await b.box(start);
        assert.ok(width >= 44 && height >= 44, `start button is ${width}×${height}`);
      }
      await b.click(start);
      await b.wait(`document.querySelector('${row}')`);
      await b.evaluate(`Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))).then(() => {})`);
      const at = await b.box(row);
      const x = at.x + at.width / 2, y = at.y + at.height / 2;
      assert.ok(await b.evaluate(`document.querySelector('${row}').contains(document.elementFromPoint(${x}, ${y}))`), 'the picker is covered by the window');
      await b.click(row);
      await b.wait(`document.querySelector('${start}').hasAttribute('data-started')`);
    }, viewport);
  });
}
