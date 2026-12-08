import { canAccess } from '../utils/account-access.js';

describe('canAccess', () => {
  it.each([
    [null, 'ACTIVE', 'SUPERADMIN', true],
    ['ACTIVE', 'ACTIVE', null, true],
    ['ACTIVE', 'RETAINED', null, false],
    ['ACTIVE', 'INACTIVE', 'ADMIN', false],
    ['ACTIVE', 'DELETED', null, false],
    ['EXCEEDED', 'ACTIVE', 'ADMIN', true],
    ['EXCEEDED', 'RETAINED', null, true],
    ['EXCEEDED', 'ACTIVE', 'EDITOR', false],
    ['EXCEEDED', 'INACTIVE', 'ADMIN', false],
    ['INACTIVE', 'ACTIVE', 'ADMIN', false],
    ['DELETED', 'RETAINED', null, false],
  ])('tenant %s, user %s, role %s -> %s', (tenant, user, role, allowed) => {
    expect(canAccess(tenant, user, role)).toBe(allowed);
  });
});
