import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { test } from "node:test";
import { BACKGROUND_CONTEXT as context, type KindName } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, openPage, owner, PHONE, targetPath, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { Tag } from "../contract.ts";
import { DAY, HOUR } from "../lifetime.ts";
import { EphemeralStore } from "../store.ts";

const panel = "[data-ephemeral-settings]";
const amount = `${panel} input`;
const unit = `${panel} select`;
const save = `${panel} button[type=submit]`;

test("archive settings on a 390px phone persist and apply to new marks only", { skip: BROWSER_SKIP }, async (t) => {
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
		const makeTag = async (name: string) => {
			const workspace = await things.makeWorkspace(
				{ kind: "pi.sessions.session" as KindName, workspace: pi, name, input: {}, by },
				context,
			);
			await things.make({ kind: Tag.name, workspace, name: "Temporary chat", input: {}, by }, context);
			return workspace;
		};
		const prior = await makeTag("Original timer");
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
		assert.equal(await browser.evaluate(`document.querySelector('${unit}').value`), "day");
		for (const selector of [amount, unit, save]) {
			const box = await browser.box(selector);
			assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844, selector);
		}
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
			assert.equal(rows.find((row) => row.session === prior)?.ttlMs, DAY);
			assert.equal(rows.find((row) => row.session === next)?.ttlMs, 2 * HOUR);
		} finally {
			store.release();
		}
		await page.open(await browser.evaluate<string>("location.pathname + location.search"));
		await browser.wait(
			`document.querySelector('${amount}')?.value === '2' && document.querySelector('${unit}')?.value === 'hour'`,
		);
	} finally {
		await page.close(context);
	}
});
