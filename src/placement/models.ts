import rawB from './looks-b.json';
import type { LookConfig, LookPhoto } from '../types';
import { safeStorage } from '../utils/format';

/**
 * Two models wear the same looks. Each visit shows one of them, and the next
 * visit shows the other: the choice is kept for the whole visit (this tab),
 * and the last one used is remembered so the next visit flips.
 * A look photographed only on the first model stays on her.
 */
export type ModelId = 'a' | 'b';
export const MODELS: ModelId[] = ['a', 'b'];

/** Second model: her photo of each look, with her own face and piece positions. */
export type LookVariant = Pick<LookPhoto, 'image' | 'medium' | 'thumb' | 'blur' | 'width' | 'height' | 'face' | 'pieces'>;
export const modelB = rawB as Record<string, LookVariant>;

const VISIT_KEY = 'ai-model-visit';
const LAST_KEY = 'ai-model-last';
const valid = (v: unknown): v is ModelId => v === 'a' || v === 'b';

/** Model for this visit: the one already chosen in this tab, else the one not shown last time (the first model on a first visit). */
export function pickModel(session: Storage | null = safeStorage('session'), local: Storage | null = safeStorage('local')): ModelId {
  try {
    const here = session?.getItem(VISIT_KEY);
    if (valid(here)) return here;
    const last = local?.getItem(LAST_KEY);
    const next: ModelId = last === 'a' ? 'b' : 'a'; // a first visit starts with the first model
    session?.setItem(VISIT_KEY, next);
    local?.setItem(LAST_KEY, next);
    return next;
  } catch {
    return 'a';
  }
}

/** The look photos as worn by `model`. Pieces missing from her photo keep the first model's box. */
export function lookConfigFor(base: LookConfig, model: ModelId, variants: Record<string, LookVariant> = modelB): LookConfig {
  if (model === 'a') return base;
  const looks: Record<string, LookPhoto> = {};
  for (const [id, look] of Object.entries(base.looks)) {
    const v = variants[id];
    if (!v) { looks[id] = look; continue; }
    const mine = new Map(v.pieces.map((p) => [p.productId, p]));
    looks[id] = { ...look, ...v, pieces: look.pieces.map((p) => mine.get(p.productId) ?? p) };
  }
  return { ...base, looks };
}
