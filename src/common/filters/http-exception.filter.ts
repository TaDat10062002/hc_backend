import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request } from 'express';
import { AuthorizationErrorCode } from '../../modules/auth/errors/authorization-errors.js';

interface ValidationError {
  field: string;
  messages: string[];
}

interface ErrorResponse {
  success: false;
  data: { errors: ValidationError[] } | null;
  message: string;
  code?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();

    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse();

    const isHttpException = exception instanceof HttpException;

    const statusCode = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse = isHttpException ? exception.getResponse() : null;

    const isServerError = statusCode >= 500;

    // Log server errors only
    if (isServerError) {
      const errorMessage =
        exception instanceof Error ? exception.message : String(exception);

      const stackTrace =
        exception instanceof Error ? exception.stack : undefined;

      this.logger.error(
        `${request.method} ${request.url} - ${errorMessage}`,
        stackTrace,
      );
    }

    // Never expose internal server error details
    const responseBody: ErrorResponse = isServerError
      ? {
          success: false,
          data: null,
          message: 'Internal server error',
        }
      : {
          success: false,
          data: this.getValidationErrors(exceptionResponse),
          message: this.getErrorMessage(exceptionResponse),
        };

    // Server error codes stay hidden, except the one clients may retry on.
    if (
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      'code' in exceptionResponse &&
      typeof exceptionResponse.code === 'string' &&
      (!isServerError ||
        exceptionResponse.code === AuthorizationErrorCode.IDENTITY_UNAVAILABLE)
    ) {
      responseBody.code = exceptionResponse.code;
    }

    httpAdapter.reply(response, responseBody, statusCode);
  }

  private getErrorMessage(exceptionResponse: unknown): string {
    if (typeof exceptionResponse === 'string') {
      return exceptionResponse;
    }

    if (
      typeof exceptionResponse === 'object' &&
      exceptionResponse !== null &&
      'message' in exceptionResponse
    ) {
      const message = exceptionResponse.message;

      if (typeof message === 'string') {
        return message;
      }

      if (Array.isArray(message)) {
        return 'Validation failed';
      }
    }

    return 'Request failed';
  }

  private getValidationErrors(
    exceptionResponse: unknown,
  ): ErrorResponse['data'] {
    if (
      typeof exceptionResponse !== 'object' ||
      exceptionResponse === null ||
      !('errors' in exceptionResponse)
    ) {
      return null;
    }

    const errors = exceptionResponse.errors;

    if (!Array.isArray(errors)) {
      return null;
    }

    return { errors };
  }

  private extractField(message: unknown): string {
    if (typeof message !== 'string') {
      return 'unknown';
    }

    const match = message.match(/^([a-zA-Z0-9_.]+)\s/);

    return match?.[1] ?? 'unknown';
  }
}
