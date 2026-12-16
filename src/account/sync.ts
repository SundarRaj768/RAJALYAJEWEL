/**
 * Keeps a signed-in customer's wishlist and saved looks in their account.
 * Guests keep both in this browser; on sign-in the browser's lists are merged
 * into the account (nothing is lost), and later changes are saved as they happen.
 */
import { create } from 'zustand';
import { getCustomerApi } from '../api/customer';
import type { Customer, RemoteLook } from '../api/customer';
import { idsReady, siteIdOf, uuidOf } from '../data/live';
import { useLook } from '../state/lookStore';
import type { Look, SavedLook } from '../types';
import { safeStorage } from '../utils/format';

export const FAV_KEY = 'ai-favourites-v1';
export const FAV_EVENT = 'ai-favourites-sync';

/** sync: 'saving' while this browser's lists are merged into the account, 'error' if that failed. */
export const useCustomer = create<{ customer: Customer | null; ready: boolean; sync: 'idle' | 'saving' | 'saved' | 'error' }>(() => ({ customer: null, ready: false, sync: 'idle' }));

const readFavs = (): string[] => {
  try {
    const v = JSON.parse(safeStorage('local')?.getItem(FAV_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
function writeFavs(ids: string[]) {
  safeStorage('local')?.setItem(FAV_KEY, JSON.stringify(ids));
  window.dispatchEvent(new CustomEvent(FAV_EVENT, { detail: ids }));
}
const toRemote = (l: SavedLook): RemoteLook => ({
  client_id: l.id,
  name: l.name,
  items: Object.entries(l.look).flatMap(([slot, id]) => (id && uuidOf(id) ? [{ slot, product_id: uuidOf(id)! }] : [])),
});
const fromRemote = (r: RemoteLook): SavedLook => ({
  id: r.client_id,
  name: r.name,
  look: Object.fromEntries(r.items.flatMap((i) => (siteIdOf(i.product_id) ? [[i.slot, siteIdOf(i.product_id)!]] : []))) as Look,
  createdAt: Date.now(),
});

let started = false;
let applyingRemote = false;

/** Merges this browser's lists into the account right after sign-in. */
function mergeOnSignIn() {
  useCustomer.setState({ sync: 'saving' });
  return merge().then(
    () => useCustomer.setState({ sync: useCustomer.getState().customer ? 'saved' : 'idle' }),
    () => useCustomer.setState({ sync: useCustomer.getState().customer ? 'error' : 'idle' }),
  );
}
async function merge() {
  const api = await getCustomerApi();
  await idsReady;
  // wishlist: union of the account's and this browser's
  const remote = (await api.getWishlist()).map((u) => siteIdOf(u)).filter((x): x is string => !!x);
  const merged = [...new Set([...readFavs(), ...remote])];
  await api.syncWishlist(merged.map((id) => uuidOf(id)).filter((x): x is string => !!x));
  writeFavs(merged);
  // looks: push local ones the account lacks, pull account ones this browser lacks
  const local = useLook.getState().saved;
  const remoteLooks = await api.listLooks();
  const have = new Set(remoteLooks.map((r) => r.client_id));
  for (const l of local) if (!have.has(l.id)) await api.saveLook(toRemote(l));
  const missing = remoteLooks.filter((r) => !local.some((l) => l.id === r.client_id)).map(fromRemote).filter((l) => Object.keys(l.look).length);
  if (missing.length) {
    applyingRemote = true;
    useLook.setState((s) => ({ saved: [...s.saved, ...missing].slice(0, 30) }));
    applyingRemote = false;
  }
}

/** Call once per page. Safe to call again. */
export function startCustomerSync() {
  if (started) return;
  started = true;
  void getCustomerApi().then(async (api) => {
    const first = await api.current().catch(() => null);
    useCustomer.setState({ customer: first, ready: true });
    if (first) void mergeOnSignIn();
    api.onChange((c) => {
      const was = useCustomer.getState().customer;
      useCustomer.setState({ customer: c, ready: true, ...(c ? {} : { sync: 'idle' as const }) });
      if (c && !was) void mergeOnSignIn();
    });
  });
  // later look changes while signed in
  let prev = useLook.getState().saved;
  useLook.subscribe((s) => {
    if (s.saved === prev) return;
    const before = prev;
    prev = s.saved;
    if (applyingRemote || !useCustomer.getState().customer) return;
    void getCustomerApi().then((api) => {
      for (const l of s.saved) {
        const old = before.find((x) => x.id === l.id);
        if (!old || old.name !== l.name) void api.saveLook(toRemote(l)).catch(() => {});
      }
      for (const old of before) if (!s.saved.some((x) => x.id === old.id)) void api.deleteLook(old.id).catch(() => {});
    });
  });
}

/** The shop's wishlist changed: save it to the account when signed in. */
export function pushWishlist(ids: string[]) {
  if (!useCustomer.getState().customer) return;
  void getCustomerApi().then((api) => api.syncWishlist(ids.map((id) => uuidOf(id)).filter((x): x is string => !!x))).catch(() => {});
}
