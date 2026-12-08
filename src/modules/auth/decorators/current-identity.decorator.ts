import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Identity } from '../auth.service.js';

// The identity the authorization guard loaded for this request.
export const CurrentIdentity = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ identity: Identity }>().identity,
);
