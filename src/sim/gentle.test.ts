import { it } from 'vitest';
import { proveCrossable } from './crossability.js';

it('gentle traffic stays crossable too (50 seeds, rows 0–400)', () => {
  proveCrossable(9001, 9050, true);
});
