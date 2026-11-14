// Crossability (§12), shard 3 of 5: seeds 201–300. Sharded so Vitest runs them in parallel.
import { it } from 'vitest';
import { proveCrossable } from './crossability.js';

it('an all-seeing autoplayer clears rows 0–400 with zero oopses (seeds 201–300)', () => {
  proveCrossable(201, 300);
});
