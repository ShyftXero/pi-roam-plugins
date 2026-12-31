// The conversation tray: the line of chips above a session's composer, where Roam shows the Subagents summary.
// Roam 1.12 has no extension slot there, so the tray lives in the dock line's start slot. With subagents it sits
// inside their bar, after the summary chip; without, it stands alone in the slot, starting where the bar would.
// Each item gets its own slot element to portal into, in the order the items mounted. More items can join through
// `useTraySlot`. If Roam renames the dock's parts, the tray can't be found, so each item falls back to its old
// home: a row just above the composer's input field. A visible chip in the wrong-but-near place beats a missing one.

import { type RefObject, useLayoutEffect, useState } from 'react';
import styles from './dock.module.css';

const TRAY = 'data-lotek-conversation-tray';
/** Roam's own mark of the Subagents bar. Roam and PowerToys show the dock line only when something carries it. */
const BAR = 'data-subagents-bar';

/** Roam's dock line and its start slot, by the names its stylesheet gives them (`chord_<hash>_coding_dockStart`). */
function startSlot(composer: Element): HTMLElement | null {
  const line = composer.previousElementSibling;
  const start = line?.firstElementChild;
  if (!(line instanceof HTMLElement) || !(start instanceof HTMLElement)) return null;
  if (!/(^|[\s_])dockLine(\s|$)/.test(line.className) || !/(^|[\s_])dockStart(\s|$)/.test(start.className)) return null;
  return start;
}

/**
 * An element in the conversation tray of the composer that holds `place`, to portal one item into; null while the
 * item is not `active` or the tray has no place. `place` is any element inside that composer.
 */
export function useTraySlot(place: RefObject<Element | null>, active: boolean): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const composer = active ? place.current?.closest('[data-composer]') : null;
    const dock = composer?.parentElement;
    if (!composer || !dock) return;
    const mine = document.createElement('div');
    mine.className = styles.traySlot;
    mine.setAttribute('data-lotek-tray-slot', '');
    const sync = () => {
      const start = startSlot(composer);
      if (!start) {
        // Fallback: Roam's dock line isn't where we expect. Sit the item above the composer's input instead, the
        // plugin's home before the tray. Mark it so the stylesheet lays it out as a standalone row.
        const field = composer.querySelector('[data-composer-field]');
        const anchor = field?.parentElement ? field : composer.lastElementChild;
        if (!anchor?.parentElement) {
          mine.remove();
          setSlot(null);
          return;
        }
        mine.toggleAttribute('data-fallback', true);
        if (mine.nextElementSibling !== anchor || mine.parentElement !== anchor.parentElement) anchor.before(mine);
        setSlot(mine);
        return;
      }
      mine.toggleAttribute('data-fallback', false);
      let tray = start.querySelector<HTMLElement>(`[${TRAY}]`);
      if (!tray) {
        tray = document.createElement('div');
        tray.className = styles.tray;
        tray.setAttribute(TRAY, '');
        tray.setAttribute(BAR, '');
      }
      // Beside the Subagents chip when there is one: its bar is the line the chips share.
      const bar = start.querySelector<HTMLElement>(`:scope > [${BAR}]:not([${TRAY}])`);
      const home = bar ?? start;
      if (tray.parentElement !== home) home.append(tray);
      tray.toggleAttribute('data-in-bar', bar !== null);
      if (mine.parentElement !== tray) tray.append(mine);
      setSlot(mine);
    };
    // The dock line comes and goes with the session's loading, the bar with its subagents, its parts' names with a
    // Roam build (class renames are attribute edits, so watch those too, to fall back the moment the tray is lost).
    const observer = new MutationObserver(sync);
    observer.observe(dock, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    sync();
    return () => {
      observer.disconnect();
      const tray = mine.parentElement;
      mine.remove();
      if (tray?.hasAttribute(TRAY) && tray.childElementCount === 0) tray.remove();
      setSlot(null);
    };
  }, [place, active]);
  return slot;
}
