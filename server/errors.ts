import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

interface PgLikeError {
  code?: string;
  cause?: { code?: string };
}

export function extractPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const pgErr = error as PgLikeError;
  if (typeof pgErr.code === 'string') return pgErr.code;
  if (pgErr.cause && typeof pgErr.cause.code === 'string') return pgErr.cause.code;
  return undefined;
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const pathKey = issue.path.length > 0 ? issue.path.join('.') : '_root';
      if (!fieldErrors[pathKey]) fieldErrors[pathKey] = [];
      fieldErrors[pathKey].push(issue.message);
    }
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      fieldErrors,
    });
    return;
  }

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  // Handle malformed JSON bodies from express.json()
  if (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      error: 'Malformed JSON request body',
      code: 'INVALID_JSON',
    });
    return;
  }

  // Map common PostgreSQL constraint codes without leaking internal SQL/schema text
  const pgCode = extractPgErrorCode(err);
  if (pgCode === '23P01') {
    res.status(409).json({
      error: 'Selected dates are no longer available for this room.',
      code: 'BOOKING_OVERLAP',
    });
    return;
  }
  if (pgCode === '23505') {
    res.status(409).json({
      error: 'A record with these unique details already exists.',
      code: 'CONFLICT',
    });
    return;
  }
  if (pgCode === '22P02' || pgCode === '23514') {
    res.status(400).json({
      error: 'Invalid data supplied for this operation.',
      code: 'BAD_INPUT',
    });
    return;
  }

  const reqId = typeof res.getHeader('x-request-id') === 'string'
    ? (res.getHeader('x-request-id') as string)
    : undefined;

  void import('./lib/logger.ts').then(({ captureServerException, getLogger }) => {
    getLogger().error({ err, requestId: reqId }, 'Unhandled server error');
    captureServerException(err, reqId);
  });

  res.status(500).json({
    error: 'An unexpected error occurred. Please try again later.',
    code: 'INTERNAL_ERROR',
    ...(reqId ? { requestId: reqId } : {}),
  });
}

export function asyncHandler<TReq extends Request = Request>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req as TReq, res, next)).catch(next);
  };
}
