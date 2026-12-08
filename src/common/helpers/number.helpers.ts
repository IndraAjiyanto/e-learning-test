export const numberHelpers = {
  add: (a: any, b: any) => Number(a) + Number(b),
  addOne: (index: number) => index + 1,
  padZero: (val: any, len = 2) =>
    String(val ?? '').padStart(Number(len) || 2, '0'),
  mod: (a: number, b: number) => a % b,
  check: (a: number, b: number) => a < b,
  multiply: (a: number, b: number) => a * b,
  divide: (a: number, b: number) => (b !== 0 ? a / b : 0),
  subtract: (a: number, b: number) => a - b,
  discountPercent: (price: any, promo: any) => {
    const originalPrice = Number(price);
    const promoPrice = Number(promo);

    if (
      !Number.isFinite(originalPrice) ||
      !Number.isFinite(promoPrice) ||
      originalPrice <= 0 ||
      promoPrice <= 0 ||
      promoPrice >= originalPrice
    ) {
      return 0;
    }

    return Math.floor(((originalPrice - promoPrice) / originalPrice) * 100);
  },
  formatNumber: (angka: any) => {
    if (angka == null || angka === '') {
      return 'Not set';
    }

    const num = typeof angka === 'number' ? angka : Number(angka);
    if (isNaN(num)) {
      return String(angka);
    }

    return num.toLocaleString('id-ID', { maximumFractionDigits: 0 });
  },
  isNumber: (val: any) =>
    (typeof val === 'number' && !isNaN(val)) ||
    (typeof val === 'string' && val.trim() !== '' && !isNaN(Number(val))),
  formatRupiah: (angka: any) => {
    if (angka == null || angka === undefined || angka === '') {
      return 'Not set';
    }
    const num = typeof angka === 'number' ? angka : Number(angka);
    if (isNaN(num)) {
      return String(angka);
    }
    return num.toLocaleString('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    });
  },
};
