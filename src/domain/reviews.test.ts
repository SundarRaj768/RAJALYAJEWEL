import { describe, expect, it } from 'vitest';
import { authorName, summarise, validateReview } from './reviews';

describe('reviews', () => {
  it('checks what the customer wrote', () => {
    expect(validateReview({ rating: 5, title: '', body: 'Lovely finish, as shown.' })).toEqual({});
    expect(Object.keys(validateReview({ rating: 0, title: 'x'.repeat(81), body: 'short' }))).toEqual(['rating', 'title', 'body']);
    expect(validateReview({ rating: 4, title: '', body: 'Nice <b>piece</b> really' }).body).toBeTruthy();
  });
  it('summarises only what exists (no reviews means no stars)', () => {
    expect(summarise([])).toMatchObject({ average: 0, count: 0, histogram: [0, 0, 0, 0, 0] });
    const s = summarise([{ id: '1', rating: 5, title: '', body: 'a', author_name: 'A', created_at: '2026-12-01' }, { id: '2', rating: 4, title: '', body: 'b', author_name: 'B', created_at: '2026-12-05' }]);
    expect(s).toMatchObject({ average: 4.5, count: 2, histogram: [0, 0, 0, 1, 1] });
    expect(s.reviews[0].id).toBe('2');
  });
  it('shows a first name and initial', () => {
    expect(authorName('Priya Sundar')).toBe('Priya S.');
    expect(authorName('Ravi')).toBe('Ravi');
    expect(authorName('  ')).toBe('Verified buyer');
  });
});
