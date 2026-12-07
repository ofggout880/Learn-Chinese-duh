import { describe, expect, it } from 'vitest';
import { HSK_WORDS, sentencesById } from '../src/services/hskCatalog';
import { highlightHanziText, highlightSentencePinyin } from '../src/utils/sentenceHighlight';

describe('Surlignage rouge du mot cible en Hanzi et en Pinyin', () => {
  it('colore uniquement 吧 et le dernier ba (sans toucher à 爸爸 / bà ba)', () => {
    const baWord = HSK_WORDS.find((w) => w.hanzi === '吧');
    expect(baWord).toBeDefined();

    const customSentence = {
      id: 'test-ba',
      level: 1 as const,
      hanzi: '爸爸，多吃些水果吧。',
      pinyin: 'bà ba duō chī xiē shuǐ guǒ ba',
      fr: 'Papa, mange encore des fruits.',
      audio: 'audio/words/w_4.mp3',
      tokens: [
        { word: '爸爸', pinyin: 'bà ba', fr: 'papa' },
        { word: '多', pinyin: 'duō', fr: 'beaucoup' },
        { word: '吃', pinyin: 'chī', fr: 'manger' },
        { word: '些', pinyin: 'xiē', fr: 'quelques' },
        { word: '水果', pinyin: 'shuǐ guǒ', fr: 'fruits' },
        { word: '吧', pinyin: 'ba', fr: 'suggestion' },
      ],
    };

    const hanziSegs = highlightHanziText(customSentence.hanzi, baWord!.hanzi);
    expect(hanziSegs.filter((s) => s.highlight).map((s) => s.text)).toEqual(['吧']);
    expect(hanziSegs.filter((s) => !s.highlight).map((s) => s.text).join('')).toContain('爸爸');

    const pySegs = highlightSentencePinyin(customSentence, baWord!);
    expect(pySegs.filter((s) => s.highlight).map((s) => s.text)).toEqual(['ba']);
    expect(pySegs.filter((s) => !s.highlight).map((s) => s.text).join('')).toContain('bà ba');
  });

  it('trouve et colore le mot cible en Hanzi et en Pinyin sur 100 % des 1 000 mots HSK', () => {
    for (const w of HSK_WORDS) {
      const sent = sentencesById.get(w.sentenceId!);
      expect(sent).toBeDefined();

      const hSegs = highlightHanziText(sent!.hanzi, w.hanzi);
      expect(hSegs.some((s) => s.highlight && s.text.includes(w.hanzi)), `Hanzi non surligné pour ${w.id} (${w.hanzi})`).toBe(true);

      const pSegs = highlightSentencePinyin(sent!, w);
      expect(pSegs.some((s) => s.highlight && s.text.trim().length > 0), `Pinyin non surligné pour ${w.id} (${w.hanzi} / ${w.pinyin})`).toBe(true);
    }
  });
});
