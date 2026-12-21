import {
  calculateTextSimilarity,
  levenshteinDistance,
  normalizeTextForSimilarity,
} from './text-similarity.util';

describe('text-similarity.util', () => {
  describe('normalizeTextForSimilarity', () => {
    it('normalizes casing, punctuation, and extra whitespace', () => {
      expect(
        normalizeTextForSimilarity('  Halo, Dunia!!   Apa   kabar? '),
      ).toBe('halo dunia apa kabar');
    });

    it('normalizes full-width unicode characters via NFKC', () => {
      expect(normalizeTextForSimilarity('Ｈｅｌｌｏ　Ｗｏｒｌｄ！')).toBe(
        'hello world',
      );
    });
  });

  describe('levenshteinDistance', () => {
    it('computes edit distance accurately', () => {
      expect(
        levenshteinDistance(Array.from('kitten'), Array.from('sitting')),
      ).toBe(3);
      expect(levenshteinDistance([], ['a', 'b'])).toBe(2);
    });
  });

  describe('calculateTextSimilarity', () => {
    it('returns 0 when either string is empty', () => {
      expect(calculateTextSimilarity('', 'hello world')).toBe(0);
      expect(calculateTextSimilarity('hello world', '')).toBe(0);
      expect(calculateTextSimilarity('', '')).toBe(0);
    });

    it('returns 100 for identical text ignoring punctuation and case', () => {
      expect(
        calculateTextSimilarity(
          'Selamat pagi apa kabar hari ini',
          'Selamat pagi, apa kabar hari ini?',
          'id-ID',
        ),
      ).toBe(100);
    });

    it('scores high similarity for minor speech-to-text variations', () => {
      const score = calculateTextSimilarity(
        'selamat pagi apa kabarnya hari ini',
        'selamat pagi apa kabar hari ini',
        'id-ID',
      );
      expect(score).toBeGreaterThanOrEqual(80);
      expect(score).toBeLessThan(100);
    });

    it('scores low similarity for unrelated answers', () => {
      const score = calculateTextSimilarity(
        'saya suka makan nasi goreng',
        'selamat pagi apa kabar hari ini',
        'id-ID',
      );
      expect(score).toBeLessThan(40);
    });

    it('handles Japanese text without spaces properly', () => {
      expect(
        calculateTextSimilarity(
          'おはようございます。',
          'おはようございます',
          'ja-JP',
        ),
      ).toBe(100);

      const closeScore = calculateTextSimilarity(
        'おはようございま',
        'おはようございます',
        'ja-JP',
      );
      expect(closeScore).toBeGreaterThanOrEqual(75);
    });
  });
});
