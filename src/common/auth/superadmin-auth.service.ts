import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

@Injectable()
export class SuperadminAuthService {
  constructor(private readonly prisma: PrismaService) {}

  async authorize(userId: string | undefined, resource: string): Promise<void> {
    if (!userId)
      throw new UnauthorizedException(`Sign in to manage ${resource}.`);
    const user = await this.prisma.users.findUnique({
      where: { id: userId },
      select: { status: true, roles: { select: { code: true } } },
    });
    if (!user)
      throw new UnauthorizedException(
        'Your session is no longer valid. Please sign in again.',
      );
    if (user.status !== 'ACTIVE')
      throw new UnauthorizedException(
        'Your account is inactive. Please contact an administrator.',
      );
    if (user.roles?.code !== 'SUPERADMIN')
      throw new ForbiddenException(
        `Only SUPERADMIN accounts can manage ${resource}.`,
      );
  }
}
