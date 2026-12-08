import { Module } from '@nestjs/common';
import { ArticlesModule } from './articles/articles.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { SectionsModule } from './sections/sections.module.js';
import { MediaModule } from './media/media.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { ChatbotModule } from './chatbot/chatbot.module.js';
import { TenantSettingsModule } from './tenant-settings/tenant-settings.module.js';

@Module({
  imports: [
    ArticlesModule,
    CategoriesModule,
    SectionsModule,
    MediaModule,
    ReviewsModule,
    ChatbotModule,
    TenantSettingsModule,
  ],
})
export class WorkspaceModule {}
