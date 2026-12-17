/** ₹1,18,150 style amounts (Indian grouping) from paise. */
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const rupeesText = (minor: number) => inr.format(minor / 100);
