import { Prisma } from '../../../../generated/prisma/client.js';
import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import {
  UsersRepository,
  tenantUserScope,
  userSelect,
} from '../users.repository.js';

import type { UpdateUserDto } from '../dto/update-user.dto.js';
type UserWrite =
  | {
      kind: 'create';
      name: string;
      email: string;
      tenant_id: string;
      role_id: string;
      password_hash: string;
    }
  | { kind: 'update'; data: UpdateUserDto }
  | { kind: 'status'; status: 'ACTIVE' | 'INACTIVE' }
  | { kind: 'delete' }
  | { kind: 'restore' }
  | { kind: 'password'; password_hash: string };

function perform(
  repository: UsersRepository,
  operation: UserWrite,
  id?: string,
) {
  switch (operation.kind) {
    case 'create':
      return repository.create('platform', operation);
    case 'update':
      return repository.update('platform', id!, operation.data);
    case 'status':
      return repository.setStatus('platform', id!, operation.status);
    case 'delete':
      return repository.delete('platform', id!);
    case 'restore':
      return repository.restore('platform', id!);
    case 'password':
      return repository.updatePassword('platform', id!, operation.password_hash);
  }
}
const id = '11111111-1111-4111-8111-111111111111';
const tenant = '22222222-2222-4222-8222-222222222222';
const target = '33333333-3333-4333-8333-333333333333';
const pkg = '44444444-4444-4444-8444-444444444444';
const editorRoleId = '55555555-5555-4555-8555-555555555555';
const adminRoleId = '66666666-6666-4666-8666-666666666666';
const row = () => ({
  id,
  tenant_id: tenant,
  roles: { code: 'EDITOR' },
  name: 'An',
  email: 'an@example.com',
  status: 'ACTIVE',
  avatar_url: null,
  created_at: new Date(),
  updated_at: new Date(),
});
const create = {
  kind: 'create',
  name: 'An',
  email: 'an@example.com',
  tenant_id: tenant,
  role_id: editorRoleId,
  password_hash: 'test-hash',
} as const;

