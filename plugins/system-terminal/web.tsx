import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defineFacet, MyMarks, type SessionId } from '@earendil-works/pi-roam/v1';
import { createPortal, ErrorLine, pageHold, useAction, useHeld, useRegistry } from '@earendil-works/pi-roam/v1/web';
import { Hidden } from '@earendil-works/pi-roam/v1/coding';
import { useSessionAgent } from '@earendil-works/pi-roam/v1/web/sessions';
import { SessionParts } from '@earendil-works/pi-roam/v1/web/transcript';
import { SystemTerminal } from './contract.ts';
import { TerminalWindow } from './terminal-window.tsx';
import styles from './terminal.module.css';
const FOOT = '[data-coding-rail-foot]';
const READ = [] as const;
const MAIN = ['main'] as const;
export default defineFacet((_host,self) => pageHold(self,TerminalButton));

function TerminalButton() {
  const hold = useHeld(SystemTerminal,{},READ);
  const allowed = hold.kind === 'ready';
  const action = useAction(allowed ? hold.held : undefined);
  const [mounts,setMounts] = useState<HTMLElement[]>([]);
  const [shown,setShown] = useState(false);
  const [session,setSession] = useState<SessionId>();
  const [created,setCreated] = useState(false);
  const launch = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(()=>{
    if (!allowed) return;
    const mounts = new Map<HTMLElement,HTMLElement>();
    let prev: HTMLElement[]=[];
    const sync = () => {
      const footers = new Set(document.querySelectorAll<HTMLElement>(FOOT));
      for (const [foot,box] of mounts) if (!footers.has(foot)) { box.remove(); mounts.delete(foot); }
      for (const foot of footers) {
        const parent = foot.parentElement;
        if (!parent) continue;
        const rail = foot.closest('[data-coding-sidebar]');
        const collapsed = rail?.hasAttribute('data-collapsed') ?? false;
        const meters = parent.querySelector<HTMLElement>(':scope > [data-rcarmo-rail-dock] > [data-rcarmo-rail-slot="powertoys-meters"]');
        let box=mounts.get(foot);
        if (!box) { box=document.createElement('div'); box.dataset.lotekSystemTerminalSlot=''; mounts.set(foot,box); }
        box.className=collapsed ? styles.compact : styles.full;
        box.style.order=meters&&!collapsed?'19':'';
        const anchor=collapsed?foot.querySelector('[data-coding-things-switch], [data-coding-pi-settings]'):meters??foot;
        const target=collapsed?foot:(anchor?.parentElement??parent);
        if (box.parentElement!==target || (anchor?.parentElement===target && box.nextElementSibling!==anchor)) {
          if(anchor?.parentElement===target)anchor.before(box);else target.append(box);
        }
      }
      const next=[...mounts.values()];
      if(next.length!==prev.length||next.some((n,i)=>n!==prev[i])){prev=next;setMounts(next);}
    };
    const obs=new MutationObserver(sync);
    obs.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-collapsed','data-rcarmo-rail-slot']});sync();
    return ()=>{obs.disconnect();for(const n of mounts.values())n.remove();setMounts([]);};
  },[allowed]);
  if (!allowed) return null;
  const start = () => void action.run(async ctx=>{const result=await hold.held.plain.open({},ctx);setSession(result.session);setCreated(result.created);});
  return <>{mounts.map((node,i)=>createPortal(<button type="button" className={styles.trigger} title="System Terminal"
    aria-label="Open System Terminal" data-lotek-terminal-button="" onClick={e=>{launch.current=e.currentTarget;setShown(true);if(!session)start();}}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 10 3 2-3 2m6 0h4"/></svg><span>System Terminal</span>
  </button>,node,String(i)))}{session&&created&&<HideOnce session={session}/>}{shown&&<TerminalDialog session={session} error={action.error} pending={action.pending} retry={start} close={()=>{setShown(false);launch.current?.focus();}}/>}</>;
}

// Hide the private backing session from the coding sidebar the first time it is made (the person can Unhide it from the
// rail's Hidden section). Sets the owner's own `Hidden` mark once; `created` is true only on the open that made the
// session, so a later manual Unhide is never undone.
function HideOnce({session}:{session:SessionId}){
  const hold=useHeld(MyMarks,{},READ);
  const marks=hold.kind==='ready'?hold.held.plain:undefined;
  const action=useAction(marks);
  const done=useRef(false);
  useEffect(()=>{
    if(!marks||done.current||action.pending)return;
    done.current=true;
    void action.run((ctx)=>marks.set({workspace:session,row:session,mark:Hidden.name,value:true},ctx));
  },[marks,action,session]);
  return null;
}

function TerminalDialog({session,error,pending,retry,close}:{session?:SessionId;error?:string;pending:boolean;retry:()=>void;close:()=>void}){
  // Non-modal: Webterm's native machine picker is a separate Roam overlay.
  return createPortal(<TerminalWindow close={close}>
    {session?<Ghostty session={session}/>:<><p role="status">{pending?'Opening the terminal workspace…':'Terminal workspace not connected.'}</p>
      <ErrorLine text={error}/>{!pending&&<button type="button" onClick={retry}>Try again</button>}</>}
  </TerminalWindow>,document.body);
}

function Ghostty({session}:{session:SessionId}) {
  const hold=useSessionAgent(session,MAIN);
  const parts=useRegistry(SessionParts);
  const view=parts?.find(p=>p.slot==='side'&&p.part==='rcarmo.webterm.pane');
  const [piece,setPiece]=useState<readonly string[]>([]);
  const main=hold.kind==='ready'?hold.held.data.main:null;
  if(hold.kind==='unavailable'||hold.kind==='failed')return <p>The private terminal workspace is unavailable.</p>;
  if(!view||view.slot!=='side')return <p>Enable Webterm to use the persistent terminal.</p>;
  if(!main)return <p role="status">Connecting Ghostty…</p>;
  const Pane=view.component, Commands=view.commands;
  return <>
    {Commands&&<Commands session={session} conversation={main} side={{area:`sys-terminal:${session}`,open:(_tab:unknown,value?:unknown)=>setPiece(view.pieceOf(value))}}/>}
    <Pane session={session} conversation={main} piece={piece} onPiece={(next)=>setPiece(next)}/>
  </>;
}
