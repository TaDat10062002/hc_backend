import { IS_PUBLIC_KEY, Public } from '../decorators/public.decorator.js';
import {
  ANY_PERMISSION_KEY,
  RequireAnyPermission,
} from '../decorators/require-any-permission.decorator.js';
import {
  ALL_PERMISSIONS_KEY,
  RequirePermissions,
} from '../decorators/require-permissions.decorator.js';
import { Roles, ROLES_KEY } from '../decorators/roles.decorator.js';

describe('Authorization decorators', () => {
  it.each([
    [Public(), IS_PUBLIC_KEY, true],
    [Roles('ADMIN'), ROLES_KEY, ['ADMIN']],
    [RequirePermissions('a', 'b'), ALL_PERMISSIONS_KEY, ['a', 'b']],
    [RequireAnyPermission('a', 'b'), ANY_PERMISSION_KEY, ['a', 'b']],
  ])('stores its metadata (%#)', (decorator, key, value) => {
    class Target {}
    decorator(Target);
    expect(Reflect.getMetadata(key, Target)).toEqual(value);
  });
});