describe('UsersRepository (mock transactions; no database)', () => {
  let current: ReturnType<typeof row> | null;
  let competingAdmin: { id: string } | null;
  const tx = {
    $queryRaw: vi.fn(),
    users: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    tenants: { findUnique: vi.fn() },
    tenant_registrations: { findUnique: vi.fn() },
    packages: { findUnique: vi.fn() },
    roles: { findFirst: vi.fn() },
  };
  const transaction = vi.fn();
  const repository = new UsersRepository({
    ...tx,
    $transaction: transaction,
  } as unknown as PrismaService);
  beforeEach(() => {
    vi.resetAllMocks();
    current = row();
    competingAdmin = null;
    tx.$queryRaw.mockResolvedValue([]);
    tx.users.findFirst.mockImplementation(async (args) =>
      Object.keys(args.select).length === 1 ? competingAdmin : current,
    );
    tx.users.count.mockResolvedValue(9);
    tx.users.create.mockResolvedValue(row());
    tx.users.update.mockResolvedValue(row());
    tx.tenants.findUnique.mockResolvedValue({ id: tenant, status: 'ACTIVE' });
    tx.tenant_registrations.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      package_id: pkg,
    });
    tx.packages.findUnique.mockResolvedValue({ id: pkg, max_users: 10 });
    tx.roles.findFirst.mockImplementation(async ({ where }) => {
      const code = where.id === adminRoleId ? 'ADMIN' : (where.code ?? 'EDITOR');
      return { id: code === 'ADMIN' ? adminRoleId : editorRoleId, code };
    });
    transaction.mockImplementation(async (callback) =>
      typeof callback === 'function' ? callback(tx) : Promise.all(callback),
    );
  });

  it('limits every read to tenant accounts, retaining null roles while excluding SUPERADMIN', async () => {
    await repository.findById('platform', id);
    expect(tx.users.findFirst).toHaveBeenCalledWith({
      where: { AND: [tenantUserScope, { id }] },
      select: userSelect,
    });
    expect(tenantUserScope).toEqual({
      tenant_id: { not: null },
      OR: [
        { roles: { is: null } },
        { roles: { is: { code: { not: 'SUPERADMIN' } } } },
      ],
    });
    expect(userSelect).not.toHaveProperty('password_hash');
  });

  it('counts RETAINED users towards the limit on create and restore', async () => {
    await perform(repository, create);
    current = { ...row(), status: 'DELETED' };
    await perform(repository, { kind: 'restore' }, id);
    expect(tx.users.count.mock.calls).toHaveLength(2);
    for (const [args] of tx.users.count.mock.calls)
      expect(args.where.status).toEqual({
        in: ['ACTIVE', 'INACTIVE', 'RETAINED'],
      });
  });

  it('shares combined filters for items/count, with stable descending order and offset', async () => {
    tx.users.findMany.mockResolvedValue([row()]);
    const filter = { status: 'DELETED' as const, tenant_id: tenant };
    await repository.list('platform', 2, 10, filter);
    const args = tx.users.findMany.mock.calls[0][0];
    expect(args).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    expect(tx.users.count).toHaveBeenCalledWith({ where: args.where });
    expect(args.where.AND).toEqual([tenantUserScope, filter]);
  });

  it('creates with one remaining slot, role lookup and only a hash in persisted data', async () => {
    await perform(repository, create);
    expect(tx.roles.findFirst).toHaveBeenCalledWith({
      where: {
        id: editorRoleId,
        OR: [{ tenant_id: tenant }, { tenant_id: null }],
      },
      select: { id: true, code: true },
    });
    expect(tx.users.create).toHaveBeenCalledWith({
      data: {
        name: 'An',
        email: 'an@example.com',
        tenant_id: tenant,
        role_id: editorRoleId,
        password_hash: 'test-hash',
        status: 'ACTIVE',
      },
      select: userSelect,
    });
  });

  it('uses the shared ADMIN role when creating an admin', async () => {
    await perform(repository, { ...create, role_id: adminRoleId });
    expect(tx.roles.findFirst).toHaveBeenCalledWith({
      where: {
        id: adminRoleId,
        OR: [{ tenant_id: tenant }, { tenant_id: null }],
      },
      select: { id: true, code: true },
    });
    expect(tx.users.create.mock.lastCall?.[0].data.role_id).toBe(adminRoleId);
    expect(tx.users.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenant_id: tenant, status: 'ACTIVE', roles: { is: { code: 'ADMIN' } } },
    }));
  });

  it('creates with the selected custom role and reads it inside the admission transaction', async () => {
    const roleId = '77777777-7777-4777-8777-777777777777';
    tx.roles.findFirst.mockResolvedValue({ id: roleId, code: 'SUPPORT' });
    await perform(repository, { ...create, role_id: roleId });
    expect(tx.users.create.mock.lastCall?.[0].data).toMatchObject({
      tenant_id: tenant, role_id: roleId, status: 'ACTIVE',
    });
    expect(tx.users.findFirst).not.toHaveBeenCalled();
    expect(transaction).toHaveBeenCalledOnce();
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.roles.findFirst.mock.invocationCallOrder[0]);
    expect(tx.users.count.mock.invocationCallOrder[0]).toBeLessThan(tx.roles.findFirst.mock.invocationCallOrder[0]);
    expect(tx.roles.findFirst.mock.invocationCallOrder[0]).toBeLessThan(tx.users.create.mock.invocationCallOrder[0]);
  });

  it('returns 404 for a missing or out-of-scope role without writing', async () => {
    tx.roles.findFirst.mockResolvedValue(null);
    await expect(perform(repository, create)).rejects.toMatchObject({ status: 404 });
    expect(tx.users.create).not.toHaveBeenCalled();
  });

  it('rejects the SUPERADMIN role without writing', async () => {
    tx.roles.findFirst.mockResolvedValue({ id: editorRoleId, code: 'SUPERADMIN' });
    await expect(perform(repository, create)).rejects.toMatchObject({ status: 400 });
    expect(tx.users.create).not.toHaveBeenCalled();
  });

  it.each(['create', 'restore'] as const)(
    'rejects %s into a full or over-limit tenant without writing',
    async (kind) => {
      if (kind === 'restore') current!.status = 'DELETED';
      for (const count of [10, 11]) {
        tx.users.count.mockResolvedValue(count);
        const op =
          kind === 'create'
            ? create
            : { kind: 'restore' as const };
        await expect(
          perform(repository, op, kind === 'create' ? undefined : id),
        ).rejects.toThrow('limit');
      }
      expect(tx.users.create).not.toHaveBeenCalled();
      expect(tx.users.update).not.toHaveBeenCalled();
    },
  );

  it.each([
    'missing',
    'INACTIVE',
    'DELETED',
    'EXCEEDED',
    'no-registration',
    'PENDING',
    'no-package',
  ] as const)('rejects admission for %s target', async (state) => {
    if (state === 'missing') tx.tenants.findUnique.mockResolvedValue(null);
    if (state === 'INACTIVE' || state === 'DELETED' || state === 'EXCEEDED')
      tx.tenants.findUnique.mockResolvedValue({ status: state });
    if (state === 'no-registration')
      tx.tenant_registrations.findUnique.mockResolvedValue(null);
    if (state === 'PENDING')
      tx.tenant_registrations.findUnique.mockResolvedValue({
        status: 'PENDING',
        package_id: pkg,
      });
    if (state === 'no-package') tx.packages.findUnique.mockResolvedValue(null);
    await expect(perform(repository, create)).rejects.toThrow();
    expect(tx.users.create).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'EDITOR', 'SUPPORT', null])('preserves tenant on every lifecycle operation for role %s', async (role) => {
    current = { ...row(), roles: role === null ? null : { code: role } } as unknown as ReturnType<typeof row>;
    await repository.setStatus('platform', id, 'INACTIVE');
    await repository.updatePassword('platform', id, 'test-hash');
    await repository.delete('platform', id);
    current!.status = 'DELETED';
    await repository.restore('platform', id);
    expect(tx.users.update).toHaveBeenCalledTimes(4);
    for (const [args] of tx.users.update.mock.calls) {
      expect(args.data).not.toHaveProperty('tenant_id');
      expect(args.data).not.toHaveProperty('role_id');
    }
  });

  it('does not enforce admission on same-tenant edits or ACTIVE/INACTIVE changes', async () => {
    tx.users.count.mockResolvedValue(100);
    tx.tenants.findUnique.mockResolvedValue({ status: 'INACTIVE' });
    await perform(
      repository,
      { kind: 'update', data: { name: 'New' } },
      id,
    );
    await perform(repository, { kind: 'status', status: 'INACTIVE' }, id);
    expect(tx.users.count).not.toHaveBeenCalled();
    expect(tx.tenants.findUnique).not.toHaveBeenCalled();
    expect(tx.users.update.mock.calls[0][0].data).toEqual({
      name: 'New',
      updated_at: expect.any(Date),
    });
  });

  it.each(['create', 'promote', 'activate', 'restore'] as const)(
    'rejects a competing ACTIVE ADMIN on %s',
    async (kind) => {
      competingAdmin = { id: 'other' };
      current!.roles.code = 'ADMIN';
      if (kind === 'activate') current!.status = 'INACTIVE';
      if (kind === 'restore') current!.status = 'DELETED';
      const op =
        kind === 'create'
          ? { ...create, role_id: adminRoleId }
          : kind === 'promote'
            ? { kind: 'update' as const, data: { role_id: adminRoleId } }
            : kind === 'activate'
              ? { kind: 'status' as const, status: 'ACTIVE' as const }
              : { kind: 'restore' as const };
      await expect(
        perform(repository, op, kind === 'create' ? undefined : id),
      ).rejects.toThrow('ACTIVE ADMIN');
      expect(tx.users.create).not.toHaveBeenCalled();
      expect(tx.users.update).not.toHaveBeenCalled();
    },
  );

  it('changes the role using a role of the same tenant or a system role', async () => {
    await perform(
      repository,
      { kind: 'update', data: { role_id: adminRoleId } },
      id,
    );
    expect(tx.roles.findFirst).toHaveBeenCalledWith({
      where: {
        id: adminRoleId,
        OR: [{ tenant_id: tenant }, { tenant_id: null }],
      },
      select: { id: true, code: true },
    });
    expect(tx.users.update.mock.lastCall?.[0].data).toMatchObject({
      role_id: adminRoleId,
    });
  });

  it('rejects promoting to ADMIN when another ADMIN is ACTIVE', async () => {
    competingAdmin = { id: 'other' };
    await expect(
      perform(repository, { kind: 'update', data: { role_id: adminRoleId } }, id),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.users.update).not.toHaveBeenCalled();
  });

  it.each([
    [null, 404],
    [{ id: editorRoleId, code: 'SUPERADMIN' }, 400],
  ])('rejects updating to role %j without writing', async (role, status) => {
    tx.roles.findFirst.mockResolvedValue(role);
    await expect(
      perform(repository, { kind: 'update', data: { role_id: editorRoleId } }, id),
    ).rejects.toMatchObject({ status });
    expect(tx.users.update).not.toHaveBeenCalled();
  });

  it('changes the role of a DELETED ADMIN without restoring it', async () => {
    current!.status = 'DELETED';
    current!.roles.code = 'ADMIN';
    await perform(
      repository,
      { kind: 'update', data: { role_id: editorRoleId } },
      id,
    );
    expect(tx.users.update.mock.lastCall?.[0].data).toEqual({
      role_id: editorRoleId,
      updated_at: expect.any(Date),
    });
  });

  it('rejects renaming a DELETED ADMIN, even with a new role', async () => {
    current!.status = 'DELETED';
    current!.roles.code = 'ADMIN';
    await expect(
      perform(
        repository,
        { kind: 'update', data: { name: 'New', role_id: editorRoleId } },
        id,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.users.update).not.toHaveBeenCalled();
  });

  it('excludes the edited ADMIN itself and permits editing its information', async () => {
    current!.roles.code = 'ADMIN';
    await perform(
      repository,
      { kind: 'update', data: { name: 'New' } },
      id,
    );
    expect(tx.users.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: id } }),
      }),
    );
    expect(tx.users.update.mock.calls[0][0].data).toEqual({
      name: 'New',
      updated_at: expect.any(Date),
    });
  });

  it.each(['update', 'status', 'delete', 'password'] as const)(
    'rejects %s on DELETED',
    async (kind) => {
      current!.status = 'DELETED';
      const op =
        kind === 'update'
          ? { kind, data: { name: 'New' } }
          : kind === 'status'
            ? { kind, status: 'ACTIVE' as const }
            : kind === 'password'
              ? { kind, password_hash: 'hash' }
              : { kind };
      await expect(perform(repository, op, id)).rejects.toThrow('status');
      expect(tx.users.update).not.toHaveBeenCalled();
    },
  );

  it('soft deletes with an updated timestamp, keeps links, and restores only DELETED to ACTIVE', async () => {
    await perform(repository, { kind: 'delete' }, id);
    expect(tx.users.update.mock.calls[0][0].data).toEqual({
      status: 'DELETED',
      updated_at: expect.any(Date),
    });
    await expect(perform(repository, { kind: 'restore' }, id)).rejects.toThrow(
      'status',
    );
    current!.status = 'DELETED';
    await perform(repository, { kind: 'restore' }, id);
    expect(tx.users.update.mock.lastCall?.[0].data).toEqual({
      status: 'ACTIVE',
      updated_at: expect.any(Date),
    });
  });

  it('rejects missing/out-of-scope users before acquiring locks', async () => {
    current = null;
    await expect(perform(repository, { kind: 'restore' }, id)).rejects.toThrow(
      'User not found',
    );
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('changes password only for non-deleted users without changing status, role or tenant', async () => {
    current!.status = 'INACTIVE';
    await perform(repository, { kind: 'password', password_hash: 'hash' }, id);
    expect(tx.users.update.mock.calls[0][0].data).toEqual({
      password_hash: 'hash',
      updated_at: expect.any(Date),
    });
  });

  it('rolls back and retries with refreshed tenants when the user moved before locking', async () => {
    const moved = { ...row(), tenant_id: target };
    tx.users.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(moved)
      .mockResolvedValue(moved);
    await perform(repository, { kind: 'status', status: 'INACTIVE' }, id);
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw.mock.calls[3][0].values).toEqual([target]);
    expect(tx.users.update).toHaveBeenCalledOnce();
  });

  it('bounds transaction-conflict retries', async () => {
    transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('conflict', {
        code: 'P2034',
        clientVersion: '7',
      }),
    );
    await expect(perform(repository, create)).rejects.toThrow('concurrently');
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it.each(['create', 'restore'] as const)(
    'rechecks the last slot for two queued %s requests (mock scheduling only)',
    async (kind) => {
      if (kind === 'restore') current!.status = 'DELETED';
      let occupied = 9;
      let queue = Promise.resolve();
      transaction.mockImplementation((callback) => {
        const result = queue.then(() => callback(tx));
        queue = result.then(
          () => undefined,
          () => undefined,
        );
        return result;
      });
      tx.users.count.mockImplementation(async () => occupied);
      tx.users.create.mockImplementation(async () => {
        occupied++;
        return row();
      });
      tx.users.update.mockImplementation(async () => {
        occupied++;
        return row();
      });
      const op =
        kind === 'create'
          ? create
          : { kind: 'restore' as const };
      const results = await Promise.allSettled([
        perform(repository, op, kind === 'create' ? undefined : id),
        perform(repository, op, kind === 'create' ? undefined : id),
      ]);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
      expect((results[1] as PromiseRejectedResult).reason.getStatus()).toBe(
        409,
      );
      expect(occupied).toBe(10);
    },
  );

  it.each(['create', 'promote', 'activate', 'restore'] as const)(
    'rechecks ADMIN on two queued %s requests (mock scheduling only)',
    async (kind) => {
      current!.roles.code = 'ADMIN';
      if (kind === 'restore') current!.status = 'DELETED';
      if (kind === 'activate') current!.status = 'INACTIVE';
      let queue = Promise.resolve();
      transaction.mockImplementation((callback) => {
        const result = queue.then(() => callback(tx));
        queue = result.then(
          () => undefined,
          () => undefined,
        );
        return result;
      });
      const save = async () => {
        competingAdmin = { id: 'saved-admin' };
        return row();
      };
      tx.users.create.mockImplementation(save);
      tx.users.update.mockImplementation(save);
      const op =
        kind === 'create'
          ? { ...create, role_id: adminRoleId }
          : kind === 'promote'
            ? { kind: 'update' as const, data: { role_id: adminRoleId } }
            : kind === 'activate'
              ? { kind: 'status' as const, status: 'ACTIVE' as const }
              : { kind: 'restore' as const };
      const results = await Promise.allSettled([
        perform(repository, op, kind === 'create' ? undefined : id),
        perform(repository, op, kind === 'create' ? undefined : id),
      ]);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
      expect((results[1] as PromiseRejectedResult).reason.getStatus()).toBe(
        409,
      );
    },
  );
});
