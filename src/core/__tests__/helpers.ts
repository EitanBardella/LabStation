import { expect } from 'vitest';

/** |actual − expected| ≤ rel · |expected| */
export function expectRel(actual: number, expected: number, rel: number): void {
  const err = Math.abs(actual - expected);
  const tol = rel * Math.abs(expected);
  expect(err, `actual ${actual} vs expected ${expected} (err rel ${err / Math.abs(expected)})`).toBeLessThanOrEqual(tol);
}
