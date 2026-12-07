import { Eye, EyeOff, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { audioPlayer } from '../services/audioPlayer';
import type { HskSentence, HskWord } from '../types/learning';
import { highlightHanziText, highlightSentencePinyin } from '../utils/sentenceHighlight';

interface ExampleSentenceBlockProps {
  sentence: HskSentence;
  targetWord: HskWord;
  playingPath: string | null;
  compact?: boolean;
}

export function ExampleSentenceBlock({
  sentence,
  targetWord,
  playingPath,
  compact = false,
}: ExampleSentenceBlockProps) {
  const [showPinyin, setShowPinyin] = useState(false);

  useEffect(() => {
    setShowPinyin(false);
  }, [sentence.id, targetWord.id]);

  const hanziSegments = useMemo(
    () => highlightHanziText(sentence.hanzi, targetWord.hanzi),
    [sentence.hanzi, targetWord.hanzi]
  );

  const pinyinSegments = useMemo(
    () => highlightSentencePinyin(sentence, targetWord),
    [sentence, targetWord]
  );

  return (
    <div className={compact ? 'sentence-block is-compact' : 'sentence-block'}>
      <div className="level-row-head">
        <p className="section-heading" style={{ marginBottom: 0 }}>
          Phrase d’exemple (HSK {sentence.level})
        </p>
        <div className="toolbar-row" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={showPinyin}
            onClick={() => setShowPinyin((v) => !v)}
          >
            {showPinyin ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{showPinyin ? 'Masquer le pinyin' : 'Afficher le pinyin'}</span>
          </button>
          <button
            type="button"
            className={`icon-audio-btn ${playingPath === sentence.audio ? 'is-playing' : ''}`}
            onClick={() => audioPlayer.play(sentence.audio, sentence.hanzi)}
          >
            <Volume2 size={14} />
            <span>Écouter la phrase</span>
          </button>
        </div>
      </div>

      <p className="sentence-hanzi">
        {hanziSegments.map((seg, idx) =>
          seg.highlight ? (
            <span key={idx} className="sentence-target-red">
              {seg.text}
            </span>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
      </p>

      {showPinyin && (
        <p className="sentence-pinyin">
          {pinyinSegments.map((seg, idx) =>
            seg.highlight ? (
              <span key={idx} className="sentence-target-red">
                {seg.text}
              </span>
            ) : (
              <span key={idx}>{seg.text}</span>
            )
          )}
        </p>
      )}

      <p className="sentence-fr">{sentence.fr}</p>
    </div>
  );
}
