import { userDateRange } from '../utils/user-date-range.js';

describe('Vietnam calendar date bounds', () => {
  it('uses an exclusive next midnight so PostgreSQL microseconds at the end of day are included', () => {
    expect(userDateRange('2026-11-20', '2026-11-20')).toEqual({
      gte: new Date('2026-11-19T17:00:00Z'),
      lt: new Date('2026-11-20T17:00:00Z'),
    });
  });
  it('accepts leap dates and one-sided ranges across month/year boundaries', () => {
    expect(userDateRange('2024-02-29')).toEqual({
      gte: new Date('2024-02-28T17:00:00Z'),
    });
    expect(userDateRange(undefined, '2026-12-31')).toEqual({
      lt: new Date('2026-12-31T17:00:00Z'),
    });
  });
  it.each([
    '2026-02-29',
    '2026-04-31',
    '2026-13-01',
    '0000-01-01',
    '20-01-01',
    '',
  ])('rejects invalid calendar day %s', (value) => {
    expect(() => userDateRange(value)).toThrow();
  });
  it('rejects reversed ranges', () =>
    expect(() => userDateRange('2026-11-21', '2026-11-20')).toThrow());
});
