import { isValidCpf, maskDocument, maskName, normalizeLookupKey, normalizePhone } from './pix-keys';

describe('Pix key helpers', () => {
  it('validates CPF check digits', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224724')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('1234')).toBe(false);
  });

  it('requires international format for phone keys', () => {
    expect(normalizePhone('+55 (11) 98888-7777')).toBe('+5511988887777');
    expect(normalizePhone('11988887777')).toBeNull();
    expect(normalizePhone('+123')).toBeNull();
  });

  it('normalizes keys typed by a payer to their stored form', () => {
    expect(normalizeLookupKey(' Ana@Nyx.Test ')).toBe('ana@nyx.test');
    expect(normalizeLookupKey('529.982.247-25')).toBe('52998224725');
    expect(normalizeLookupKey('+55 11 98888-7777')).toBe('+5511988887777');
    expect(normalizeLookupKey('F81D4FAE-7DEC-41D0-A765-00A0C91E6BF6')).toBe(
      'f81d4fae-7dec-41d0-a765-00a0c91e6bf6',
    );
  });

  it('masks recipient data shown before a transfer', () => {
    expect(maskName('Ana Maria Souza')).toBe('Ana S***');
    expect(maskName('Ana')).toBe('Ana***');
    expect(maskDocument('529.982.247-25')).toBe('***.982.247-**');
  });
});
