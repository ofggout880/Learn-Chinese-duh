import type { ReactNode } from 'react';

const INLINE_TOKEN_RE = /(\*\*[^*\n]+\*\*|==[^=\n]+==|!![^!\n]+!!|\+\+[^+\n]+\+\+)/g;

/**
 * Parseur inline React pur (zéro dangerouslySetInnerHTML, zéro injection HTML/XSS).
 * Supporte : **gras**, ==surlignage or==, !!surlignage rouge!!, ++surlignage vert++.
 */
export function renderInlineFormatting(line: string): ReactNode[] {
  const parts = line.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
      return (
        <mark key={idx} className="note-hl note-hl-amber">
          {part.slice(2, -2)}
        </mark>
      );
    }
    if (part.startsWith('!!') && part.endsWith('!!') && part.length > 4) {
      return (
        <mark key={idx} className="note-hl note-hl-red">
          {part.slice(2, -2)}
        </mark>
      );
    }
    if (part.startsWith('++') && part.endsWith('++') && part.length > 4) {
      return (
        <mark key={idx} className="note-hl note-hl-green">
          {part.slice(2, -2)}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

/**
 * Rend une fiche de notes complète en éléments React sécurisés :
 * - `# Titre` -> <h4>
 * - `- item` ou `* item` -> <ul><li>...</li></ul>
 * - Paragraphes avec gras et 3 couleurs de surlignage
 */
export function renderFormattedNote(content: string): ReactNode {
  if (!content.trim()) {
    return <p className="page-desc">Fiche vide. Clique sur Modifier pour ajouter tes notes.</p>;
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listBuffer: string[] = [];

  const flushList = (keySuffix: number) => {
    if (listBuffer.length === 0) return;
    blocks.push(
      <ul key={`ul-${keySuffix}`} className="note-list">
        {listBuffer.map((item, idx) => (
          <li key={idx}>{renderInlineFormatting(item)}</li>
        ))}
      </ul>
    );
    listBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listBuffer.push(trimmed.slice(2));
      return;
    }

    flushList(idx);

    if (!trimmed) {
      return;
    }

    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h4 key={`h-${idx}`} className="note-subheading">
          {renderInlineFormatting(trimmed.slice(2))}
        </h4>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className="note-paragraph">
        {renderInlineFormatting(rawLine)}
      </p>
    );
  });

  flushList(lines.length);
  return <div className="note-rendered-body">{blocks}</div>;
}

export function wrapSelectionInTextarea(
  textarea: HTMLTextAreaElement | null,
  currentValue: string,
  markerStart: string,
  markerEnd: string,
  placeholder: string
): { nextValue: string; selectionStart: number; selectionEnd: number } {
  const start = textarea ? textarea.selectionStart : currentValue.length;
  const end = textarea ? textarea.selectionEnd : currentValue.length;
  const selected = currentValue.slice(start, end);
  const inner = selected || placeholder;
  const inserted = `${markerStart}${inner}${markerEnd}`;
  const nextValue = currentValue.slice(0, start) + inserted + currentValue.slice(end);
  const selStart = start + markerStart.length;
  const selEnd = selStart + inner.length;
  return { nextValue, selectionStart: selStart, selectionEnd: selEnd };
}
