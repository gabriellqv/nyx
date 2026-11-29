import {
  deriveSecurityCode,
  expirationDateFrom,
  generateCardNumber,
  isExpired,
  isLuhnValid,
  isSecurityCodeValid,
  luhnCheckDigit,
  maskCardNumber,
} from './card-credentials';

describe('card credentials', () => {
  it('computes Luhn check digits', () => {
    expect(luhnCheckDigit('411111111111111')).toBe('1');
    expect(isLuhnValid('4111111111111111')).toBe(true);
    expect(isLuhnValid('4111111111111112')).toBe(false);
  });

  it('generates 16-digit Luhn-valid numbers with the simulated issuer prefix', () => {
    for (let index = 0; index < 200; index += 1) {
      const cardNumber = generateCardNumber();
      expect(cardNumber).toMatch(/^4532\d{12}$/);
      expect(isLuhnValid(cardNumber)).toBe(true);
    }
  });

  it('masks all but the last four digits', () => {
    expect(maskCardNumber('4532000000001234')).toBe('**** **** **** 1234');
  });

  it('derives a stable three-digit security code that can be verified without storage', () => {
    const code = deriveSecurityCode('card-1', '11/30');

    expect(code).toMatch(/^\d{3}$/);
    expect(deriveSecurityCode('card-1', '11/30')).toBe(code);
    expect(isSecurityCodeValid('card-1', '11/30', code)).toBe(true);
    expect(isSecurityCodeValid('card-1', '12/30', code)).toBe(
      deriveSecurityCode('card-1', '12/30') === code,
    );
    expect(isSecurityCodeValid('card-1', '11/30', 'abc')).toBe(false);
  });

  it('treats a card as valid through the last day of its expiration month', () => {
    expect(isExpired('11/26', new Date(Date.UTC(2026, 10, 30, 23, 59)))).toBe(false);
    expect(isExpired('11/26', new Date(Date.UTC(2026, 11, 1)))).toBe(true);
    expect(expirationDateFrom(new Date(Date.UTC(2026, 0, 15)))).toBe('01/30');
  });
});
