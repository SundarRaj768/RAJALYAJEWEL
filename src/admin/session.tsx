import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { getBackend } from '../api';
import type { Backend, StaffUser } from '../api';
import { can } from '../domain/rules';
import type { Capability } from '../domain/rules';

interface Session {
  api: Backend | null;
  user: StaffUser | null;
  ready: boolean;
  can: (cap: Capability) => boolean;
}
const Ctx = createContext<Session>({ api: null, user: null, ready: false, can: () => false });
export const useSession = () => useContext(Ctx);
/** Backend is guaranteed once the shell has rendered. */
export const useApi = () => useContext(Ctx).api!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ api: Backend | null; user: StaffUser | null; ready: boolean }>({ api: null, user: null, ready: false });
  useEffect(() => {
    let off = () => {};
    let alive = true;
    void getBackend().then(async (api) => {
      const user = await api.currentUser().catch(() => null);
      if (!alive) return;
      setState({ api, user, ready: true });
      off = api.onAuthChange((u) => setState((s) => ({ ...s, user: u })));
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  const role = state.user?.is_active ? state.user.role : null;
  return <Ctx.Provider value={{ ...state, can: (cap) => can(role, cap) }}>{children}</Ctx.Provider>;
}

// ------------------------------------------------------------------ hash routes: #/admin/<section>/<id>
export interface Route { section: string; id?: string }
export function parseRoute(hash = window.location.hash): Route {
  const parts = hash.replace(/^#\/?admin\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { section: parts[0] || 'dashboard', id: parts[1] };
}
export const href = (section: string, id?: string) => `#/admin/${section}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const go = (section: string, id?: string) => {
  window.location.hash = href(section, id);
};
export function useRoute() {
  const [r, setR] = useState(parseRoute);
  useEffect(() => {
    const on = () => setR(parseRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
