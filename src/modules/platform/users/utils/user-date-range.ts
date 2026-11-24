import { BadRequestException } from '@nestjs/common';

function day(value: string): number {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException('Invalid calendar date.');
  const utc = Date.parse(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(utc) ||
    new Date(utc).toISOString().slice(0, 10) !== value
  )
    throw new BadRequestException('Invalid calendar date.');
  return utc - 7 * 60 * 60 * 1000;
}

export function userDateRange(from?: string, to?: string) {
  const start = from === undefined ? undefined : day(from);
  const end = to === undefined ? undefined : day(to);
  if (start !== undefined && end !== undefined && start > end)
    throw new BadRequestException('Date range is reversed.');
  return {
    ...(start === undefined ? {} : { gte: new Date(start) }),
    ...(end === undefined ? {} : { lt: new Date(end + 24 * 60 * 60 * 1000) }),
  };
}
