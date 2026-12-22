import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { users } from '../../src/db/schema.ts';
import { getEnv } from '../env.ts';
import { ApiError } from '../errors.ts';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: 'guest' | 'admin';
  loyaltyPoints: number;
  loyaltyTier: 'silver' | 'gold' | 'platinum';
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

interface JwtAccessPayload {
  sub: string;
  type: 'access';
}

export function signAccessToken(userId: number): string {
  const env = getEnv();
  return jwt.sign({ sub: String(userId), type: 'access' } satisfies JwtAccessPayload, env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: env.accessTokenTtl as jwt.SignOptions['expiresIn'],
  });
}

async function resolveUserFromBearer(token: string): Promise<AuthUser | null> {
  const env = getEnv();

  try {
    const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }) as JwtAccessPayload;
    if (decoded.type === 'access' && /^\d+$/.test(decoded.sub)) {
      const userId = Number.parseInt(decoded.sub, 10);
      const [row] = await db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          loyaltyPoints: users.loyaltyPoints,
          loyaltyTier: users.loyaltyTier,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new ApiError(401, 'Authentication required.', 'UNAUTHORIZED'));
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next(new ApiError(401, 'Authentication token missing.', 'UNAUTHORIZED'));
    return;
  }

  try {
    const user = await resolveUserFromBearer(token);
    if (!user) {
      next(new ApiError(401, 'Invalid or expired authentication token.', 'UNAUTHORIZED'));
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const user = await resolveUserFromBearer(token);
    if (user) req.user = user;
  } catch {
    // Ignore optional auth failure
  }
  next();
}

export function requireAdmin(req: AuthRequest, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new ApiError(401, 'Authentication required.', 'UNAUTHORIZED'));
    return;
  }
  if (req.user.role !== 'admin') {
    next(new ApiError(403, 'Administrator access required.', 'FORBIDDEN'));
    return;
  }
  next();
}

export function verifyCookieCsrf(req: Request, _res: Response, next: NextFunction): void {
  const env = getEnv();
  const origin = req.headers.origin?.replace(/\/+$/, '');
  const requestedWith = req.headers['x-requested-with'];
  const host = (req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .toString()
    .split(',')[0]
    .trim();

  if (requestedWith === 'XMLHttpRequest' || requestedWith === 'AUREA') {
    next();
    return;
  }

  if (origin) {
    if (env.allowedOrigins.includes(origin)) {
      next();
      return;
    }
    try {
      const originHost = new URL(origin).host;
      if (host && originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to reject
    }
  }

  if (!origin && !env.isProduction) {
    next();
    return;
  }

  next(new ApiError(403, 'CSRF verification failed.', 'CSRF_FAILED'));
}
