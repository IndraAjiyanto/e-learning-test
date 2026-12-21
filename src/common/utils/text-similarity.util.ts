/**
 * Utilities for normalizing transcribed speech text and computing text similarity
 * scores (0-100) for voice-note quiz answers.
 */

const CJK_REGEX = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;

/**
 * Normalizes text by applying NFKC unicode normalization, lowercasing,
 * stripping punctuation/symbols, and collapsing consecutive whitespace.
 */
export function normalizeTextForSimilarity(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes Levenshtein edit distance between two sequences of items (characters or tokens).
 */
export function levenshteinDistance<T>(
  a: readonly T[],
  b: readonly T[],
): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1, // deletion
        curr[j - 1] + 1, // insertion
        prev[j - 1] + cost, // substitution
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n];
}

function sequenceSimilarity<T>(a: readonly T[], b: readonly T[]): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  const distance = levenshteinDistance(a, b);
  return Math.max(0, 1 - distance / maxLen);
}

/**
 * Computes Sørensen-Dice coefficient over two lists of items (e.g., words or character bigrams),
 * preserving multiset frequencies.
 */
function multisetDiceSimilarity(
  a: readonly string[],
  b: readonly string[],
): number {
  if (a.length === 0 || b.length === 0) return 0;

  const freqA = new Map<string, number>();
  for (const item of a) {
    freqA.set(item, (freqA.get(item) || 0) + 1);
  }

  let intersection = 0;
  for (const item of b) {
    const count = freqA.get(item) || 0;
    if (count > 0) {
      intersection++;
      freqA.set(item, count - 1);
    }
  }

  return (2 * intersection) / (a.length + b.length);
}

function toBigrams(text: string): string[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [];
  if (chars.length === 1) return [chars[0]];
  const bigrams: string[] = [];
  for (let i = 0; i < chars.length - 1; i++) {
    bigrams.push(chars[i] + chars[i + 1]);
  }
  return bigrams;
}

/**
 * Calculates similarity percentage (0..100 integer) between a user's voice transcript
 * and the expected reference answer.
 */
export function calculateTextSimilarity(
  transcriptText: string,
  expectedText: string,
  voiceLanguage = 'id-ID',
): number {
  const normTranscript = normalizeTextForSimilarity(transcriptText);
  const normExpected = normalizeTextForSimilarity(expectedText);

  if (!normTranscript || !normExpected) {
    return 0;
  }

  if (normTranscript === normExpected) {
    return 100;
  }

  const isCjk =
    voiceLanguage === 'ja-JP' ||
    CJK_REGEX.test(normTranscript) ||
    CJK_REGEX.test(normExpected);

  if (isCjk) {
    const compactTranscript = normTranscript.replace(/\s+/g, '');
    const compactExpected = normExpected.replace(/\s+/g, '');
    if (compactTranscript === compactExpected) {
      return 100;
    }

    const charSim = sequenceSimilarity(
      Array.from(compactTranscript),
      Array.from(compactExpected),
    );
    const bigramSim = multisetDiceSimilarity(
      toBigrams(compactTranscript),
      toBigrams(compactExpected),
    );
    return Math.min(
      100,
      Math.max(0, Math.round((charSim * 0.55 + bigramSim * 0.45) * 100)),
    );
  }

  const charSim = sequenceSimilarity(
    Array.from(normTranscript),
    Array.from(normExpected),
  );
  const wordsTranscript = normTranscript.split(' ').filter(Boolean);
  const wordsExpected = normExpected.split(' ').filter(Boolean);
  const wordSeqSim = sequenceSimilarity(wordsTranscript, wordsExpected);
  const wordDiceSim = multisetDiceSimilarity(wordsTranscript, wordsExpected);

  const combined = charSim * 0.35 + wordSeqSim * 0.35 + wordDiceSim * 0.3;
  return Math.min(100, Math.max(0, Math.round(combined * 100)));
}
