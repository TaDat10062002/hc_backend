import { TenantErrorCode, tenantError } from '../errors/tenants-errors.js';

export interface TenantCursor {
  v: 1;
  t: string;
  id: string;
}

export function encodeTenantCursor(t: string, id: string): string {
  return Buffer.from(JSON.stringify({ v: 1, t, id })).toString('base64url');
}

export function decodeTenantCursor(token: string): TenantCursor {
  try {
    if (token.length > 512 || !/^[A-Za-z0-9_-]+$/.test(token))
      throw new Error();
    const buffer = Buffer.from(token, 'base64url');
    if (buffer.toString('base64url') !== token) throw new Error();
    const value: unknown = JSON.parse(buffer.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error();
    const row = value as Record<string, unknown>;
    if (
      Object.keys(row).sort().join(',') !== 'id,t,v' ||
      row.v !== 1 ||
      typeof row.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        row.id,
      ) ||
      typeof row.t !== 'string' ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(row.t)
    )
      throw new Error();
    const parsed = new Date(row.t);
    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 19) !== row.t.slice(0, 19)
    )
      throw new Error();
    return row as unknown as TenantCursor;
  } catch {
    throw tenantError(
      TenantErrorCode.INVALID_CURSOR,
      'Invalid tenant cursor.',
      400,
    );
  }
}
