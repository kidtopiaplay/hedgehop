// Crossability (§12), shard 2 of 5: seeds 101–200. Sharded so Vitest runs them in parallel.
import { it } from 'vitest';
import { proveCrossable } from './crossability.js';

it('an all-seeing autoplayer clears rows 0–400 with zero oopses (seeds 101–200)', () => {
  proveCrossable(101, 200);
});
