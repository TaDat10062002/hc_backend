import {
  TenantRbacErrorCode,
  tenantRbacError,
} from '../errors/tenant-rbac-errors.js';
import { isUUID } from 'class-validator';
export interface RoleCursor {
  v: 1;
  tenantId: string;
  search: string;
  timestamp: string;
  id: string;
}
export function encodeRoleCursor(value: RoleCursor) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}
export function decodeRoleCursor(
  token: string | undefined,
  tenantId: string,
  search: string,
): RoleCursor | undefined {
  if (token === undefined) return;
  try {
    if (!token || token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token))
      throw new Error();
    const decoded = Buffer.from(token, 'base64url');
    if (decoded.toString('base64url') !== token) throw new Error();
    const value = JSON.parse(decoded.toString('utf8')) as RoleCursor;
    if (
      value.v !== 1 ||
      value.tenantId !== tenantId ||
      value.search !== search ||
      !isUUID(value.id) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(value.timestamp) ||
      Number(value.timestamp.slice(0, 4)) < 1 ||
      !Number.isFinite(Date.parse(value.timestamp)) ||
      new Date(value.timestamp).toISOString().slice(0, 19) !==
        value.timestamp.slice(0, 19)
    )
      throw new Error();
    return value;
  } catch {
    throw tenantRbacError(
      TenantRbacErrorCode.INVALID_CURSOR,
      'Invalid role cursor.',
      400,
    );
  }
}
