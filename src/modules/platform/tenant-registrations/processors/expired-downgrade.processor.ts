import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { TenantRegistrationsService } from '../tenant-registrations.service.js';

export const EXPIRED_DOWNGRADE_QUEUE = 'expired-package-downgrade';
const SCAN_INTERVAL_MS = 60_000;

// Job "scan" chạy định kỳ, tạo một job "downgrade" cho mỗi đăng ký Pro quá hạn.
@Processor(EXPIRED_DOWNGRADE_QUEUE)
export class ExpiredDowngradeProcessor
  extends WorkerHost
  implements OnModuleInit
{
  private readonly logger = new Logger(ExpiredDowngradeProcessor.name);

  constructor(
    @InjectQueue(EXPIRED_DOWNGRADE_QUEUE) private readonly queue: Queue,
    private readonly service: TenantRegistrationsService,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    // Id cố định nên khởi động lại hoặc chạy nhiều instance vẫn chỉ có một lịch.
    await this.queue.upsertJobScheduler(
      'scan-expired',
      { every: SCAN_INTERVAL_MS },
      { name: 'scan' },
    );
  }

  async process(job: Job<{ id: string }>): Promise<void> {
    if (job.name === 'downgrade') {
      await this.service.downgradeExpired(job.data.id);
      return;
    }
    const ids = await this.service.findExpiredIds();
    await this.queue.addBulk(
      ids.map((id) => ({
        name: 'downgrade',
        data: { id },
        // jobId chống thêm trùng; xóa job đã xong để jobId không chặn lần sau.
        opts: {
          jobId: `downgrade-${id}`,
          removeOnComplete: true,
          removeOnFail: true,
        },
      })),
    );
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<{ id: string }> | undefined, error: Error) {
    if (!job) return;
    this.logger.error(
      `Job ${job.id} failed (attempt ${job.attemptsMade}): ${error.message}`,
    );
    if (job.name !== 'downgrade') return;
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    try {
      await this.service.markDowngradeFailed(job.data.id);
    } catch (cause) {
      // Không đánh dấu được thì lượt quét sau sẽ thử lại.
      this.logger.error(
        `Unable to mark registration ${job.data.id}: ${(cause as Error).message}`,
      );
    }
  }
}
