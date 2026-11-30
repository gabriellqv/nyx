import {
  accountCheckDigit,
  generateAccountNumber,
  isAccountNumberCollision,
  withUniqueAccountNumber,
} from './account-number';

describe('account numbers', () => {
  it('generates branch, six digits, and a matching check digit', () => {
    for (let index = 0; index < 200; index += 1) {
      const accountNumber = generateAccountNumber();
      const match = /^0001-(\d{6})-(\d)$/.exec(accountNumber);
      expect(match).not.toBeNull();
      expect(accountCheckDigit('0001', match?.[1] ?? '')).toBe(match?.[2]);
    }
  });

  it('detects a typing mistake in the account number', () => {
    expect(accountCheckDigit('0001', '123456')).not.toBe(accountCheckDigit('0001', '123465'));
  });

  it('retries only on account number collisions', async () => {
    const collision = Object.assign(new Error('unique'), {
      code: 'P2002',
      meta: { target: ['account_number'] },
    });
    let calls = 0;
    const result = await withUniqueAccountNumber(async accountNumber => {
      calls += 1;
      if (calls < 3) throw collision;
      return accountNumber;
    });
    expect(calls).toBe(3);
    expect(result).toMatch(/^0001-\d{6}-\d$/);

    const otherConflict = Object.assign(new Error('unique'), {
      code: 'P2002',
      meta: { target: ['email'] },
    });
    expect(isAccountNumberCollision(otherConflict)).toBe(false);
    await expect(
      withUniqueAccountNumber(async () => {
        throw otherConflict;
      }),
    ).rejects.toBe(otherConflict);
  });
});
