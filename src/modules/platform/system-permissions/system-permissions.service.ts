import { Injectable } from '@nestjs/common';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { SystemPermissionsRepository } from './system-permissions.repository.js';

const CATALOG_CACHE_KEY = 'system-permissions:catalog:v6';
const CATALOG_CACHE_TTL_SECONDS = 24 * 60 * 60;

export interface CatalogItem {
  code: string;
  name: string;
  description: string;
  groupCode: string;
  displayOrder: number;
}

@Injectable()
export class SystemPermissionsService {
  constructor(
    private readonly repository: SystemPermissionsRepository,
    private readonly redis: RedisService,
  ) {}

  async findAll(): Promise<CatalogItem[]> {
    const cached = await this.redis.client.get(CATALOG_CACHE_KEY);
    if (cached)
      return (JSON.parse(cached) as { permissions: CatalogItem[] }).permissions;

    const permissions = await this.repository.findAll();
    const catalog = permissions.map(
      ({ code, name, description, group_code, display_order }) => ({
        code,
        name,
        description,
        groupCode: group_code,
        displayOrder: display_order,
        checked: false,
      }),
    );
    await this.redis.client.set(
      CATALOG_CACHE_KEY,
      JSON.stringify({ permissions: catalog }, null, 2),
      { EX: CATALOG_CACHE_TTL_SECONDS },
    );
    return catalog;
  }
}
