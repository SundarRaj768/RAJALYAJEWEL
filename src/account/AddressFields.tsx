import { INDIAN_STATES } from '../api/customer';
import type { AddressInput } from '../api/customer';
import { Select, TextInput } from '../admin/ui';

export const blankAddress: AddressInput = { label: 'Home', full_name: '', phone: '', line1: '', line2: '', landmark: '', city: '', district: '', state: 'Tamil Nadu', pincode: '' };

/** Indian delivery address fields, shared by the account and checkout. */
export function AddressFields({ value: f, errors, onChange: set, showLabel = true }: {
  value: AddressInput;
  errors: Record<string, string>;
  onChange: (p: Partial<AddressInput>) => void;
  showLabel?: boolean;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {showLabel && <TextInput label="Label" value={f.label} maxLength={30} hint="e.g. Home, Office" onChange={(e) => set({ label: e.target.value })} />}
      <TextInput label="Full name" autoComplete="name" value={f.full_name} error={errors.full_name} onChange={(e) => set({ full_name: e.target.value })} />
      <TextInput label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={f.phone} error={errors.phone} onChange={(e) => set({ phone: e.target.value })} />
      <TextInput label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={f.pincode} error={errors.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, '') })} />
      <div className="md:col-span-2"><TextInput label="Address line 1" autoComplete="address-line1" hint="House / flat number, street" value={f.line1} error={errors.line1} onChange={(e) => set({ line1: e.target.value })} /></div>
      <div className="md:col-span-2"><TextInput label="Address line 2 (optional)" autoComplete="address-line2" value={f.line2} onChange={(e) => set({ line2: e.target.value })} /></div>
      <TextInput label="Landmark (optional)" value={f.landmark} onChange={(e) => set({ landmark: e.target.value })} />
      <TextInput label="City / town" autoComplete="address-level2" value={f.city} error={errors.city} onChange={(e) => set({ city: e.target.value })} />
      <TextInput label="District (optional)" value={f.district} onChange={(e) => set({ district: e.target.value })} />
      <Select label="State" autoComplete="address-level1" value={f.state} error={errors.state} onChange={(e) => set({ state: e.target.value })}>
        {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
      </Select>
      <TextInput label="Country" value="India" disabled />
    </div>
  );
}
