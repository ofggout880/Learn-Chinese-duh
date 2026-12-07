import type { HskSentence, HskWord } from '../types/learning';

export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

const TONE_CHARS: Record<string, string> = {
  ā: 'a', á: 'a', ǎ: 'a', à: 'a',
  ē: 'e', é: 'e', ě: 'e', è: 'e',
  ī: 'i', í: 'i', ǐ: 'i', ì: 'i',
  ō: 'o', ó: 'o', ǒ: 'o', ò: 'o',
  ū: 'u', ú: 'u', ǔ: 'u', ù: 'u',
  ǖ: 'ü', ǘ: 'ü', ǚ: 'ü', ǜ: 'ü',
};

function stripTonesKeepOrder(str: string): string {
  return str
    .toLowerCase()
    .split('')
    .map((ch) => TONE_CHARS[ch] || ch)
    .join('')
    .replace(/[^a-zü]/g, '');
}

function mergeSegments(segments: HighlightSegment[]): HighlightSegment[] {
  const out: HighlightSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.highlight === seg.highlight) {
      prev.text += seg.text;
    } else {
      out.push({ text: seg.text, highlight: seg.highlight });
    }
  }
  return out;
}

/**
 * Découpe une phrase chinoise en segments, en mettant `highlight: true`
 * sur chaque occurrence exacte de `targetHanzi`.
 */
export function highlightHanziText(sentenceHanzi: string, targetHanzi: string): HighlightSegment[] {
  if (!sentenceHanzi || !targetHanzi || !sentenceHanzi.includes(targetHanzi)) {
    return [{ text: sentenceHanzi, highlight: false }];
  }

  const out: HighlightSegment[] = [];
  let cursor = 0;
  while (cursor < sentenceHanzi.length) {
    const idx = sentenceHanzi.indexOf(targetHanzi, cursor);
    if (idx === -1) {
      out.push({ text: sentenceHanzi.slice(cursor), highlight: false });
      break;
    }
    if (idx > cursor) {
      out.push({ text: sentenceHanzi.slice(cursor, idx), highlight: false });
    }
    out.push({ text: targetHanzi, highlight: true });
    cursor = idx + targetHanzi.length;
  }

  return mergeSegments(out);
}

function splitPartialTokenPinyin(
  tokenWord: string,
  tokenPinyin: string,
  relStart: number,
  relEnd: number,
  targetWord: HskWord
): HighlightSegment[] {
  const syllables = tokenPinyin.trim().split(/\s+/).filter(Boolean);
  const endsWithEr = tokenWord.endsWith('儿') && !targetWord.hanzi.endsWith('儿');
  const expectedSyllables = endsWithEr ? tokenWord.length - 1 : tokenWord.length;

  // Cas 1 : syllabes séparées par des espaces (ex. "dǎ diàn huà", "méi shìr")
  if (syllables.length === expectedSyllables && syllables.length > 1) {
    const out: HighlightSegment[] = [];
    syllables.forEach((syl, idx) => {
      if (idx > 0) out.push({ text: ' ', highlight: false });
      const isErSplit = endsWithEr && idx === syllables.length - 1 && syl.toLowerCase().endsWith('r') && syl.length > 1;
      const inRange = idx >= relStart && idx < relEnd;
      if (isErSplit && inRange) {
        out.push({ text: syl.slice(0, -1), highlight: true });
        out.push({ text: syl.slice(-1), highlight: false });
      } else {
        out.push({ text: syl, highlight: inRange });
      }
    });
    return out;
  }

  // Cas 2 : composé sans espace (ex. "yòubian", "chūnjì", "fúwùyuán")
  const raw = tokenPinyin.trim();
  const targetClean = stripTonesKeepOrder(targetWord.pinyin.split('/')[0]);
  if (targetClean) {
    // Construire un tableau mapping index nettoyé -> index brut dans raw
    const mapIdx: number[] = [];
    let rawNorm = '';
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      const base = TONE_CHARS[ch.toLowerCase()] || ch.toLowerCase();
      if (/[a-zü]/.test(base)) {
        rawNorm += base;
        mapIdx.push(i);
      }
    }

    const matchIdx =
      relEnd === tokenWord.length && relStart > 0
        ? rawNorm.lastIndexOf(targetClean)
        : rawNorm.indexOf(targetClean);

    if (matchIdx !== -1) {
      const rawStart = mapIdx[matchIdx];
      const rawEnd = mapIdx[matchIdx + targetClean.length - 1] + 1;
      return [
        { text: raw.slice(0, rawStart), highlight: false },
        { text: raw.slice(rawStart, rawEnd), highlight: true },
        { text: raw.slice(rawEnd), highlight: false },
      ].filter((s) => s.text.length > 0);
    }
  }

  return [{ text: raw, highlight: true }];
}

/**
 * Aligne le pinyin d'une phrase sur les tokens pour colorer uniquement
 * le mot appris en rouge, sans jamais toucher aux homophones voisins.
 */
export function highlightSentencePinyin(sentence: HskSentence, targetWord: HskWord): HighlightSegment[] {
  const tokens = sentence.tokens;
  if (!tokens || tokens.length === 0) {
    return [{ text: sentence.pinyin, highlight: false }];
  }

  const concat = tokens.map((t) => t.word).join('');
  const target = targetWord.hanzi;
  const ranges: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  while (cursor < concat.length) {
    const pos = concat.indexOf(target, cursor);
    if (pos === -1) break;
    ranges.push({ start: pos, end: pos + target.length });
    cursor = pos + target.length;
  }

  if (ranges.length === 0) {
    return [{ text: sentence.pinyin, highlight: false }];
  }

  const out: HighlightSegment[] = [];
  let offset = 0;

  tokens.forEach((tok, idx) => {
    if (idx > 0) {
      out.push({ text: ' ', highlight: false });
    }
    const tStart = offset;
    const tEnd = offset + tok.word.length;
    offset = tEnd;

    let hitRange: { start: number; end: number } | null = null;
    for (const r of ranges) {
      if (Math.max(r.start, tStart) < Math.min(r.end, tEnd)) {
        hitRange = r;
        break;
      }
    }

    if (!hitRange) {
      out.push({ text: tok.pinyin, highlight: false });
      return;
    }

    const ovStart = Math.max(hitRange.start, tStart);
    const ovEnd = Math.min(hitRange.end, tEnd);

    if (ovStart === tStart && ovEnd === tEnd) {
      out.push({ text: tok.pinyin, highlight: true });
    } else {
      out.push(
        ...splitPartialTokenPinyin(
          tok.word,
          tok.pinyin,
          ovStart - tStart,
          ovEnd - tStart,
          targetWord
        )
      );
    }
  });

  return mergeSegments(out);
}
