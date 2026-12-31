import { useLayoutEffect, useRef, useState } from 'react';
import { Chip } from '@earendil-works/elanor-react';
import { defineFacet, type SessionId } from '@earendil-works/pi-roam/v1';
import { createPortal, ErrorLine, plugin, Popover, useAction, useHeld, usePopup } from '@earendil-works/pi-roam/v1/web';
import type { ConversationKey } from '@earendil-works/pi-roam/v1/harness';
import { composerPart, type ComposerButtonProps, useSessionSide } from '@earendil-works/pi-roam/v1/web/transcript';
import { dockPlugin } from './plugin.ts';
import { SessionGoal } from './goals-wire.ts';
import { GoalChecklist } from './checklist.tsx';
import { abandonedReason, goalControls } from './controls.ts';
import styles from './dock.module.css';
import { useTraySlot } from './tray.ts';

const GOAL = ['goal'] as const;
const GoalsPane = plugin('rcarmo.goals').sidePart<ConversationKey | undefined>('pane');
export default defineFacet((_host, self) => {
  composerPart(self, { slot: 'footer', part: dockPlugin.id('chip'), component: Part });
});

function Part({ where, focus }: ComposerButtonProps) {
  const session = where.session;
  return session ? <GoalInComposer key={session} session={session} focus={focus} /> : null;
}

function GoalInComposer({ session, focus }: { session: SessionId; focus: () => void }) {
  const held = useHeld(SessionGoal, { session }, GOAL);
  const popup = usePopup();
  const side = useSessionSide();
  const action = useAction(held.kind === 'ready' ? held.held : undefined);
  const place = useRef<HTMLSpanElement>(null);
  const [goalsPane, setGoalsPane] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState(false);
  const rendering = held.kind === 'ready';
  const goal = rendering ? held.held.data.goal : null;
  const view = goal ? goalControls(goal) : null;
  const visible = view !== null;

  // Roam 1.12 has a footer extension slot but no slot above the input. The footer part finds its own composer, and
  // the chip joins the conversation tray on the line of the Subagents summary (tray.ts).
  const mount = useTraySlot(place, visible);

  useLayoutEffect(() => {
    const frame = place.current?.closest('[data-coding-session]');
    if (!visible || !frame || frame.getAttribute('data-coding-session') !== session) return;
    let host: HTMLElement | null = null;
    const sync = () => {
      const pane = frame.querySelector('[data-goals-pane="ready"]');
      if (host && host.parentElement === pane) return;
      host?.remove();
      host = null;
      if (pane) {
        host = document.createElement('div');
        host.className = styles.paneChecklist;
        pane.prepend(host);
      }
      setGoalsPane(host);
    };
    const observer = new MutationObserver(sync);
    observer.observe(frame,{subtree:true,childList:true});
    sync();
    return () => { observer.disconnect();host?.remove();setGoalsPane(null); };
  }, [visible,session]);

  if (!rendering || !goal || !view) return null;
  const writer = held.held.can.send;
  return <><span hidden ref={place} />{goalsPane && createPortal(<GoalChecklist session={session} />,goalsPane)}{mount && createPortal(
    <div className={styles.item} data-lotek-goal-dock="">
      <Popover.Root popup={popup}>
        <Popover.Trigger render={<Chip.Root className={styles.chip} data-lotek-goal-trigger="" data-state={goal.status} variant="soft"
          render={<button type="button" aria-label={`Goal, ${view.status}`} />} />}>
          <Chip.Icon><span className={styles.dot} data-state={goal.status} /></Chip.Icon>
          <Chip.Label><span className={styles.chipTitle}>Goal</span><span className={styles.chipState}>{view.status}</span></Chip.Label>
        </Popover.Trigger>
        <Popover.Portal><Popover.Positioner side="top" align="start" sideOffset={6} collisionAvoidance={{ side: 'none' }}>
          <Popover.Popup className={styles.drawer} data-lotek-goal-popup="">
            <Popover.Title className={styles.title}>Current goal</Popover.Title>
            <p className={styles.objective}>{goal.objective}</p>
            {goal.stopReason && <p className={styles.note}>{goal.stopReason}</p>}
            <div className={styles.meter}><span>Tokens</span><span>{goal.tokensUsed.toLocaleString()} / {goal.budgets.maxTokens?.toLocaleString() ?? 'not capped'}</span></div>
            {goal.budgets.maxTokens !== null && <progress aria-label="Goal tokens used" value={Math.min(goal.tokensUsed,goal.budgets.maxTokens)} max={goal.budgets.maxTokens} />}
            {view.budgetReached && <p className={styles.note}>Edit the budget in Goals before restarting. Resume alone won’t raise the limit.</p>}
            {writer && (confirm ? <div className={styles.confirm}>
              <p>Abandon this goal? It will stop automatic follow-ups and hide this chip. The goal stays in the Goals pane. Work already running or queued may finish.</p>
              <div className={styles.controls}>
                <button type="button" disabled={action.pending} onClick={() => setConfirm(false)}>Keep goal</button>
                <button type="button" data-lotek-goal-confirm="" disabled={action.pending} onClick={() => void action.run(async ctx => {
                  await writer.stop({ reason: abandonedReason }, ctx); popup.onOpenChange(false); focus();
                })}>Abandon goal</button>
              </div>
            </div> : <div className={styles.controls}>
              {view.pause && <button type="button" disabled={action.pending} onClick={() => void action.run(ctx => writer.pause({},ctx))}>Pause</button>}
              {view.resume && <button type="button" disabled={action.pending} onClick={() => void action.run(ctx => writer.resume({},ctx))}>Resume</button>}
              {view.abandon && <button type="button" disabled={action.pending} onClick={() => setConfirm(true)}>Abandon</button>}
            </div>)}
            <GoalChecklist session={session} />
            {side && <button type="button" className={styles.details} onClick={() => { setConfirm(false); popup.onOpenChange(false); side.open(GoalsPane); }}>Edit objective, rubric & budgets in Goals</button>}
            <ErrorLine text={action.error} />
          </Popover.Popup>
        </Popover.Positioner></Popover.Portal>
      </Popover.Root>
    </div>, mount)}</>;
}
