import { describe, expect, it } from 'vitest';
import { cleanDoc, emptyDoc, mergeProgress, sameProgress } from '../src/merge.js';

const st = (at, reps = 1, ivl = 1) => ({ due: 1000 + at, ivl, ease: 2.5, reps, lapses: 0, at });
const doc = (decks, newday = { day: '', n: {} }) => ({ v: 1, decks, newday });

describe('mergeProgress', () => {
  it('keeps the cards each device reviewed, and the newer review of a card both did', () => {
    const phone = doc({ d: { learned: {}, srs: { 主厨: st(200, 2), 空袭: st(50) } } });
    const pc = doc({ d: { learned: {}, srs: { 主厨: st(100, 5), 平民: st(80) } } });
    const m = mergeProgress(phone, pc, '2026-12-14');
    expect(m.decks.d.srs.主厨.at).toBe(200);
    expect(m.decks.d.srs.主厨.reps).toBe(2);
    expect(Object.keys(m.decks.d.srs)).toEqual(['主厨', '平民', '空袭'].sort());
  });

  it('the same either way round', () => {
    const a = doc({ d: { learned: { 主厨: [1, 5] }, srs: { 主厨: st(200) } }, e: { learned: {}, srs: { 好: st(9) } } });
    const b = doc({ d: { learned: { 主厨: [0, 9], 平民: [1, 3] }, srs: { 主厨: st(100) } } });
    expect(mergeProgress(a, b, 'x')).toEqual(mergeProgress(b, a, 'x'));
  });

  it('a word unmarked later stays unmarked', () => {
    const m = mergeProgress(doc({ d: { learned: { 主厨: [1, 5] }, srs: {} } }), doc({ d: { learned: { 主厨: [0, 9] }, srs: {} } }), 'x');
    expect(m.decks.d.learned.主厨).toEqual([0, 9]);
  });

  it('progress from before syncing (no times) is kept, the more reviewed card winning', () => {
    const old = { due: 5, ivl: 3, ease: 2.5, reps: 4, lapses: 0 };
    const m = mergeProgress(doc({ d: { learned: { 主厨: [1, 0] }, srs: { 主厨: old } } }), doc({ d: { learned: {}, srs: { 主厨: { ...old, reps: 2 } } } }), 'x');
    expect(m.decks.d.srs.主厨.reps).toBe(4);
    expect(m.decks.d.learned.主厨).toEqual([1, 0]);
  });

  it("counts today's new cards from both devices, and forgets other days", () => {
    const a = doc({}, { day: '2026-12-14', n: { d: 4, e: 1 } });
    const b = doc({}, { day: '2026-12-14', n: { d: 7 } });
    expect(mergeProgress(a, b, '2026-12-14').newday).toEqual({ day: '2026-12-14', n: { d: 7, e: 1 } });
    expect(mergeProgress(a, doc({}, { day: '2026-12-13', n: { d: 9 } }), '2026-12-14').newday.n).toEqual({ d: 4, e: 1 });
    expect(mergeProgress(a, b, '2026-12-15').newday).toEqual(emptyDoc().newday);
  });
});

describe('cleanDoc', () => {
  it('drops anything that is not progress', () => {
    const raw = JSON.parse('{"decks":{"../x":{"srs":{}},"d":{"learned":{"__proto__":[1,2],"好":"yes","对":[1,-5]},"srs":{"好":{"due":"soon"},"对":{"due":5,"ease":99}}}},"newday":{"day":"2026-12-14","n":{"d":-2,"e":3}}}');
    const d = cleanDoc(raw);
    expect(Object.keys(d.decks)).toEqual(['d']);
    expect(d.decks.d.learned).toEqual({ 对: [1, 0] });
    expect(d.decks.d.srs).toEqual({ 对: { due: 5, ivl: 0, ease: 2.5, reps: 0, lapses: 0 } });
    expect(d.newday.n).toEqual({ e: 3 });
    expect(cleanDoc('nonsense')).toEqual(emptyDoc());
  });

  it('compares documents whatever order their keys are in', () => {
    const a = doc({ d: { learned: { 甲: [1, 1], 乙: [1, 2] }, srs: {} } });
    const b = doc({ d: { srs: {}, learned: { 乙: [1, 2], 甲: [1, 1] } } });
    expect(sameProgress(a, b)).toBe(true);
    expect(sameProgress(a, doc({}))).toBe(false);
  });
});
