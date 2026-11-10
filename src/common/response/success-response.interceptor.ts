import {
  Injectable,
  NestInterceptor,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';

export interface ApiResponse<T> {
  success: true;
  data: T | null;
  message: string;
}

@Injectable()
export class SuccessResponseInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<unknown>> {
    const message = Reflect.getMetadata(
      'response-message',
      context.getHandler(),
    ) as string | undefined;
    return next.handle().pipe(
      map((data: unknown) => ({
        success: true as const,
        data: data === undefined ? null : data,
        message: message ?? 'Thành công',
      })),
    );
  }
}
