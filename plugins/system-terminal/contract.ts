import { bool, method, obj, Server, SessionId } from '@earendil-works/pi-roam/v1';
import { terminalPlugin } from './plugin.ts';
export const SystemTerminal = terminalPlugin.remote('owner-terminal', {
  version: 1, params: {}, admission: obj({}), hostAddress: () => Server(), state: {},
  // `created` is true only on the open that first makes the private backing session, so the page hides it once.
  methods: { open: method(obj({}), obj({ session: SessionId, created: bool() })) },
});
