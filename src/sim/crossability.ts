// Shared body of the crossability proof (§12): an all-seeing autoplayer — it waits for gaps,
// rides logs and finds pond routes by search — must clear rows 0–400 with zero oopses on
// every seed. That proves no band is uncrossable, so every oops is the kid's own, readable
// mistake. Test-only: nothing in the game imports this.
import { expect } from 'vitest';
import { World } from './world.js';
import { autoplay } from './autoplay.js';

export function proveCrossable(from: number, to: number, gentle = false): void {
  const failures: string[] = [];
  for (let seed = from; seed <= to; seed++) {
    const w = new World(seed, { gentle });
    const r = autoplay(w, 400);
    if (!r.ok || r.oopses > 0) {
      const at = r.stuckAt + 1;
      failures.push(`seed ${seed}: stuck at row ${r.stuckAt} (next: ${w.has(at) ? w.row(at).kind : '?'}), oopses ${r.oopses}`);
    }
  }
  expect(failures).toEqual([]);
}
