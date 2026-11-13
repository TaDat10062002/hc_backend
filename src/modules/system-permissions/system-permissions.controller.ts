import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResponseMessage } from '../../common/response/response-message.decorator.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

@Controller('system-permissions')
@ApiTags('System permissions')
export class SystemPermissionsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy toàn bộ danh mục quyền để tạo gói' })
  @ApiOkResponse({ description: 'Danh mục đầy đủ 36 quyền hệ thống.' })
  @ResponseMessage('Lấy danh mục quyền thành công')
  async findAll() {
    const permissions = await this.prisma.system_permissions.findMany({
      orderBy: [{ display_order: 'asc' }, { code: 'asc' }],
    });

    return permissions.map(
      ({ code, name, description, group_code, display_order }) => ({
        code,
        name,
        description,
        groupCode: group_code,
        displayOrder: display_order,
      }),
    );
  }
}
