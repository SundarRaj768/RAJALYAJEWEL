/** Phase 4.7c: reviews from verified buyers, published only after approval. */
export type ReviewStatus = 'pending' | 'published' | 'rejected';
export interface PublicReview { id: string; rating: number; title: string; body: string; author_name: string; created_at: string }
export interface ReviewSummary { average: number; count: number; histogram: [number, number, number, number, number]; reviews: PublicReview[] }
export type ReviewState =
  | { state: 'sign_in' | 'not_bought' | 'can_write' }
  | { state: ReviewStatus; review: { rating: number; title: string; body: string; reject_reason: string } };
export interface ReviewInput { rating: number; title: string; body: string; /** one-time bot-check pass (live site only) */ human?: string | null }
export interface AdminReview extends PublicReview { product_id: string; product_name: string; status: ReviewStatus; reject_reason: string; order_number: string }

export function validateReview(r: ReviewInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5) e.rating = 'Choose 1 to 5 stars';
  if (r.title.length > 80 || /[<>]/.test(r.title)) e.title = 'Keep the title under 80 characters, without < or >';
  const b = r.body.trim();
  if (b.length < 10) e.body = 'Write at least 10 characters';
  else if (b.length > 1000) e.body = 'Keep it under 1000 characters';
  else if (/[<>]/.test(b)) e.body = 'Remove < and > characters';
  return e;
}

export function summarise(reviews: PublicReview[]): ReviewSummary {
  const histogram: ReviewSummary['histogram'] = [0, 0, 0, 0, 0];
  for (const r of reviews) histogram[r.rating - 1]++;
  const count = reviews.length;
  const average = count ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : 0;
  return { average, count, histogram, reviews: [...reviews].sort((a, b) => b.created_at.localeCompare(a.created_at)) };
}

/** "Priya S." from a full name; never an email. */
export function authorName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Verified buyer';
  return (parts.length > 1 ? `${parts[0]} ${parts[1][0].toUpperCase()}.` : parts[0]).slice(0, 40);
}
