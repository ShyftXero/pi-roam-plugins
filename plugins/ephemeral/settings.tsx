import { Button, Input, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowHeading,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import type { Board } from "./contract.ts";
import { NextSweepCountdown } from "./countdown.tsx";
import { type ArchiveDelay, MAX_COUNT, UNITS } from "./lifetime.ts";
import { messages } from "./messages.ts";
import styles from "./settings.module.css";

export const SETTINGS_READ = ["archiveDelay"] as const;
const PLURAL = { hour: "hours", day: "days", week: "weeks" } as const;

type Draft = { count: string; unit: ArchiveDelay["unit"] };

export function ArchiveDelaySettings({ held, readOnly }: ThingSettingsProps<typeof Board, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const saved = held.data.archiveDelay;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const [draft, setDraft] = useState<Draft>();
	const { count, unit } = draft ?? { count: String(saved.count), unit: saved.unit };
	const amount = Number(count);
	const valid = /^\d+$/.test(count) && Number.isInteger(amount) && amount >= 1 && amount <= MAX_COUNT;
	const dirty = amount !== saved.count || unit !== saved.unit;
	const countId = useId();
	const hint = useId();
	const error = useId();
	const unitLabel = (key: ArchiveDelay["unit"], n: number) => t(n === 1 ? key : PLURAL[key]);

	return (
		<Stack align="stretch" gap="small" data-ephemeral-settings="">
			<RowHeading>{t("archiveDelay")}</RowHeading>
			<div id={hint}>
				<RowNote>{t("delayNote")}</RowNote>
			</div>
			{edit === undefined ? (
				<p>
					{saved.count} {unitLabel(saved.unit, saved.count)}
				</p>
			) : (
				<form
					className={styles.form}
					aria-label={t("archiveDelay")}
					aria-describedby={hint}
					onSubmit={async (event) => {
						event.preventDefault();
						if (!valid || !dirty || action.pending) return;
						const result = await action.run((ctx) => edit.setArchiveDelay({ count: amount, unit }, ctx));
						if (result.kind === "done") setDraft(undefined);
					}}
				>
					<div className={styles.fields}>
						<label htmlFor={countId}>
							{t("delayCount")}
							<Input
								id={countId}
								inputMode="numeric"
								value={count}
								onChange={(event) => setDraft({ count: event.currentTarget.value, unit })}
								disabled={action.pending}
								aria-invalid={!valid}
								aria-describedby={!valid ? error : undefined}
							/>
						</label>
						<label>
							{t("delayUnit")}
							<select
								value={unit}
								onChange={(event) => {
									const next = UNITS.find((item) => item === event.currentTarget.value);
									if (next !== undefined) setDraft({ count, unit: next });
								}}
								disabled={action.pending}
							>
								{UNITS.map((item) => (
									<option key={item} value={item}>
										{unitLabel(item, amount)}
									</option>
								))}
							</select>
						</label>
					</div>
					{!valid && (
						<div id={error}>
							<ErrorLine text={t("delayError", MAX_COUNT)} />
						</div>
					)}
					<ErrorLine text={action.error} />
					<div>
						<Button type="submit" disabled={!valid || !dirty || action.pending}>
							{t(action.pending ? "saving" : "save")}
						</Button>
					</div>
				</form>
			)}
			<RowNote>
				<NextSweepCountdown />
			</RowNote>
			<RowNote>{t("boardBlurb")}</RowNote>
		</Stack>
	);
}
