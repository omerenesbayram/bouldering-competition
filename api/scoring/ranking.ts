// Turning a sorted list into ranks, shared by every round type.

// Gives every item a rank, using "standard competition ranking": items that compare as equal
// share a rank, and the next rank skips the shared places. Scores 90, 80, 80, 70 get ranks
// 1, 2, 2, 4 - the climber in fourth place is fourth, not third.
//
// `compare(a, b)` must return a negative number if `a` ranks better than `b`, a positive number
// if worse, and 0 if they are tied (the same convention as Array.prototype.sort).
//
// `<T>` means "works for any kind of item": the open round and the semi/final pass different
// row types, and each gets back its own type with a `rank` added.
export function assignRanks<T>(items: T[], compare: (a: T, b: T) => number): (T & { rank: number })[] {
  // Copy before sorting: sort() changes the array it is called on.
  const sorted = [...items].sort(compare);

  const ranked: (T & { rank: number })[] = [];
  for (let index = 0; index < sorted.length; index++) {
    const item = sorted[index];
    let rank = index + 1;
    // Tied with the item before it? Then share that item's rank.
    if (index > 0 && compare(sorted[index - 1], item) === 0) {
      rank = ranked[index - 1].rank;
    }
    ranked.push({ ...item, rank });
  }
  return ranked;
}

// Does a climber with this rank go on to the next round? Everyone whose rank is within the
// number of places does - so if two climbers share the last place, both advance (decision 4).
// `advanceCount` is null for the last round, where nobody advances.
export function advances(rank: number, advanceCount: number | null): boolean {
  if (advanceCount === null) {
    return false;
  }
  return rank <= advanceCount;
}
