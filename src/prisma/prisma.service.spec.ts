import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service.js';

describe('PrismaService', () => {
  let prismaService: PrismaService;

  beforeEach(() => {
    const configService = {
      get: vi
        .fn()
        .mockReturnValue(
          'postgresql://user:password@localhost:5432/helpcenter?schema=public',
        ),
    } as unknown as ConfigService;

    prismaService = new PrismaService(configService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('connects during module initialization', async () => {
    const connect = vi
      .spyOn(prismaService, '$connect')
      .mockResolvedValue(undefined);

    await prismaService.onModuleInit();

    expect(connect).toHaveBeenCalledOnce();
  });

  it('disconnects during module destruction', async () => {
    const disconnect = vi
      .spyOn(prismaService, '$disconnect')
      .mockResolvedValue(undefined);

    await prismaService.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('requires a database connection URL', () => {
    const configService = {
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;

    expect(() => new PrismaService(configService)).toThrow(
      'DATABASE_URL is required to initialize PrismaService',
    );
  });
});
