import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { test } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs, type KindName } from "@earendil-works/pi-roam/v1";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	targetPath,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Tag } from "../contract.ts";
import { expectedArchiveAt, HOUR, MINUTE } from "../lifetime.ts";
import { EphemeralStore } from "../store.ts";

const panel = "[data-ephemeral-settings]";
const amount = `${panel} input`;
const unit = `${panel} select`;
const save = `${panel} button[type=submit]`;
const badge = "[data-ephemeral-session]";
const timer = `${badge} time`;
const sessionKind = "pi.sessions.session" as KindName;

test(
	"archive countdown and settings work in the regular chat view on a 390px phone",
	{ skip: BROWSER_SKIP, timeout: 25_000 },
	async (t) => {
		// Keep the test plugin separate from the npm install of Pi Roam running this harness. Subpath API contracts are
		// copied from that install, not from inside the plugin's own node_modules.
		const root = await mkdtemp(join(tmpdir(), "ephemeral-page-"));
		t.after(() => rm(root, { recursive: true, force: true }));
		const plugin = join(root, "ephemeral");
		await cp(resolve("."), plugin, {
			recursive: true,
			filter: (path) => !["node_modules", "test", ".git"].includes(basename(path)),
		});
		const page = await openPage({ plugins: [plugin], as: owner, viewport: PHONE }, context);
		const { browser, server, as } = page;
		try {
			const things = await thingsStore(server.host, context);
			const { pi } = things;
			const by = { kind: "person", person: as.person } as const;
			const make = (name: string) =>
				things.makeWorkspace({ kind: sessionKind, workspace: pi, name, input: {}, by }, context);
			const makeTag = async (name: string) => {
				const workspace = await make(name);
				await things.make({ kind: Tag.name, workspace, name: "Temporary chat", input: {}, by }, context);
				return workspace;
			};
			const prior = await makeTag("Original timer");
			const chat = targetPath([pi, prior], { kind: "workspace", workspace: prior });
			await page.open(chat);
			await browser.settled(timer);
			const expectOnPhone = async (selector: string) => {
				const box = await browser.box(selector);
				assert.ok(
					box.width > 0 && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844,
					selector,
				);
			};
			await expectOnPhone(badge);
			assert.match(
				await browser.evaluate<string>(`document.querySelector('${timer}').textContent`),
				/^Archives in /,
			);
			const first = await browser.evaluate<string>(`document.querySelector('${timer}').dateTime`);
			const touchedAt = Date.now() + 3 * MINUTE;
			const facts = (attention: "working" | "none") =>
				server.host.root(async (ctx) => {
					await setRowFacts(
						await ctx.get(Things, {}),
						{ name: sessionKind },
						{ row: prior, touchedAt: touchedAt as EpochMs, attention },
						ctx,
					);
				}, context);
			await facts("working");
			await browser.wait(`document.querySelector('${badge}')?.textContent.includes('Reply in progress')`);
			await expectOnPhone(badge);
			await facts("none");
			const later = new Date(expectedArchiveAt(touchedAt + HOUR, Date.now())).toISOString();
			assert.ok(later > first);
			const updated = `document.querySelector('${timer}')?.dateTime === ${JSON.stringify(later)}`;
			await browser.wait(updated);
			await page.open(chat);
			await browser.wait(updated); // Merely reopening the chat did not extend its timer.
			await expectOnPhone(badge);
			await browser.screenshot(join(SHOTS, "ephemeral-countdown-phone.png"));
			await page.open(targetPath([pi], { kind: "workspace", workspace: pi }, { kind: "settings" }));
			const boardRow =
				"Array.from(document.querySelectorAll('[data-things-row]')).find(e => e.textContent.includes('Ephemeral Chats'))";
			await browser.wait(boardRow);
			assert.deepEqual(
				server.errors.filter((error) => error.kind === "plugin_failed" && error.plugin === "ephemeral"),
				[],
			);
			const board = await browser.evaluate<string>(`${boardRow}.getAttribute('data-things-row')`);
			await browser.click(`[data-things-row=${JSON.stringify(board)}]`);
			await browser.settled(amount);
			assert.equal(await browser.evaluate(`document.querySelector('${amount}').value`), "1");
			assert.equal(await browser.evaluate(`document.querySelector('${unit}').value`), "hour");
			for (const selector of [amount, unit, save, "[data-ephemeral-next-sweep]"]) await expectOnPhone(selector);
			const nextSweep = "[data-ephemeral-next-sweep]";
			assert.match(await browser.text(nextSweep), /^Next sweep in \d+s$/);
			const firstTick = await browser.text(nextSweep);
			await browser.wait(`document.querySelector('${nextSweep}')?.textContent !== ${JSON.stringify(firstTick)}`);
			assert.ok((await browser.box(amount)).height >= 44);
			assert.ok((await browser.box(unit)).height >= 44);
			await browser.click(amount);
			await browser.evaluate(`document.querySelector('${amount}').select()`);
			await browser.call("Input.insertText", { text: "0" });
			await browser.wait(
				`document.querySelector('${amount}').getAttribute('aria-invalid') === 'true' && document.querySelector('${save}').disabled`,
			);
			await browser.evaluate(`document.querySelector('${amount}').select()`);
			await browser.call("Input.insertText", { text: "2" });
			await browser.evaluate(`(() => {
			const el = document.querySelector('${unit}');
			el.value = 'hour';
			el.dispatchEvent(new Event('change', { bubbles: true }));
		})()`);
			await browser.click(save);
			await browser.wait(
				`document.querySelector('${save}').disabled && document.querySelector('${amount}').value === '2'`,
			);
			const next = await makeTag("New timer");
			const store = await server.host.get(EphemeralStore, {}, context);
			try {
				const rows = await store.sessions({}, context);
				assert.equal(rows.find((row) => row.session === prior)?.ttlMs, HOUR);
				assert.equal(rows.find((row) => row.session === next)?.ttlMs, 2 * HOUR);
			} finally {
				store.release();
			}
			await page.open(await browser.evaluate<string>("location.pathname + location.search"));
			await browser.wait(
				`document.querySelector('${amount}')?.value === '2' && document.querySelector('${unit}')?.value === 'hour'`,
			);

			// Starting a burner and then opening an older chat never marks that old chat.
			const ordinary = await make("Older normal chat");
			await page.open(targetPath([pi], { kind: "workspace", workspace: pi }));
			const off = '[data-ephemeral-toggle="off"]';
			const on = '[data-ephemeral-toggle="on"]';
			await browser.click(off);
			await browser.wait(`document.querySelector(${JSON.stringify(on)})`);
			await page.open(targetPath([pi, ordinary], { kind: "workspace", workspace: ordinary }));
			await browser.wait(`document.querySelector(${JSON.stringify(`${off}:enabled`)})`);
			assert.equal(await browser.evaluate(`document.querySelector('${badge}')`), null);
			assert.ok(await browser.evaluate(`sessionStorage.getItem('ephemeral:pending')`));
			const started = await make("New chat after arming");
			await page.open(targetPath([pi, started], { kind: "workspace", workspace: started }));
			await browser.settled(timer);
			await expectOnPhone(badge);
			assert.equal(await browser.evaluate(`sessionStorage.getItem('ephemeral:pending')`), null);
			await browser.click(`${on}:enabled`);
			await browser.wait(`!document.querySelector('${badge}')`);
		} finally {
			await page.close(context);
		}
	},
);
