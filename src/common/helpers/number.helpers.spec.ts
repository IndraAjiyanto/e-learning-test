import { numberHelpers } from './number.helpers';

describe('numberHelpers', () => {
  describe('discountPercent', () => {
    it('rounds a discount percentage down to a whole number', () => {
      expect(numberHelpers.discountPercent(9499000, 6499000)).toBe(31);
    });

    it('returns zero when the promo price is not lower than the original price', () => {
      expect(numberHelpers.discountPercent(6499000, 6499000)).toBe(0);
    });
  });

  it('formats a price without a currency symbol', () => {
    expect(numberHelpers.formatNumber(6499000)).toBe('6.499.000');
  });
});
