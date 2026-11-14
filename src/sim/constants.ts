// Every number the rules hang on, in one place, in tiles and seconds. A tile is one column
// wide and one row deep; the mat is COLS columns, x ∈ [0, COLS], column c centred at c + 0.5.

export const COLS = 9;
/** The simulation steps at a fixed 60 Hz; rendering interpolates (§12). */
export const DT = 1 / 60;

/** §7a: a hop takes 140 ms. Progress per tick; lands on the 9th tick. */
export const HOP_SECONDS = 0.14;
export const HOP_RATE = DT / HOP_SECONDS;

/** Half-width of the hedgehog's hit box. */
export const HOG_HALF = 0.3;
/** §7a: hit boxes are ~12% smaller than the toys look, never larger. */
export const HIT_SHRINK = 0.12;
/** How far past a log's painted end a landing still counts as on it — kid-side slack. */
export const LAND_SLACK = 0.15;

/** The camera shows this much approach beyond each side of the mat (§7a). */
export const APPROACH = 1.5;
/** Everything left of this is behind the toy-box wall; loops wrap out here, unseen. */
export const WALL_LEFT = -11;
export const WALL_RIGHT = COLS + 11;

/** §7a: no hop more than this many rows behind your furthest. */
export const BACK_LIMIT = 4;

/** §8 timings. */
export const FREEZE_SECONDS = 0.2;
export const BONK_SECONDS = 1.3;
export const SPLASH_SECONDS = 1.6;
export const GRACE_SECONDS = 1.2;
/** §7a: a log at the mat's edge windmills the hedgehog this long before the plop. */
export const WINDMILL_SECONDS = 0.4;

/** §8: three curl-ups, and every 10 berries return one. */
export const MAX_CURLS = 3;
export const BERRIES_PER_CURL = 10;

/** §D: gentle traffic runs lanes at 70%. */
export const GENTLE_MUL = 0.7;
/** §8: a second oops in one band slows that band 15% until you are past it. */
export const BAND_SLOW_MUL = 0.85;

/** §4: every 25 rows a picnic blanket. */
export const BLANKET_EVERY = 25;

/**
 * §7a: a train is announced at least 1.6 s ahead. This is in row-time, so at normal speed it
 * is 1.7 s, and under gentle traffic (lanes at 70%) it is 1.7 / 0.7 = 2.43 s — the §D
 * "train warnings 1.5× longer" (2.4 s) falls out of the same clock.
 */
export const TRAIN_WARN = 1.7;
/** §3: the first train, at row 17, rings for two full seconds. */
export const OPENING_TRAIN_WARN = 2.0;

/**
 * §12: a ring of row slots, recycled from behind the backwards limit to the front. 40 rather
 * than 32 because a tall phone in portrait sees about 24 rows before the fog closes in.
 */
export const RING = 40;
export const ROWS_BEHIND = 8;
export const ROWS_AHEAD = 31;

/** §A: the six looks and the blanket each unlocks on. */
export const LOOK_ROWS = [25, 50, 100, 150, 200, 300] as const;
