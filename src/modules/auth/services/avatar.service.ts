import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { StorageService } from '../../../infrastructure/storage/storage.service.js';
import { AuthErrorCode } from '../errors/auth-errors.js';

export const AVATAR_MAX_BYTES = 1024 * 1024;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const AVATAR_PATH_PATTERN = new RegExp(
  `^(tenants/${UUID}|platform)/users/${UUID}/${UUID}\\.(png|jpg)$`,
);

export interface UploadedAvatar {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

// Content is checked by magic bytes, not by the client-supplied MIME type.
function detectExtension(buffer: Buffer): 'png' | 'jpg' | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  )
    return 'png';
  if (
    buffer.length >= 3 &&
    buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
  )
    return 'jpg';
  return null;
}

/** Object path: tenants/{tenantId}/users/{userId}/{uuid}.{ext}; platform accounts use platform/users/... */
export function avatarObjectPath(
  tenantId: string | null,
  userId: string,
  ext: string,
) {
  const scope = tenantId ? `tenants/${tenantId}` : 'platform';
  return `${scope}/users/${userId}/${randomUUID()}.${ext}`;
}

@Injectable()
export class AvatarService {
  private readonly bucket: string;
  private readonly publicBase: string;

  constructor(
    private readonly storage: StorageService,
    config: ConfigService,
  ) {
    this.bucket = config.get<string>('AVATARS_BUCKET') || 'avatars';
    // Domain of this API; empty gives a relative URL that works through the frontend proxy.
    this.publicBase = (config.get<string>('BACKEND_PUBLIC_URL') ?? '').replace(
      /\/+$/,
      '',
    );
  }

  /** Validates the file and stores it; returns the object path saved in `avatar_url`. Does not touch the database. */
  async store(
    identity: { id: string; tenantId: string | null },
    file: UploadedAvatar,
  ): Promise<string> {
    if (file.size > AVATAR_MAX_BYTES) {
      throw new BadRequestException({
        code: AuthErrorCode.AVATAR_TOO_LARGE,
        message: 'Avatar must be 1MB or smaller',
      });
    }
    const ext = detectExtension(file.buffer);
    const allowed = ['image/jpeg', 'image/png'].includes(file.mimetype);
    if (!ext || !allowed) {
      throw new BadRequestException({
        code: AuthErrorCode.AVATAR_INVALID_TYPE,
        message: 'Avatar must be a JPG, JPEG or PNG image',
      });
    }
    const path = avatarObjectPath(identity.tenantId, identity.id, ext);
    await this.storage.upload(
      this.bucket,
      path,
      file.buffer,
      ext === 'png' ? 'image/png' : 'image/jpeg',
    );
    return path;
  }

  /** Best effort removal of a stored avatar by its object path. */
  async discard(path: string | null | undefined) {
    if (path) await this.storage.remove(this.bucket, path);
  }

  /** Turns the stored object path into the URL returned by the API: {BACKEND_PUBLIC_URL}/api/v1/avatars/{path}. */
  toUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    // Rows saved before paths were introduced still hold a full URL.
    if (/^https?:\/\//.test(path)) return path;
    return `${this.publicBase}/api/v1/avatars/${path}`;
  }

  /** Reads a stored avatar for GET /avatars/{path}. Only paths this service generates are served. */
  async read(path: string) {
    if (!AVATAR_PATH_PATTERN.test(path)) throw new NotFoundException();
    const file = await this.storage.download(this.bucket, path);
    if (!file) throw new NotFoundException();
    return file;
  }
}
