// Crossability (§12), shard 5 of 5: seeds 401–500. Sharded so Vitest runs them in parallel.
import { it } from 'vitest';
import { proveCrossable } from './crossability.js';

it('an all-seeing autoplayer clears rows 0–400 with zero oopses (seeds 401–500)', () => {
  proveCrossable(401, 500);
});
