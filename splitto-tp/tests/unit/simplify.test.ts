import { describe, it, expect } from 'vitest';
import { simplifyDebts } from '../../src/domain/simplify';

describe('simplifyDebts', () => {
  it('returns no settlements for empty balances', () => {
    expect(simplifyDebts({})).toEqual([]);
  });
});
