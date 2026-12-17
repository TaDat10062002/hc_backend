import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client?: SupabaseClient;

  constructor(private readonly config: ConfigService) {}

  private get supabase(): SupabaseClient {
    if (this.client) return this.client;
    const url = this.config.get<string>('SUPABASE_URL');
    const key = this.config.get<string>('SUPABASE_SECRET_KEY');
    if (!url || !key) {
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'Storage is not configured',
      });
    }
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return this.client;
  }

  /** Uploads a file to `bucket` at `path`. */
  async upload(
    bucket: string,
    path: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    const { error } = await this.supabase.storage
      .from(bucket)
      .upload(path, body, {
        contentType,
        upsert: false,
        cacheControl: '31536000',
      });
    if (error) {
      this.logger.error(`Upload to ${bucket}/${path} failed: ${error.message}`);
      throw new ServiceUnavailableException({
        code: 'STORAGE_UNAVAILABLE',
        message: 'Storage is unavailable',
      });
    }
  }

  /** Downloads an object; returns null when it does not exist. */
  async download(
    bucket: string,
    path: string,
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const { data, error } = await this.supabase.storage
      .from(bucket)
      .download(path);
    if (error || !data) return null;
    return {
      buffer: Buffer.from(await data.arrayBuffer()),
      contentType: data.type || 'application/octet-stream',
    };
  }

  /** Best effort: removes an object. */
  async remove(bucket: string, path: string): Promise<void> {
    const { error } = await this.supabase.storage.from(bucket).remove([path]);
    if (error) {
      this.logger.warn(`Could not remove ${bucket}/${path}: ${error.message}`);
    }
  }
}
