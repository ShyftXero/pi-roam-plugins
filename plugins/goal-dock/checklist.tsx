import { useId, useState } from 'react';
import type { SessionId } from '@earendil-works/pi-roam/v1';
import { ErrorLine, plugin, useAction, useHeld } from '@earendil-works/pi-roam/v1/web';
import type { ConversationKey } from '@earendil-works/pi-roam/v1/harness';
import { useSessionSide } from '@earendil-works/pi-roam/v1/web/transcript';
import { SessionPlan } from './plan-wire.ts';
import styles from './dock.module.css';
const READ=['plan'] as const;
const PlanPane = plugin('rcarmo.plan').sidePart<ConversationKey | undefined>('pane');

export function GoalChecklist({session}:{session:SessionId}) {
  const read=useHeld(SessionPlan,{session},READ);
  const action=useAction(read.kind==='ready'?read.held:undefined);
  const side=useSessionSide();
  const [text,setText]=useState('');
  const id=useId();
  if(read.kind!=='ready')return <p className={styles.note}>Checklist {read.kind==='loading'?'loading…':'unavailable.'}</p>;
  const {plan}=read.held.data;
  const writer=read.held.can.send;
  const items=plan.adopted?plan.plan:[];
  const done=items.filter(item=>item.status==='completed').length;
  return <section className={styles.checklist} aria-labelledby={id}>
    <div className={styles.listHead}><h3 id={id}>Completion checklist</h3>{items.length>0&&<span>{done} / {items.length}</span>}</div>
    <p className={styles.note}>Check only verified criteria. Completing all linked Plan steps can stop this goal.</p>
    {items.length===0?<p className={styles.note}>No criteria on the checklist yet.</p>:<ul>
      {items.slice(0,8).map((item,index)=><li key={`${plan.revision}:${index}`}>
        <label><input type="checkbox" checked={item.status==='completed'} disabled={!writer||action.pending} onChange={e=>{
          const status=e.currentTarget.checked?'completed':'pending';
          if(writer)void action.run(async ctx=>{const result=await writer.toggle({index,status,expectedRevision:plan.revision},ctx);if(!result.ok)throw Error(result.error);});
        }}/><span>{item.step}</span></label>
        {writer&&<button type="button" disabled={action.pending} aria-label={`Remove criterion ${index+1}`} onClick={()=>void action.run(async ctx=>{
          const result=await writer.patch({patches:[{operation:'remove',index:index+1}],expectedRevision:plan.revision},ctx);
          if(!result.ok)throw Error(result.error);
        })}>Remove</button>}
      </li>)}
    </ul>}
    {items.length>8&&<p className={styles.note}>Showing 8 of {items.length}. Open Plan for the full list.</p>}
    {writer&&<div className={styles.add}>
      <input type="text" aria-label="New completion criterion" maxLength={800} value={text} placeholder="Add a verifiable criterion…" onChange={e=>setText(e.target.value)}/>
      <button type="button" disabled={!text.trim()||action.pending} onClick={()=>void action.run(async ctx=>{
        const step=text.trim();
        const result=plan.adopted?
          await writer.patch({patches:[{operation:'add',position:'end',step,status:'pending'}],expectedRevision:plan.revision},ctx):
          await writer.update({plan:[{step,status:'pending'}],expectedRevision:plan.revision},ctx);
        if(!result.ok)throw Error(result.error);
        setText('');
      })}>Add</button>
    </div>}
    {side&&<button type="button" className={styles.details} onClick={()=>side.open(PlanPane)}>Open full Plan</button>}
    <ErrorLine text={action.error}/>
  </section>;
}
