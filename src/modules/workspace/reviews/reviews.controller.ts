import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireAnyPermission } from '../../auth/decorators/require-any-permission.decorator.js';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';
import { stubResponse } from '../utils/stub-response.js';

@Controller('workspace/reviews')
@ApiTags('Workspace (stub) - Reviews')
@ApiAuthorizationResponses()
export class ReviewsController {
  @Get('queue')
  @RequirePermissions('review.queue.read')
  @ApiOperation({ summary: 'Cần quyền: review.queue.read' })
  queue() {
    return stubResponse('review.queue.read', ['review.queue.read']);
  }

  @Post('articles/:id/submit')
  @HttpCode(200)
  @RequireAnyPermission('review.submit.own', 'review.submit.all')
  @ApiOperation({
    summary: 'Cần một trong: review.submit.own, review.submit.all',
  })
  submit(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('review.submit', [
      'review.submit.own',
      'review.submit.all',
    ]);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @RequirePermissions('review.decide')
  @ApiOperation({ summary: 'Cần quyền: review.decide' })
  decide(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('review.decide', ['review.decide']);
  }
}
