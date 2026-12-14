// Spaced repetition: when to show each card again. A simple SM-2, as in Anki.
//
// Each card has a state { due, ivl, ease, reps, lapses }:
//   due     when it is next shown (ms since 1970)
//   ivl     days until then once it has graduated; 0 while it is still being learned
//   ease    how fast its intervals grow: 2.5 to start, never below 1.3
//   reps    how many times it has been graded
//   lapses  how many times it was forgotten after graduating
//
// Grades: 1 Again, 2 Hard, 3 Good, 4 Easy.
//  - A new or forgotten card is "learning": Again brings it back in a minute,
//    Hard in six, Good graduates it to tomorrow, Easy to four days.
//  - A graduated card's interval grows by its ease on Good (a little less on Hard,
//    more on Easy). Again sends it back to learning and lowers its ease.
//  - Graduated cards are due from the start of their day, so a day's reviews can
//    be done at any time that day.

export const MIN = 60_000;
export const DAY = 86_400_000;
export const AGAIN = 1;
export const HARD = 2;
export const GOOD = 3;
export const EASY = 4;
/** A card due again within this comes back in the same session. */
export const SOON = 20 * MIN;
const MAX_IVL = 3650;

/** Midnight, local time, `days` days after the day of `t` (safe across summer-time changes). */
export function dayStart(t, days = 0) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

const num = (v, min, max, fallback) => (Number.isFinite(v) && v >= min && v <= max ? v : fallback);

/** A state read back from storage, made safe; null for a card never seen. */
export function cleanState(s) {
  if (!s || typeof s !== 'object' || !Number.isFinite(s.due)) return null;
  return {
    due: s.due,
    ivl: Math.round(num(s.ivl, 0, MAX_IVL, 0)),
    ease: num(s.ease, 1.3, 5, 2.5),
    reps: Math.round(num(s.reps, 0, 1e6, 0)),
    lapses: Math.round(num(s.lapses, 0, 1e6, 0)),
    // When it was last graded, for syncing between devices (see merge.js).
    ...(Number.isFinite(s.at) && s.at > 0 ? { at: s.at } : {}),
  };
}

/** Spread longer intervals by about ±5%, so cards learned together don't all fall due together. */
const fuzz = (ivl, rng) => (ivl < 3 ? ivl : ivl + Math.round((rng() - 0.5) * 2 * Math.max(1, ivl * 0.05)));

/** The card's next state after a grade. */
export function schedule(state, grade, now = Date.now(), rng = Math.random) {
  const s = cleanState(state);
  let ease = s?.ease ?? 2.5;
  let ivl = s?.ivl ?? 0;
  const reps = (s?.reps ?? 0) + 1;
  let lapses = s?.lapses ?? 0;
  const learning = (due) => ({ due, ivl: 0, ease, reps, lapses });

  if (ivl < 1) {
    if (grade === AGAIN) return learning(now + MIN);
    if (grade === HARD) return learning(now + 6 * MIN);
    ivl = grade === EASY ? 4 : 1;
  } else {
    if (grade === AGAIN) {
      ease = Math.max(1.3, ease - 0.2);
      lapses++;
      return learning(now + MIN);
    }
    // Reviewed late and still known: the card deserves some credit for the extra days.
    const late = Math.max(0, Math.floor((dayStart(now) - s.due) / DAY));
    // Each grade puts the card away for longer than the one before it.
    const prev = ivl;
    const hard = Math.max(prev + 1, Math.round((ivl + late / 4) * 1.2));
    const good = Math.max(hard + 1, Math.round((ivl + late / 2) * ease));
    const easy = Math.max(good + 1, Math.round((ivl + late) * ease * 1.3));
    if (grade === HARD) ease = Math.max(1.3, ease - 0.15);
    if (grade === EASY) ease += 0.15;
    ivl = Math.max(prev + 1, fuzz(grade === HARD ? hard : grade === GOOD ? good : easy, rng));
  }
  ivl = Math.min(ivl, MAX_IVL);
  return { due: dayStart(now, ivl), ivl, ease: Math.round(ease * 100) / 100, reps, lapses };
}

/** Due to be shown: still being learned, or its day has come. New cards (no state) are not "due". */
export function isDue(state, now = Date.now()) {
  const s = cleanState(state);
  return !!s && (s.ivl < 1 || s.due <= now);
}

/** "1 min", "6 min", "1 day", "12 days", "2.5 mo", "1.2 yr": how long a grade would put the card away. */
export function wait(next, now = Date.now()) {
  if (next.ivl < 1) {
    const m = Math.max(1, Math.round((next.due - now) / MIN));
    return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
  }
  const d = next.ivl;
  if (d < 30) return `${d} day${d === 1 ? '' : 's'}`;
  if (d < 365) return `${Math.round((d / 30) * 10) / 10} mo`;
  return `${Math.round((d / 365) * 10) / 10} yr`;
}

/** What each grade would do now, without the random spread: [Again, Hard, Good, Easy]. */
export const preview = (state, now = Date.now()) => [AGAIN, HARD, GOOD, EASY].map((g) => wait(schedule(state, g, now, () => 0.5), now));
