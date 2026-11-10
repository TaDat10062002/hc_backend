import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service.js';
import { Public } from './common/authorization/authorization.decorators.js';

@Controller()
@ApiTags('General')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Kiểm tra API đang hoạt động' })
  @ApiOkResponse({ description: 'Thông điệp chào mừng.' })
  getHello(): string {
    return this.appService.getHello();
  }
}
