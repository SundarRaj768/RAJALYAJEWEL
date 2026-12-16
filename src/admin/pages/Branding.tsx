import { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { ApiError } from '../../api';
import type { BrandSettings } from '../../api';
import { PRESETS, isHex, resolveTheme } from '../../theme/presets';
import type { PresetId, ThemeTokens } from '../../theme/presets';
import { useApi, useSession } from '../session';
import { Button, Card, ErrorNote, PageHeader, Skeleton, TextInput, useLoad, useToast } from '../ui';

const IDS = Object.keys(PRESETS) as PresetId[];

export default function Branding() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const brand = useLoad(() => api.getBrand(), []);
  const [b, setB] = useState<BrandSettings | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (brand.data) setB(brand.data); }, [brand.data]);
  const tokens = useMemo(() => resolveTheme(b?.theme), [b?.theme]);
  const editable = can('settings.write');

  if (brand.error) return <ErrorNote message={brand.error} onRetry={brand.reload} />;
  if (!b) return <Skeleton className="h-96" />;
  const theme = b.theme;
  const setTheme = (patch: Partial<BrandSettings['theme']>) => setB({ ...b, theme: { ...theme, ...patch } });
  const custom = !!(theme.accent || theme.tint);
  const dirty = JSON.stringify(b) !== JSON.stringify(brand.data);

  async function save() {
    if (!b) return;
    setBusy(true);
    setErrors({});
    try {
      await api.saveBrand(b);
      toast('ok', 'Saved. The website now uses this look.');
      brand.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Branding & theme"
        sub="Choose the website's colours. Changes go live on save, with no redeploy. Text colours are adjusted automatically so they stay readable."
        actions={editable && <Button tone="primary" busy={busy} disabled={!dirty} onClick={save}>Save & publish</Button>}
      />
      {!editable && <p className="mb-4 rounded-2xl bg-a-accent-soft px-4 py-3 text-[13px]">Only the owner can change branding. You can preview the options.</p>}

      <div className="grid gap-4 xl:grid-cols-[1fr_440px]">
        <div className="space-y-4">
          <Card title="Colour presets">
            <ul className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Theme preset">
              {IDS.map((id) => {
                const t = PRESETS[id].tokens;
                const on = theme.preset === id && !custom;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={theme.preset === id}
                      data-testid={`preset-${id}`}
                      onClick={() => setB({ ...b, theme: { preset: id } })}
                      className={`relative w-full overflow-hidden rounded-2xl border p-3 text-left transition ${theme.preset === id ? 'border-a-accent ring-2 ring-a-accent/30' : 'border-a-border hover:border-a-accent/60'}`}
                    >
                      <span className="block h-16 rounded-xl" style={{ background: t.page }}>
                        <span className="flex h-full items-end gap-1.5 p-2">
                          {[t.gold, t.goldDark, t.soft, t.night2].map((c, i) => <span key={i} className="h-5 w-5 rounded-full border border-black/10" style={{ background: c }} />)}
                        </span>
                      </span>
                      <span className="mt-2 block text-[13.5px] font-medium">{PRESETS[id].label}</span>
                      <span className="block text-[12px] text-a-muted">{PRESETS[id].description}</span>
                      {on && <span className="absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-a-accent text-a-accent-ink"><Check size={14} /></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="Your own colours" actions={custom && <Button tone="ghost" icon={<RotateCcw size={14} />} onClick={() => setB({ ...b, theme: { preset: theme.preset } })}>Use preset colours</Button>}>
            <p className="mb-4 text-[13px] text-a-muted">Start from a preset, then pick an accent (buttons, prices, highlights) and a background tint (the soft colour mixed into white).</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <ColourField label="Accent colour" value={theme.accent ?? tokens.gold} onChange={(v) => setTheme({ accent: v })} />
              <ColourField label="Background tint" value={theme.tint ?? tokens.emeraldDeep} disabled={PRESETS[theme.preset].tokens.scheme === 'dark'} hint={PRESETS[theme.preset].tokens.scheme === 'dark' ? 'Tints apply to light presets' : undefined} onChange={(v) => setTheme({ tint: v })} />
            </div>
          </Card>

          <Card title="Business name">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="Name shown on the website" value={b.business_name} maxLength={80} error={errors.business_name} onChange={(e) => setB({ ...b, business_name: e.target.value })} />
              <TextInput label="Tagline" value={b.tagline} maxLength={160} onChange={(e) => setB({ ...b, tagline: e.target.value })} />
            </div>
            <p className="mt-3 text-[12px] text-a-muted">Logo upload arrives with the media library in Part B.</p>
          </Card>
        </div>

        <div className="xl:sticky xl:top-20 xl:self-start">
          <Card title="Live preview"><Preview t={tokens} name={b.business_name} tagline={b.tagline} /></Card>
        </div>
      </div>
    </>
  );
}

function ColourField({ label, value, onChange, disabled, hint }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; hint?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] font-medium text-a-muted">{label}</p>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} disabled={disabled} value={isHex(value) && value.length === 7 ? value : '#000000'} onChange={(e) => onChange(e.target.value)} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-a-border bg-transparent p-1 disabled:opacity-40" />
        <input className="a-input" aria-label={`${label} hex code`} disabled={disabled} value={text} onChange={(e) => { setText(e.target.value); if (isHex(e.target.value)) onChange(e.target.value); }} />
      </div>
      {hint && <p className="mt-1 text-[12px] text-a-muted">{hint}</p>}
    </div>
  );
}

/** A small mock of the site drawn with the chosen tokens. */
function Preview({ t, name, tagline }: { t: ThemeTokens; name: string; tagline: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-a-border text-[12px]" style={{ background: t.page, color: t.ink }} data-testid="theme-preview">
      <div className="flex items-center justify-between px-4 py-3" style={{ background: t.night, color: t.onNight }}>
        <span style={{ fontFamily: 'var(--font-serif)', fontSize: 18 }}>{name || 'Your store'}</span>
        <span className="flex gap-3 opacity-80"><span>Showroom</span><span>Collections</span><span>Bridal</span></span>
      </div>
      <div className="px-4 py-5">
        <p className="tracking-[0.25em] uppercase" style={{ color: t.goldDark, fontSize: 10 }}>Signature collection</p>
        <p style={{ fontFamily: 'var(--font-serif)', fontSize: 26, lineHeight: 1.1 }}>Pieces we are known for</p>
        <p className="mt-1 opacity-70">{tagline}</p>
        <div className="mt-4 grid grid-cols-[96px_1fr] gap-3">
          <div className="aspect-square rounded-xl" style={{ background: `linear-gradient(140deg, ${t.soft}, ${t.emeraldDeep})` }} />
          <div>
            <p style={{ fontFamily: 'var(--font-serif)', fontSize: 17 }}>Kamala Lakshmi Necklace</p>
            <p style={{ color: t.goldDark, fontSize: 15 }}>₹1,48,500</p>
            <span className="mt-2 inline-block rounded-full px-4 py-2" style={{ background: t.gold, color: t.ink }}>Add to Bag</span>
          </div>
        </div>
      </div>
      <div className="flex gap-2 px-4 py-3" style={{ background: t.night2, color: t.onNight }}>
        <span className="rounded-full border px-3 py-1" style={{ borderColor: t.goldLight, color: t.goldLight }}>Necklaces</span>
        <span className="rounded-full px-3 py-1" style={{ background: t.gold, color: t.ink }}>Earrings</span>
      </div>
    </div>
  );
}
