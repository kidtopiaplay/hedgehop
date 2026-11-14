// Crossability (§12), shard 4 of 5: seeds 301–400. Sharded so Vitest runs them in parallel.
import { it } from 'vitest';
import { proveCrossable } from './crossability.js';

it('an all-seeing autoplayer clears rows 0–400 with zero oopses (seeds 301–400)', () => {
  proveCrossable(301, 400);
});
