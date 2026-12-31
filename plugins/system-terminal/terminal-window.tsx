import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { adjust, contain, initialRect, type Gesture, type Rect, type Size } from './window-geometry.ts';
import styles from './terminal.module.css';

type Drag = { id: number; kind: Gesture; start: Rect; x: number; y: number };

/** Presentation only. Ghostty owns resize observation, cell metrics, driver access and PTY IO. */
export function TerminalWindow({ children, close }: { children: ReactNode; close: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  // Keep a preferred floating rect independent of temporary keyboard/orientation constraints.
  const [preferred, setPreferred] = useState<Rect | null>(null);
  const [maximized, setMaximized] = useState(false);
  const normal = preferred ? contain(preferred, view) : initialRect(view);
  const rect = maximized ? { x: 0, y: 0, ...view } : normal;

  useLayoutEffect(() => {
    const outer = stage.current!, inner = area.current!, vv = window.visualViewport;
    const measure = () => {
      // The visual viewport can shrink or pan without a layout resize (soft keyboard / zoom).
      outer.style.left = `${vv?.offsetLeft ?? 0}px`;
      outer.style.top = `${vv?.offsetTop ?? 0}px`;
      outer.style.width = `${vv?.width ?? document.documentElement.clientWidth}px`;
      outer.style.height = `${vv?.height ?? window.innerHeight}px`;
      const width = inner.clientWidth, height = inner.clientHeight;
      setView(old => old.width === width && old.height === height ? old : { width, height });
    };
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(inner);
    vv?.addEventListener('resize', measure);
    vv?.addEventListener('scroll', measure);
    window.addEventListener('resize', measure);
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      obs.disconnect();
      vv?.removeEventListener('resize', measure);
      vv?.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, []);

  function toggle() {
    drag.current = null;
    if (!maximized) setPreferred(normal);
    setMaximized(value => !value);
  }
  function start(e: PointerEvent<HTMLElement>, kind: Gesture) {
    if (maximized || e.button !== 0 || !e.isPrimary || drag.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, kind, start: normal, x: e.clientX, y: e.clientY };
    e.preventDefault();
  }
  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || maximized) return;
    setPreferred(adjust(d.kind, d.start, Math.round(e.clientX - d.x), Math.round(e.clientY - d.y), view));
  }
  function finish(e: PointerEvent<HTMLElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null;
  }
  function keys(e: KeyboardEvent<HTMLElement>, kind: Gesture) {
    if (maximized || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 40 : 8;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step,0], ArrowRight: [step,0], ArrowUp: [0,-step], ArrowDown: [0,step] };
    const d = delta[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); setPreferred(adjust(kind, normal, ...d, view)); }
  }
  const handle = (kind: Gesture) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => start(e, kind),
    onPointerMove: move,
    onPointerUp: (e: PointerEvent<HTMLElement>) => { move(e); finish(e); },
    onPointerCancel: finish, onLostPointerCapture: finish,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => keys(e, kind),
  });
  return <div ref={stage} className={styles.stage}><div ref={area} className={styles.area}>
    <section role="dialog" className={styles.dialog} aria-labelledby="lotek-terminal-title" data-lotek-terminal-dialog=""
      data-maximized={maximized ? '' : undefined} style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
      <header className={styles.header}>
        <div className={styles.title} data-window-drag="" tabIndex={maximized ? -1 : 0} role="group" aria-label="Window title. Move with arrow keys."
          title="Drag or use arrow keys to move; double-click to maximize or restore" onDoubleClick={toggle} {...handle('move')}>
          <h2 id="lotek-terminal-title">System Terminal</h2><p>Private to you. Closing this window leaves shells running.</p>
        </div>
        <button type="button" aria-label={maximized ? 'Restore terminal' : 'Maximize terminal'} title={maximized ? 'Restore' : 'Maximize'} onClick={toggle}>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5">
            {maximized ? <><path d="M7 6V3h10v10h-3"/><rect x="3" y="7" width="10" height="10" rx=".6"/></> : <rect x="3.5" y="3.5" width="13" height="13" rx="1"/>}
          </svg>
        </button>
        <button type="button" aria-label="Close terminal" ref={closeButton} onClick={close} onKeyDown={e=>{if(e.key==='Escape')close();}}>Close</button>
      </header>
      <FittedBody>{children}</FittedBody>
      {!maximized && <div className={styles.gripBar}><div role="group" aria-label="Resize terminal with arrow keys" title="Drag or use arrow keys to resize" tabIndex={0}
        data-window-resize="" className={styles.grip} {...handle('resize')}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m3 13 10-10m-5 10 5-5"/></svg></div></div>}
    </section>
  </div></div>;
}

/** Ghostty's fit addon ignores another fit for 50 ms after a cell resize. Move the chrome
 * at pointer speed, but publish only the latest pane bounds in each 100 ms interval.
 * Reading the bounds at delivery (not at the first event) includes the last drag pixel.
 * Keep the pane mounted and let Webterm alone convert geometry into driver-only PTY IO.
 */
function FittedBody({ children }: { children: ReactNode }) {
  const boundary = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = boundary.current!, pane = content.current!;
    let timer: number | undefined;
    const fit = () => {
      timer = undefined;
      const width = box.clientWidth, height = box.clientHeight;
      if (width <= 0 || height <= 0) return; // Initial portal layout is not a terminal size.
      pane.style.width = `${width}px`;
      pane.style.height = `${height}px`;
    };
    fit();
    const observer = new ResizeObserver(() => {
      if (timer === undefined) timer = window.setTimeout(fit, 100);
    });
    observer.observe(box);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, []);
  return <div ref={boundary} className={styles.fitBoundary} data-terminal-fit-boundary="">
    <div ref={content} className={styles.body}>{children}</div>
  </div>;
}
