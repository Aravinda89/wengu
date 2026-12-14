import { describe, expect, it } from 'vitest';
import { autoPinyin, isPinyin, toneMarks } from '../src/pinyin.js';

describe('toneMarks', () => {
  it('places the mark by the standard rules', () => {
    expect(toneMarks('zhu3chu2')).toBe('zhǔchú');
    expect(toneMarks('hao3')).toBe('hǎo');
    expect(toneMarks('dou1')).toBe('dōu');
    expect(toneMarks('gui4')).toBe('guì');
    expect(toneMarks('lv4 nü3')).toBe('lǜ nǚ');
    expect(toneMarks('Ni3 hao3 ma5?')).toBe('Nǐ hǎo ma?');
  });
  it('leaves marked pinyin and other text alone', () => {
    expect(toneMarks('zhǔchú')).toBe('zhǔchú');
    expect(toneMarks('mp3')).toBe('mp3');
  });
});

describe('isPinyin', () => {
  it('knows pinyin', () => {
    expect(isPinyin('zhǔchú')).toBe(true);
    expect(isPinyin('kao3 ya1')).toBe(true);
    expect(isPinyin('Nǐ hǎo, Xú shīfu!')).toBe(true);
  });
  it('knows English', () => {
    expect(isPinyin('head chef')).toBe(false);
    expect(isPinyin('2 hours')).toBe(false);
    expect(isPinyin('to bomb; bombing')).toBe(false);
  });
});

describe('autoPinyin', () => {
  it('joins short words and reads polyphones in context', async () => {
    expect(await autoPinyin('主厨')).toBe('zhǔchú');
    expect(await autoPinyin('还债')).toBe('huánzhài');
    expect(await autoPinyin('大堂经理')).toBe('dàtáng jīnglǐ');
    expect(await autoPinyin('银行')).toBe('yínháng');
  });
  it('writes erhua as one syllable, but leaves words like 儿子 alone', async () => {
    expect(await autoPinyin('银行在哪儿？')).toBe('Yín háng zài nǎr?');
    expect(await autoPinyin('一点儿')).toBe('yìdiǎnr');
    expect(await autoPinyin('儿子')).toBe('érzi');
  });
  it('writes sentences with a capital and Western punctuation', async () => {
    expect(await autoPinyin('今天谁掌勺？当然是徐师傅！')).toBe('Jīn tiān shuí zhǎng sháo? Dāng rán shì xú shī fu!');
  });
});
