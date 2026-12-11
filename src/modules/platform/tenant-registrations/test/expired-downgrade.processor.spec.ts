import { Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { ExpiredDowngradeProcessor } from '../processors/expired-downgrade.processor.js';
import { TenantRegistrationsService } from '../tenant-registrations.service.js';

describe('ExpiredDowngradeProcessor', () => {
  const upsertJobScheduler = vi.fn();
  const addBulk = vi.fn();
  const findExpiredIds = vi.fn();
  const downgradeExpired = vi.fn();
  const markDowngradeFailed = vi.fn();
  const processor = new ExpiredDowngradeProcessor(
    { upsertJobScheduler, addBulk } as unknown as Queue,
    {
      findExpiredIds,
      downgradeExpired,
      markDowngradeFailed,
    } as unknown as TenantRegistrationsService,
  );
  const job = (name: string, attemptsMade = 0) =>
    ({
      id: 'job',
      name,
      data: { id: 'a' },
      attemptsMade,
      opts: { attempts: 3 },
    }) as unknown as Job<{ id: string }>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('schedules the scan every 60 seconds', async () => {
    await processor.onModuleInit();
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'scan-expired',
      { every: 60_000 },
      { name: 'scan' },
    );
  });

  it('queues one deduplicated job per overdue registration', async () => {
    findExpiredIds.mockResolvedValue(['a', 'b']);
    await processor.process(job('scan'));
    expect(addBulk).toHaveBeenCalledWith(
      ['a', 'b'].map((id) => ({
        name: 'downgrade',
        data: { id },
        opts: {
          jobId: `downgrade-${id}`,
          removeOnComplete: true,
          removeOnFail: true,
        },
      })),
    );
    expect(downgradeExpired).not.toHaveBeenCalled();
  });

  it('downgrades the registration of a downgrade job', async () => {
    await processor.process(job('downgrade'));
    expect(downgradeExpired).toHaveBeenCalledWith('a');
    expect(findExpiredIds).not.toHaveBeenCalled();
  });

  it('marks the registration only after the third failed attempt', async () => {
    await processor.onFailed(job('downgrade', 1), new Error('x'));
    await processor.onFailed(job('downgrade', 2), new Error('x'));
    await processor.onFailed(job('scan', 3), new Error('x'));
    expect(markDowngradeFailed).not.toHaveBeenCalled();
    await processor.onFailed(job('downgrade', 3), new Error('x'));
    expect(markDowngradeFailed).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('does not throw when the mark cannot be saved', async () => {
    markDowngradeFailed.mockRejectedValue(new Error('db down'));
    await expect(
      processor.onFailed(job('downgrade', 3), new Error('x')),
    ).resolves.toBeUndefined();
  });
});
