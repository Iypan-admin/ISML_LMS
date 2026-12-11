export interface ChunkOptions {
  maxTokens?: number;
  overlapTokens?: number;
  metadata?: Record<string, any>;
}

export interface TextChunk {
  chunkIndex: number;
  chunkText: string;
  tokenCount: number;
  metadata: Record<string, any>;
}

const DEFAULT_MAX_TOKENS = 300;
const DEFAULT_OVERLAP_TOKENS = 45;

const HTML_NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  mdash: '—',
  ndash: '–',
  hellip: '...',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  bull: '•',
  middot: '·',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  auml: 'ä',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  ouml: 'ö',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  szlig: 'ß',
  Agrave: 'À',
  Aacute: 'Á',
  Egrave: 'È',
  Eacute: 'É',
  Ecirc: 'Ê',
  Ccedil: 'Ç',
  Ntilde: 'Ñ',
  Ouml: 'Ö',
  Uuml: 'Ü',
};

// CJK Unified Ideographs, Extensions, Hiragana, Katakana, Hangul Jamo/Syllables, CJK Symbols
const CJK_CHAR_REGEX =
  /[\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3130-\u318F\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/g;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&([a-zA-Z]+);/g, (full: string, name: string) => {
      return Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, name)
        ? HTML_NAMED_ENTITIES[name]
        : full;
    });
}

/**
 * Cleans HTML-formatted curriculum content while preserving paragraph and sentence boundaries.
 */
export function cleanCurriculumText(raw: string): string {
  if (!raw || typeof raw !== 'string') {
    return '';
  }

  let text = raw.replace(/\r\n?/g, '\n');

  // Remove script/style blocks completely before stripping markup
  text = text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');

  // Preserve semantic line & paragraph boundaries from HTML structural tags
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|blockquote|section|article|pre|table)>/gi, '\n\n')
    .replace(/<(?:p|div|h[1-6]|blockquote|section|article|pre)\b[^>]*>/gi, '\n\n')
    .replace(/<li\b[^>]*>/gi, '\n')
    .replace(/<\/(?:li|tr)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' ')
    .replace(/<hr\s*\/?>/gi, '\n\n');

  // Strip all remaining HTML tags
  text = text.replace(/<[^>]+>/g, '');

  // Decode HTML entities after tag stripping
  text = decodeHtmlEntities(text);

  // Normalize whitespace per line while preserving paragraph breaks (\n\n)
  text = text
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Multilingual token estimator that counts CJK/JP/KR characters (~1 token each)
 * and whitespace/subword words (~1.3x words), biased upward to avoid undercounting.
 */
export function estimateTokenCount(text: string): number {
  if (!text || typeof text !== 'string') {
    return 0;
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }

  const cjkMatches = trimmed.match(CJK_CHAR_REGEX);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const nonCjkText = trimmed.replace(CJK_CHAR_REGEX, ' ').trim();
  if (!nonCjkText) {
    return cjkCount;
  }

  const words = nonCjkText.split(/\s+/).filter(Boolean);
  let subwordEstimate = 0;
  for (const word of words) {
    // Long words/URLs/agglutinative tokens split into multiple BPE subwords
    subwordEstimate += word.length > 8 ? Math.ceil(word.length / 4) : 1;
  }

  const wordScaled = Math.ceil(words.length * 1.3);
  const charLowerBound = Math.ceil(nonCjkText.replace(/\s+/g, '').length / 4);
  const nonCjkTokens = Math.max(wordScaled, subwordEstimate, charLowerBound);

  return Math.max(1, cjkCount + nonCjkTokens);
}

