import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';
import { stubResponse } from '../utils/stub-response.js';

@Controller('workspace/chatbot')
@ApiTags('Workspace (stub) - Chatbot')
@ApiAuthorizationResponses()
export class ChatbotController {
  @Get('settings')
  @RequirePermissions('chatbot.settings.view')
  @ApiOperation({ summary: 'Cần quyền: chatbot.settings.view' })
  getSettings() {
    return stubResponse('chatbot.settings.view', ['chatbot.settings.view']);
  }

  @Patch('settings')
  @RequirePermissions('chatbot.settings.update')
  @ApiOperation({ summary: 'Cần quyền: chatbot.settings.update' })
  updateSettings() {
    return stubResponse('chatbot.settings.update', ['chatbot.settings.update']);
  }

  @Post('knowledge')
  @HttpCode(200)
  @RequirePermissions('chatbot.knowledge.manage')
  @ApiOperation({ summary: 'Cần quyền: chatbot.knowledge.manage' })
  manageKnowledge() {
    return stubResponse('chatbot.knowledge.manage', [
      'chatbot.knowledge.manage',
    ]);
  }

  @Get('conversations')
  @RequirePermissions('chatbot.conversation.read')
  @ApiOperation({ summary: 'Cần quyền: chatbot.conversation.read' })
  listConversations() {
    return stubResponse('chatbot.conversation.read', [
      'chatbot.conversation.read',
    ]);
  }

  @Delete('conversations/:id')
  @RequirePermissions('chatbot.conversation.delete')
  @ApiOperation({ summary: 'Cần quyền: chatbot.conversation.delete' })
  deleteConversation(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('chatbot.conversation.delete', [
      'chatbot.conversation.delete',
    ]);
  }

  @Get('analytics')
  @RequirePermissions('chatbot.analytics.read')
  @ApiOperation({ summary: 'Cần quyền: chatbot.analytics.read' })
  analytics() {
    return stubResponse('chatbot.analytics.read', ['chatbot.analytics.read']);
  }
}
