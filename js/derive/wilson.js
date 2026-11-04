const Z_95 = 1.959964;

/**
 * Wilson score interval without continuity correction. Returns null when n is 0.
 * 182 of 231 gives { lower: 0.7307, upper: 0.8357 }.
 */
export function wilsonInterval(successes, n, z = Z_95) {
  if (n === 0) {
    return null;
  }
  const rate = successes / n;
  const zSquared = z * z;
  const denominator = 1 + zSquared / n;
  const center = (rate + zSquared / (2 * n)) / denominator;
  const halfWidth = (z * Math.sqrt(rate * (1 - rate) / n + zSquared / (4 * n * n))) / denominator;
  // float noise leaves 10/10 at 0.9999999999999999; the exact bound keeps "upper > rate" false at 100%
  return {
    lower: successes === 0 ? 0 : center - halfWidth,
    upper: successes === n ? 1 : center + halfWidth
  };
}
