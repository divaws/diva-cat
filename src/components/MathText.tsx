import React, { useLayoutEffect, useMemo, useRef } from 'react';
import katex from 'katex';

interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

const MAX_INLINE_MATH_LEN = 1200;
const MAX_DISPLAY_MATH_LEN = 3000;

function consumeBalancedBraces(str: string, openIdx: number): number {
  if (str[openIdx] !== '{') return -1;
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === '{' && str[i - 1] !== '\\') {
      depth++;
    } else if (str[i] === '}' && str[i - 1] !== '\\') {
      depth--;
      if (depth === 0) {
        return i + 1;
      }
    }
  }
  return -1;
}

function splitBareLatex(text: string): MathSegment[] {
  if (!text.includes('\\')) {
    return [{ type: 'text', content: text }];
  }

  const result: MathSegment[] = [];
  const cmdRegex = /\\(?:d?t?frac|sqrt)\b/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = cmdRegex.exec(text)) !== null) {
    const start = match.index;
    if (start < cursor) continue;

    let pos = start + match[0].length;
    while (pos < text.length && text[pos] === ' ') pos++;

    if (match[0] === '\\sqrt') {
      if (text[pos] === '[') {
        const closeBracket = text.indexOf(']', pos);
        if (closeBracket === -1) continue;
        pos = closeBracket + 1;
        while (pos < text.length && text[pos] === ' ') pos++;
      }
      const end = consumeBalancedBraces(text, pos);
      if (end === -1) continue;

      if (start > cursor) {
        result.push({ type: 'text', content: text.slice(cursor, start) });
      }
      result.push({ type: 'inline', content: text.slice(start, end) });
      cursor = end;
      cmdRegex.lastIndex = end;
    } else {
      const end1 = consumeBalancedBraces(text, pos);
      if (end1 === -1) continue;
      let pos2 = end1;
      while (pos2 < text.length && text[pos2] === ' ') pos2++;
      const end2 = consumeBalancedBraces(text, pos2);
      if (end2 === -1) continue;

      if (start > cursor) {
        result.push({ type: 'text', content: text.slice(cursor, start) });
      }
      result.push({ type: 'inline', content: text.slice(start, end2) });
      cursor = end2;
      cmdRegex.lastIndex = end2;
    }
  }

  if (cursor < text.length) {
    result.push({ type: 'text', content: text.slice(cursor) });
  }

  return result;
}

function isEscaped(str: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && str[i] === '\\'; i--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function findUnescaped(str: string, needle: string, from: number, limit: number): number {
  const maxIdx = Math.min(str.length, from + limit);
  let pos = from;
  while (pos < maxIdx) {
    const found = str.indexOf(needle, pos);
    if (found === -1 || found >= maxIdx) return -1;
    if (!isEscaped(str, found)) return found;
    pos = found + needle.length;
  }
  return -1;
}

function parseMathSegments(input: string): MathSegment[] {
  if (!input) return [];
  if (!input.includes('$') && !input.includes('\\')) {
    return [{ type: 'text', content: input }];
  }

  const segments: MathSegment[] = [];
  let textStart = 0;
  let i = 0;

  const flushText = (endIdx: number) => {
    if (endIdx <= textStart) return;
    const chunk = input.slice(textStart, endIdx);
    const unescaped = chunk.includes('\\$') ? chunk.replace(/\\\$/g, '$') : chunk;
    segments.push(...splitBareLatex(unescaped));
  };

  while (i < input.length) {
    const ch = input[i];

    // Check \[...\] or \(...\)
    if (ch === '\\' && !isEscaped(input, i)) {
      const next = input[i + 1];
      if (next === '[') {
        const closeIdx = findUnescaped(input, '\\]', i + 2, MAX_DISPLAY_MATH_LEN);
        if (closeIdx !== -1) {
          flushText(i);
          segments.push({
            type: 'display',
            content: input.slice(i + 2, closeIdx).trim(),
          });
          i = closeIdx + 2;
          textStart = i;
          continue;
        }
      } else if (next === '(') {
        const closeIdx = findUnescaped(input, '\\)', i + 2, MAX_INLINE_MATH_LEN);
        if (closeIdx !== -1) {
          flushText(i);
          segments.push({
            type: 'inline',
            content: input.slice(i + 2, closeIdx).trim(),
          });
          i = closeIdx + 2;
          textStart = i;
          continue;
        }
      }
      i += 1;
      continue;
    }

    // Check $$...$$ or $...$
    if (ch === '$' && !isEscaped(input, i)) {
      if (input[i + 1] === '$') {
        const closeIdx = findUnescaped(input, '$$', i + 2, MAX_DISPLAY_MATH_LEN);
        if (closeIdx !== -1) {
          flushText(i);
          segments.push({
            type: 'display',
            content: input.slice(i + 2, closeIdx).trim(),
          });
          i = closeIdx + 2;
          textStart = i;
          continue;
        }
        i += 2;
        continue;
      }

      // Inline $...$: cannot start with whitespace, cannot end right before digit (currency guard), single-line only
      const afterOpen = input[i + 1];
      if (afterOpen && !/\s/.test(afterOpen) && afterOpen !== '$') {
        let closeIdx = -1;
        const maxSearch = Math.min(input.length, i + 1 + MAX_INLINE_MATH_LEN);
        for (let j = i + 1; j < maxSearch; j++) {
          const c = input[j];
          if (c === '\n' || c === '\r') break;
          if (c === '$' && !isEscaped(input, j)) {
            const prevChar = input[j - 1];
            const nextChar = input[j + 1];
            const isValidSingle = j === i + 2 && prevChar !== '\\';
            const isValidMulti = !/\s/.test(prevChar);
            const followedByDigit = nextChar !== undefined && /[0-9]/.test(nextChar);
            if ((isValidSingle || isValidMulti) && !followedByDigit && nextChar !== '$') {
              closeIdx = j;
            }
            break;
          }
        }

        if (closeIdx !== -1) {
          flushText(i);
          segments.push({
            type: 'inline',
            content: input.slice(i + 1, closeIdx).trim(),
          });
          i = closeIdx + 1;
          textStart = i;
          continue;
        }
      }
    }

    i += 1;
  }

  flushText(input.length);
  return segments;
}

const KatexNode = React.memo<{ expr: string; displayMode: boolean }>(
  ({ expr, displayMode }) => {
    const containerRef = useRef<HTMLSpanElement | null>(null);

    useLayoutEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      try {
        katex.render(expr, el, {
          displayMode,
          throwOnError: false,
          strict: false,
          trust: false,
        });
      } catch {
        el.textContent = expr;
      }
    }, [expr, displayMode]);

    return (
      <span
        ref={containerRef}
        className={
          displayMode
            ? 'block my-2 overflow-x-auto max-w-full'
            : 'inline-block align-baseline max-w-full overflow-x-auto'
        }
      />
    );
  },
);

KatexNode.displayName = 'KatexNode';

interface MathTextProps {
  text: string;
  className?: string;
}

export const MathText: React.FC<MathTextProps> = React.memo(({ text, className }) => {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
        return (
          <KatexNode
            key={idx}
            expr={seg.content}
            displayMode={seg.type === 'display'}
          />
        );
      })}
    </span>
  );
});

MathText.displayName = 'MathText';
