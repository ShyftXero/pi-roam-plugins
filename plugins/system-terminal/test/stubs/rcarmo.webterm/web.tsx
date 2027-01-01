import { useLayoutEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@earendil-works/elanor-react';
import { defineFacet, Translations, type SessionId } from '@earendil-works/pi-roam/v1';
import { plugin } from '@earendil-works/pi-roam/v1/web';
import { CommandGroup, CommandItem, useOpenCommandMenu } from '@earendil-works/pi-roam/v1/web/commands';
import { SessionParts, sidePart } from '@earendil-works/pi-roam/v1/web/transcript';
const webterm=plugin('rcarmo.webterm');
const messages=webterm.messages({en:{title:'Ghostty fixture',places:'Start terminal at'}});
const Pane=webterm.sidePart<undefined>('pane');

function StubPane({session}: {session: SessionId}) {
  const ref = useRef<HTMLDivElement>(null);
  const openMenu = useOpenCommandMenu();
  const [started, setStarted] = useState(false);
  useLayoutEffect(() => {
    const pane = ref.current!;
    // Stop at the embed boundary: real Webterm translates these size changes into terminal fits.
    // Match the real renderer's 50ms guard to catch a lost trailing fit on a fast drag.
    let lastFit = -Infinity;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.width || !entry.contentRect.height || performance.now() - lastFit < 50) return;
      lastFit = performance.now();
      pane.dataset.fitWidth = String(entry.contentRect.width);
      pane.dataset.fitHeight = String(entry.contentRect.height);
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} data-test-ghostty={session} style={{ flex: '1 1 auto', minHeight: 0 }}>
    <IconButton data-test-new="" aria-label="New terminal"><svg aria-hidden="true" viewBox="0 0 16 16"><path fill="currentColor" d="M7 2h2v12H7zM2 7h12v2H2z"/></svg></IconButton>
    <IconButton data-test-share="" aria-label="Send to agent"><svg aria-hidden="true" viewBox="0 0 16 16"><path fill="currentColor" d="M2 2h12v10H6l-4 3z"/></svg></IconButton>
    {/* Webterm's start button: it picks the machine in Pi's command menu, a dialog on desktop and a drawer on phones. */}
    <Button density="compact" data-webterm-empty-open="" data-started={started ? '' : undefined} onClick={() => openMenu?.({ title: 'New terminal',
      page: <CommandGroup title={messages.message('places')}><CommandItem title="Fixture machine" onPick={() => setStarted(true)}/></CommandGroup> })}>New…</Button>
  </div>;
}

export default defineFacet((_host,self)=>{ self.contribute(Translations,messages.translations); self.contribute(SessionParts,[sidePart({
  token:Pane,title:messages.message('title'),icon:()=>null,route:{parse:()=>({value:undefined,inner:[]}),format:()=>[]},component:StubPane,
})]); });
