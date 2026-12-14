import { describe, expect, it } from 'vitest';
import { AGAIN, DAY, EASY, GOOD, HARD, MIN, cleanState, dayStart, isDue, preview, schedule } from '../src/srs.js';

const now = new Date(2026, 11, 14, 15, 30).getTime(); // 14 Dec 2026, 15:30 local
const still = () => 0.5; // no random spread
const days = (s) => Math.round((s.due - dayStart(now)) / DAY);

describe('a new card', () => {
  it('comes back within the session on Again and Hard', () => {
    expect(schedule(null, AGAIN, now, still)).toMatchObject({ due: now + MIN, ivl: 0, reps: 1 });
    expect(schedule(null, HARD, now, still)).toMatchObject({ due: now + 6 * MIN, ivl: 0 });
  });
  it('graduates to tomorrow on Good and four days on Easy, due from the start of that day', () => {
    const good = schedule(null, GOOD, now, still);
    expect(good).toMatchObject({ ivl: 1, ease: 2.5, reps: 1, lapses: 0 });
    expect(good.due).toBe(new Date(2026, 11, 15).getTime());
    expect(days(schedule(null, EASY, now, still))).toBe(4);
  });
});

describe('a graduated card', () => {
  const card = { due: dayStart(now), ivl: 10, ease: 2.5, reps: 4, lapses: 0 };

  it('grows by its ease on Good, less on Hard, more on Easy', () => {
    expect(schedule(card, GOOD, now, still).ivl).toBe(25);
    const hard = schedule(card, HARD, now, still);
    expect(hard.ivl).toBe(12);
    expect(hard.ease).toBe(2.35);
    const easy = schedule(card, EASY, now, still);
    expect(easy.ivl).toBe(33);
    expect(easy.ease).toBe(2.65);
  });

  it('always puts the card away longer for Hard < Good < Easy, even on short intervals', () => {
    for (const ivl of [1, 2, 3, 5]) {
      const [h, g, e] = [HARD, GOOD, EASY].map((gr) => schedule({ ...card, ivl, ease: 1.3 }, gr, now, still).ivl);
      expect(h).toBeGreaterThan(ivl);
      expect(g).toBeGreaterThan(h);
      expect(e).toBeGreaterThan(g);
    }
    expect(preview({ due: dayStart(now), ivl: 1, ease: 2.5 }, now)).toEqual(['1 min', '2 days', '3 days', '4 days']);
  });

  it('goes back to learning on Again, with a lower ease and a lapse counted', () => {
    expect(schedule(card, AGAIN, now, still)).toMatchObject({ due: now + MIN, ivl: 0, ease: 2.3, lapses: 1, reps: 5 });
  });

  it('never lets ease fall below 1.3, and always moves at least a day further', () => {
    let s = { ...card, ease: 1.35 };
    for (let k = 0; k < 5; k++) s = schedule({ ...s, ivl: 1, due: dayStart(now) }, HARD, now, still);
    expect(s.ease).toBe(1.3);
    expect(s.ivl).toBeGreaterThanOrEqual(2);
  });

  it('gives some credit for days it waited past its due date', () => {
    const late = { ...card, due: dayStart(now) - 4 * DAY };
    expect(schedule(late, GOOD, now, still).ivl).toBe(30); // (10 + 4/2) × 2.5
  });

  it('spreads long intervals by about 5%', () => {
    expect(schedule(card, GOOD, now, () => 0).ivl).toBe(24);
    expect(schedule(card, GOOD, now, () => 0.999).ivl).toBe(26);
  });
});

describe('due cards and labels', () => {
  it('knows what is due', () => {
    expect(isDue(null, now)).toBe(false);
    expect(isDue({ due: now + 5 * MIN, ivl: 0 }, now)).toBe(true); // still learning
    expect(isDue({ due: dayStart(now), ivl: 3 }, now)).toBe(true);
    expect(isDue({ due: dayStart(now, 1), ivl: 3 }, now)).toBe(false);
  });

  it('labels what each grade would do', () => {
    expect(preview(null, now)).toEqual(['1 min', '6 min', '1 day', '4 days']);
    expect(preview({ due: dayStart(now), ivl: 40, ease: 2.5 }, now)).toEqual(['1 min', '1.6 mo', '3.3 mo', '4.3 mo']);
  });

  it('cleans up broken saved states', () => {
    expect(cleanState('x')).toBe(null);
    expect(cleanState({ due: 'soon' })).toBe(null);
    expect(cleanState({ due: 5, ivl: -3, ease: 99 })).toEqual({ due: 5, ivl: 0, ease: 2.5, reps: 0, lapses: 0 });
  });
});
