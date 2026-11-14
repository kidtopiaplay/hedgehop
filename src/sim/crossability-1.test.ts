// Crossability (§12), shard 1 of 5: seeds 1–100. Sharded so Vitest runs them in parallel.
import { it } from 'vitest';
import { proveCrossable } from './crossability.js';

it('an all-seeing autoplayer clears rows 0–400 with zero oopses (seeds 1–100)', () => {
  proveCrossable(1, 100);
});
