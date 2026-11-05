import { Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
class FeatureService {
  constructor(private readonly prisma: PrismaService) {}

  findUsers() {
    return this.prisma.users.findMany();
  }
}

describe('PrismaModule', () => {
  it('provides PrismaService to importing feature modules', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'user-1' }]);
    const prismaMock = { users: { findMany } };
    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [FeatureService],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();
    const featureService = moduleRef.get(FeatureService);

    await expect(featureService.findUsers()).resolves.toEqual([
      { id: 'user-1' },
    ]);
    expect(findMany).toHaveBeenCalledOnce();

    await moduleRef.close();
  });
});
