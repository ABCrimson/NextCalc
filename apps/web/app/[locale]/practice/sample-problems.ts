/**
 * Uniform random sample of `count` items (all of them when the pool is
 * smaller), in random order, by a partial Fisher-Yates shuffle of a copy of
 * the pool: each of the pool's ordered `count`-subsets is equally likely.
 * `random` returns a float in [0, 1), as Math.random does.
 */
export function sampleWithoutReplacement<T>(
  pool: ReadonlyArray<T>,
  count: number,
  random: () => number = Math.random,
): T[] {
  const items = [...pool];
  const size = Math.min(Math.max(0, Math.floor(count)), items.length);
  // The last slot of a full shuffle has one candidate left, so it takes no draw
  for (let i = 0; i < Math.min(size, items.length - 1); i++) {
    const j = i + Math.floor(random() * (items.length - i));
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items.slice(0, size);
}
