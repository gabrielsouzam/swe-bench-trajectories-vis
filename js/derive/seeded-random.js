export function seededShuffle(items, seed) {
  return d3.shuffler(d3.randomLcg(seed))(items.slice());
}

export function seededOffsets(ids, seed) {
  const random = d3.randomLcg(seed);
  return new Map(ids.map((id) => [id, random()]));
}