function splitParagraphIntoSentences(paragraph: string): string[] {
  const normalized = paragraph.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return [];
  }

  // Split after sentence-ending punctuation (Latin, Devanagari ।, CJK 。！？),
  // handling both spaced and unspaced CJK text.
  const parts = normalized
    .split(/(?<=[.!?]["'”’)\]]*)\s+|(?<=[।。！？]["'”’)\]]*)\s*/u)
    .map((s) => s.trim())
    .filter(Boolean);

  return parts.length > 0 ? parts : [normalized];
}

function splitLongUnitToTokenLimit(unit: string, maxTokens: number): string[] {
  if (estimateTokenCount(unit) <= maxTokens) {
    return [unit];
  }

  const words = unit.split(/\s+/).filter(Boolean);
  // If whitespace-delimited words exist and each isn't giant, pack by words
  if (words.length > 1) {
    const pieces: string[] = [];
    let currentWords: string[] = [];

    for (const word of words) {
      if (estimateTokenCount(word) > maxTokens) {
        if (currentWords.length > 0) {
          pieces.push(currentWords.join(' '));
          currentWords = [];
        }
        pieces.push(...splitByCharWindow(word, maxTokens));
        continue;
      }

      const candidate = [...currentWords, word].join(' ');
      if (currentWords.length > 0 && estimateTokenCount(candidate) > maxTokens) {
        pieces.push(currentWords.join(' '));
        currentWords = [word];
      } else {
        currentWords.push(word);
      }
    }

    if (currentWords.length > 0) {
      pieces.push(currentWords.join(' '));
    }
    return pieces;
  }

  return splitByCharWindow(unit, maxTokens);
}

function splitByCharWindow(text: string, maxTokens: number): string[] {
  const chars = Array.from(text);
  const pieces: string[] = [];
  let start = 0;

  while (start < chars.length) {
    // Binary search for largest end index within maxTokens
    let lo = start + 1;
    let hi = chars.length;
    let best = start + 1;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const slice = chars.slice(start, mid).join('');
      if (estimateTokenCount(slice) <= maxTokens) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const piece = chars.slice(start, best).join('').trim();
    if (piece) {
      pieces.push(piece);
    }
    start = best;
  }

  return pieces;
}

interface AtomicSegment {
  text: string;
  separator: string;
}

function buildHierarchicalSegments(
  cleanedText: string,
  maxTokens: number,
): AtomicSegment[] {
  const paragraphs = cleanedText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const segments: AtomicSegment[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const paragraph = paragraphs[pIdx];
    const sepPrefix = pIdx === 0 ? '' : '\n\n';

    if (estimateTokenCount(paragraph) <= maxTokens) {
      segments.push({ text: paragraph, separator: sepPrefix });
      continue;
    }

    const sentences = splitParagraphIntoSentences(paragraph);
    for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
      const sentence = sentences[sIdx];
      const sentSep = sIdx === 0 ? sepPrefix : ' ';

      if (estimateTokenCount(sentence) <= maxTokens) {
        segments.push({ text: sentence, separator: sentSep });
        continue;
      }

      const subPieces = splitLongUnitToTokenLimit(sentence, maxTokens);
      for (let k = 0; k < subPieces.length; k++) {
        segments.push({
          text: subPieces[k],
          separator: k === 0 ? sentSep : ' ',
        });
      }
    }
  }

  return segments;
}

function extractOverlapTail(
  chunkText: string,
  overlapTokens: number,
): string {
  if (overlapTokens <= 0 || !chunkText) {
    return '';
  }

  const words = chunkText.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    const tailWords: string[] = [];
    for (let i = words.length - 1; i >= 0; i--) {
      const candidate = [words[i], ...tailWords].join(' ');
      if (estimateTokenCount(candidate) > overlapTokens) {
        break;
      }
      tailWords.unshift(words[i]);
    }
    if (tailWords.length > 0) {
      return tailWords.join(' ');
    }
  }

  // Fallback for spaceless CJK / single long token
  const chars = Array.from(chunkText.trim());
  const tailChars: string[] = [];
  for (let i = chars.length - 1; i >= 0; i--) {
    const candidate = [chars[i], ...tailChars].join('');
    if (estimateTokenCount(candidate) > overlapTokens) {
      break;
    }
    tailChars.unshift(chars[i]);
  }
  return tailChars.join('');
}

function joinSegments(segments: AtomicSegment[]): string {
  let result = '';
  for (let i = 0; i < segments.length; i++) {
    if (i === 0) {
      result = segments[i].text;
    } else {
      result += `${segments[i].separator || ' '}${segments[i].text}`;
    }
  }
  return result.trim();
}

/**
 * Recursive hierarchical text splitter (paragraphs -> sentences -> word/char windows)
 * enforcing maxTokens with sliding-window token overlap.
 */
export function splitIntoTokenChunks(
  rawText: string,
  options?: ChunkOptions,
): TextChunk[] {
  const cleaned = cleanCurriculumText(rawText);
  if (!cleaned) {
    return [];
  }

  const maxTokens = Math.max(
    16,
    Math.floor(options?.maxTokens ?? DEFAULT_MAX_TOKENS),
  );
  const requestedOverlap = Math.floor(
    options?.overlapTokens ?? DEFAULT_OVERLAP_TOKENS,
  );
  const overlapTokens = Math.max(
    0,
    Math.min(requestedOverlap, Math.floor(maxTokens * 0.5)),
  );
  const baseMetadata = options?.metadata ? { ...options.metadata } : {};

  const segments = buildHierarchicalSegments(cleaned, maxTokens);
  if (segments.length === 0) {
    return [];
  }

  const chunks: TextChunk[] = [];
  let activeSegments: AtomicSegment[] = [];

  const flushChunk = (nextSegment?: AtomicSegment) => {
    const chunkText = joinSegments(activeSegments);
    if (!chunkText) {
      activeSegments = [];
      return;
    }

    const chunkIndex = chunks.length;
    chunks.push({
      chunkIndex,
      chunkText,
      tokenCount: estimateTokenCount(chunkText),
      metadata: {
        ...baseMetadata,
        chunkIndex,
      },
    });

    if (!nextSegment || overlapTokens <= 0) {
      activeSegments = [];
      return;
    }

    // Build sliding-window overlap tail from the emitted chunk,
    // ensuring overlap + nextSegment still fits within maxTokens.
    const nextTokens = estimateTokenCount(nextSegment.text);
    const maxOverlapAllowed = Math.max(0, maxTokens - nextTokens - 2);
    const effectiveOverlap = Math.min(overlapTokens, maxOverlapAllowed);

    if (effectiveOverlap <= 0) {
      activeSegments = [];
      return;
    }

    const overlapText = extractOverlapTail(chunkText, effectiveOverlap);
    if (
      overlapText &&
      estimateTokenCount(`${overlapText} ${nextSegment.text}`) <= maxTokens
    ) {
      activeSegments = [{ text: overlapText, separator: '' }];
    } else {
      activeSegments = [];
    }
  };

  for (const segment of segments) {
    if (activeSegments.length === 0) {
      activeSegments.push(segment);
      continue;
    }

    const candidateText = joinSegments([...activeSegments, segment]);
    if (estimateTokenCount(candidateText) <= maxTokens) {
      activeSegments.push(segment);
    } else {
      flushChunk(segment);
      activeSegments.push(segment);
    }
  }

  if (activeSegments.length > 0) {
    flushChunk();
  }

  return chunks;
}

export const Chunker = {
  cleanCurriculumText,
  estimateTokenCount,
  splitIntoTokenChunks,
};
