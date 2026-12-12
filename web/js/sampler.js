// Temperature and random choice, ported from Chess Ladder's sampler.js.
// Pure: the random source is passed in.

// Raises each probability to the power 1/T and rescales them to add up to 1.
// T = 1 changes nothing. A higher T flattens the odds, so weaker moves are
// played more often. A lower T sharpens them.
export function applyTemperature(probabilities, temperature) {
  if (!(temperature > 0)) throw new RangeError("Temperature must be above zero.");
  const max = Math.max(...probabilities);
  if (!(max > 0)) throw new RangeError("At least one probability must be above zero.");
  const weights = probabilities.map((p) => (p > 0 ? (p / max) ** (1 / temperature) : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}

// Picks an index with the given odds. random() returns 0 up to, but not including, 1.
export function pickIndex(probabilities, random) {
  const total = probabilities.reduce((a, b) => a + b, 0);
  let remaining = random() * total;
  let last = -1;
  for (let i = 0; i < probabilities.length; i++) {
    if (!(probabilities[i] > 0)) continue;
    last = i;
    remaining -= probabilities[i];
    if (remaining < 0) return i;
  }
  if (last < 0) throw new RangeError("At least one probability must be above zero.");
  return last;
}
