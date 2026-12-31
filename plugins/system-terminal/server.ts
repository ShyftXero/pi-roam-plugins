import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { callerKeyOf, checkValue, defineFacet, forbidden, SessionId, sessionOf } from '@earendil-works/pi-roam/v1';
import { admitOwner, makeWorkspace, OwnerAccess, ServerRuntime, Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { SystemTerminal } from './contract.ts';

export default defineFacet(host => {
  const pending = new Map<string,Promise<{ session: SessionId; created: boolean }>>();
  host.serve(SystemTerminal, (_params, _principal, _admitted, self) => {
    const runtime = self.registry(ServerRuntime);
    return {
      open: async (_args, ctx) => {
        const caller = ctx.principal;
        if (caller?.kind !== 'person' || !(await ctx.get(OwnerAccess,{callerKey:callerKeyOf(caller)})).owner.value) {
          throw forbidden('Only the Pi owner can open System Terminal.');
        }
        const person = caller.person;
        if (!/^[a-f0-9-]{36}$/.test(person)) throw forbidden('Invalid terminal owner.');
        let running = pending.get(person);
        if (!running) {
          running = (async () => {
            const dir = join(runtime.value.dataDir,'lotek-systemterminal');
            await mkdir(dir,{recursive:true,mode:0o700});
            const file = join(dir,`${person}.json`);
            const state = await readFile(file,'utf8').catch((error: NodeJS.ErrnoException) => {
              if (error.code !== 'ENOENT') throw error;
              return undefined;
            });
            if (state !== undefined) {
              const saved: unknown = JSON.parse(state);
              if (checkValue(SessionId,saved) !== undefined) throw Error('Invalid System Terminal record.');
              return { session: saved as SessionId, created: false };
            }
            // Private backing scope for existing Webterm RBAC and PTYs. No model turn or shell is started here.
            const session = await runtime.value.host.root(async root => {
              const things = await root.get(Things,{});
              const workspace = await things.pi({},root);
              const made = await makeWorkspace(things,SessionWorkspace,{
                workspace,name:'System Terminal',input:{shared:false,location:null,model:null,nameFromFirstMessage:false},
                by:{kind:'person',person},
              },root);
              return sessionOf(made.workspace);
            },ctx);
            const temp = join(dir,`.new-${randomUUID()}`);
            try { await writeFile(temp,JSON.stringify(session),{flag:'wx',mode:0o600}); await rename(temp,file); }
            finally { await unlink(temp).catch(()=>{}); }
            return { session, created: true };
          })().finally(()=>{ pending.delete(person); });
          pending.set(person,running);
        }
        return await running;
      },
    };
  }, {admit:admitOwner});
});
