import { useEffect, useState } from 'react';
import { getBackend } from '../api';
import type { Invoice } from '../domain/invoice';
import { istDateTime } from '../domain/orders';
import { asset } from '../utils/format';
import { brand } from '../config/brand';

const inr = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (bp: number) => `${(bp / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
const PAY: Record<string, string> = { cod: 'Cash on delivery', upi_manual: 'UPI', razorpay: 'Online' };

/** Printable invoice, opened from the order's secret link. "Save as PDF" in the print dialog gives a file. */
export function InvoicePage({ token }: { token: string }) {
  const [inv, setInv] = useState<Invoice | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    getBackend().then((b) => b.getInvoice(token)).then((i) => live && setInv(i), () => live && setInv(null));
    return () => { live = false; };
  }, [token]);
  useEffect(() => {
    if (inv) document.title = `${inv.number.replace(/\//g, '-')} · ${inv.seller.legal_name}`;
  }, [inv]);

  if (inv === undefined) return <div className="p-10 text-center text-a-muted">Loading invoice…</div>;
  if (!inv) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="font-serif text-[26px]">No invoice yet</h1>
        <p className="mt-2 text-[14px] text-a-muted">The invoice appears here once the shop has issued it.</p>
        <a href={`#/order/${token}`} className="mt-5 inline-flex min-h-11 items-center rounded-full bg-a-accent px-6 text-[14px] text-a-accent-ink">Back to the order</a>
      </div>
    );
  }
  const gst = inv.kind === 'tax_invoice';
  const a = inv.buyer.address;
  const buyerAddr = [a.line1, a.line2, a.landmark, a.city, a.district, `${a.state} ${a.pincode}`].filter(Boolean).join(', ');
  return (
    <div className="invoice-root min-h-screen bg-[#f3f0ea] px-3 py-6 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-[820px] items-center justify-between gap-2 print:hidden">
        <a href={`#/order/${token}`} className="inline-flex min-h-11 items-center text-[14px] text-a-muted">← Order</a>
        <button type="button" onClick={() => window.print()} className="min-h-11 rounded-full bg-a-accent px-6 text-[14px] text-a-accent-ink">Print / Save PDF</button>
      </div>
      <article className="mx-auto max-w-[820px] rounded-2xl bg-white p-5 text-[13px] text-[#211A14] shadow-sm sm:p-9 print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-testid="invoice">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e6dccb] pb-5">
          <div className="flex items-start gap-3">
            <img src={asset(brand.logo)} alt="" className="h-12 w-12" />
            <div>
              <p className="font-serif text-[22px] leading-tight">{inv.seller.legal_name}</p>
              <p className="mt-1 max-w-[320px] whitespace-pre-line text-[12px] text-[#6b5d4f]">{inv.seller.address}</p>
              <p className="text-[12px] text-[#6b5d4f]">State: {inv.seller.state}</p>
              {inv.seller.gstin && <p className="text-[12px]">GSTIN: <b>{inv.seller.gstin}</b></p>}
            </div>
          </div>
          <div className="sm:text-right">
            <h1 className="text-[12px] font-semibold tracking-[0.25em] text-[#8a6d2f] uppercase">{gst ? 'Tax invoice' : 'Invoice'}</h1>
            <p className="mt-1 text-[16px] font-medium" data-testid="invoice-number">{inv.number}</p>
            <p className="text-[12px] text-[#6b5d4f]">Date: {istDateTime(inv.issued_at)}</p>
            <p className="text-[12px] text-[#6b5d4f]">Order: {inv.order_number}</p>
          </div>
        </header>

        <section className="grid gap-4 border-b border-[#e6dccb] py-4 sm:grid-cols-2">
          <div>
            <p className="text-[11px] tracking-[0.2em] text-[#8a6d2f] uppercase">Billed to</p>
            <p className="mt-1 font-medium">{inv.buyer.name}</p>
            <p className="text-[12px] text-[#6b5d4f]">{buyerAddr}</p>
            <p className="text-[12px] text-[#6b5d4f]">{inv.buyer.phone}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-[12px]">Place of supply: <b>{inv.place_of_supply}</b></p>
            <p className="text-[12px]">Payment: {PAY[inv.payment_method] ?? inv.payment_method}</p>
          </div>
        </section>

        <div className="overflow-x-auto py-4">
          <table className="w-full min-w-[560px] text-left text-[12.5px]">
            <thead className="text-[11px] tracking-wide text-[#6b5d4f] uppercase">
              <tr className="border-b border-[#e6dccb]">
                <th className="py-2 pr-2">Item</th>
                {gst && <th className="py-2 pr-2">HSN</th>}
                <th className="py-2 pr-2 text-right">Qty</th>
                <th className="py-2 pr-2 text-right">Rate</th>
                {inv.discount_minor > 0 && <th className="py-2 pr-2 text-right">Discount</th>}
                {gst && <th className="py-2 pr-2 text-right">Taxable</th>}
                {gst && <th className="py-2 pr-2 text-right">GST</th>}
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l, k) => (
                <tr key={k} className="border-b border-[#f0e9dd] align-top">
                  <td className="py-2 pr-2">{l.name}<span className="block text-[11px] text-[#8b7d6e]">{l.sku}</span></td>
                  {gst && <td className="py-2 pr-2">{l.hsn ?? '—'}</td>}
                  <td className="py-2 pr-2 text-right">{l.quantity}</td>
                  <td className="py-2 pr-2 text-right">{inr(l.unit_price_minor)}</td>
                  {inv.discount_minor > 0 && <td className="py-2 pr-2 text-right">{l.discount_minor ? `−${inr(l.discount_minor)}` : '—'}</td>}
                  {gst && <td className="py-2 pr-2 text-right">{inr(l.taxable_minor)}</td>}
                  {gst && <td className="py-2 pr-2 text-right">{pct(l.rate_bp)}<span className="block text-[11px] text-[#8b7d6e]">{inr(l.cgst_minor + l.sgst_minor + l.igst_minor)}</span></td>}
                  <td className="py-2 text-right">{inr(l.total_minor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="ml-auto grid max-w-[320px] gap-1 text-[13px]">
          <Row label="Items" value={inr(inv.subtotal_minor)} />
          {inv.discount_minor > 0 && <Row label={`Discount${inv.coupon_code ? ` (${inv.coupon_code})` : ''}`} value={`−${inr(inv.discount_minor)}`} />}
          {gst && <Row label="Taxable value" value={inr(inv.taxable_minor)} />}
          {gst && inv.intra_state && <Row label="CGST" value={inr(inv.cgst_minor)} />}
          {gst && inv.intra_state && <Row label="SGST" value={inr(inv.sgst_minor)} />}
          {gst && !inv.intra_state && <Row label="IGST" value={inr(inv.igst_minor)} />}
          <Row label="Delivery" value={inv.shipping_minor ? inr(inv.shipping_minor) : 'Free'} />
          <div className="mt-1 flex justify-between border-t border-[#e6dccb] pt-2 text-[15px] font-semibold" data-testid="invoice-total">
            <span>Total</span><span>{inr(inv.total_minor)}</span>
          </div>
          {gst && inv.tax_included && <p className="text-right text-[11px] text-[#8b7d6e]">Prices include GST</p>}
        </section>

        <footer className="mt-8 border-t border-[#e6dccb] pt-4 text-[11.5px] text-[#6b5d4f]">
          {!gst && <p>No GST has been charged on this invoice.</p>}
          {inv.note && <p className="mt-1 whitespace-pre-line">{inv.note}</p>}
          <p className="mt-1">This is a computer-generated invoice.</p>
        </footer>
      </article>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><span className="text-[#6b5d4f]">{label}</span><span>{value}</span></div>;
}
