import { Router, type Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { refreshTokens, users } from '../../src/db/schema.ts';
import { getEnv } from '../env.ts';
import { ApiError, asyncHandler } from '../errors.ts';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from '../lib/crypto.ts';
import { requireAuth, signAccessToken, verifyCookieCsrf, type AuthRequest } from '../middleware/auth.ts';
import { authRateLimiter } from '../middleware/rateLimit.ts';

const REFRESH_COOKIE_NAME = 'aurea_refresh_token';

const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address.').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address.').max(255),
  password: z.string().min(1, 'Password is required.').max(128),
});

function setRefreshCookie(res: Response, rawToken: string): void {
  const env = getEnv();
  const maxAgeMs = env.refreshTokenDays * 24 * 60 * 60 * 1000;
  res.cookie(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: maxAgeMs,
  });
}

function clearRefreshCookie(res: Response): void {
  const env = getEnv();
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/api/auth',
  });
}

async function issueSession(res: Response, userId: number): Promise<string> {
  const env = getEnv();
  const rawRefresh = generateOpaqueToken(48);
  const tokenHash = hashToken(rawRefresh);
  const expiresAt = new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000);

  await db.insert(refreshTokens).values({
    userId,
    tokenHash,
    expiresAt,
  });

  setRefreshCookie(res, rawRefresh);
  return signAccessToken(userId);
}

const router = Router();
router.use(authRateLimiter);

router.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.parse(req.body);
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.email))
      .limit(1);

    if (existing) {
      throw new ApiError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const passwordHash = await hashPassword(parsed.password);
    // Role is ALWAYS assigned server-side as 'guest' on public signup
    const [created] = await db
      .insert(users)
      .values({
        email: parsed.email,
        passwordHash,
        fullName: parsed.fullName,
        role: 'guest',
      })
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        loyaltyPoints: users.loyaltyPoints,
        loyaltyTier: users.loyaltyTier,
      });

    const accessToken = await issueSession(res, created.id);
    res.status(201).json({ accessToken, user: created });
  }),
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        passwordHash: users.passwordHash,
        role: users.role,
        loyaltyPoints: users.loyaltyPoints,
        loyaltyTier: users.loyaltyTier,
      })
      .from(users)
      .where(eq(users.email, parsed.email))
      .limit(1);

    if (!user || !user.passwordHash) {
      throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const valid = await verifyPassword(parsed.password, user.passwordHash);
    if (!valid) {
      throw new ApiError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const accessToken = await issueSession(res, user.id);
    res.json({
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        loyaltyPoints: user.loyaltyPoints,
        loyaltyTier: user.loyaltyTier,
      },
    });
  }),
);

router.get('/config', (_req, res) => {
  const env = getEnv();
  res.json({ demoLoginEnabled: env.demoLoginEnabled });
});

router.post(
  '/demo',
  asyncHandler(async (_req, res) => {
    const env = getEnv();
    if (!env.demoLoginEnabled) {
      throw new ApiError(403, 'Demo guest login is disabled on this server.', 'DEMO_LOGIN_DISABLED');
    }

    const [existing] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        loyaltyPoints: users.loyaltyPoints,
        loyaltyTier: users.loyaltyTier,
      })
      .from(users)
      .where(eq(users.email, env.demoGuestEmail))
      .limit(1);

    let demoUser = existing;
    if (demoUser && demoUser.role !== 'guest') {
      throw new ApiError(
        403,
        'Demo login cannot be used with a privileged account.',
        'DEMO_ACCOUNT_MISCONFIGURED',
      );
    }

    if (!demoUser) {
      const [created] = await db
        .insert(users)
        .values({
          email: env.demoGuestEmail,
          passwordHash: null,
          fullName: 'AUREA Demo Guest',
          role: 'guest',
          loyaltyTier: 'gold',
          loyaltyPoints: 0,
        })
        .onConflictDoNothing({ target: users.email })
        .returning({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          loyaltyPoints: users.loyaltyPoints,
          loyaltyTier: users.loyaltyTier,
        });

      if (created) {
        demoUser = created;
      } else {
        const [refetched] = await db
          .select({
            id: users.id,
            email: users.email,
            fullName: users.fullName,
            role: users.role,
            loyaltyPoints: users.loyaltyPoints,
            loyaltyTier: users.loyaltyTier,
          })
          .from(users)
          .where(eq(users.email, env.demoGuestEmail))
          .limit(1);
        if (!refetched || refetched.role !== 'guest') {
          throw new ApiError(403, 'Demo guest account is unavailable.', 'DEMO_ACCOUNT_MISCONFIGURED');
        }
        demoUser = refetched;
      }
    }

    const accessToken = await issueSession(res, demoUser.id);
    res.json({ accessToken, user: demoUser });
  }),
);

router.post(
  '/refresh',
  verifyCookieCsrf,
  asyncHandler(async (req, res) => {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      throw new ApiError(401, 'Refresh token missing.', 'UNAUTHORIZED');
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const env = getEnv();

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: refreshTokens.id,
          userId: refreshTokens.userId,
        })
        .from(refreshTokens)
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, now),
          ),
        )
        .for('update')
        .limit(1);

      if (!existing) return null;

      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(eq(refreshTokens.id, existing.id));

      const nextRaw = generateOpaqueToken(48);
      const nextHash = hashToken(nextRaw);
      const expiresAt = new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000);

      await tx.insert(refreshTokens).values({
        userId: existing.userId,
        tokenHash: nextHash,
        expiresAt,
      });

      const [user] = await tx
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          loyaltyPoints: users.loyaltyPoints,
          loyaltyTier: users.loyaltyTier,
        })
        .from(users)
        .where(eq(users.id, existing.userId))
        .limit(1);

      if (!user) return null;
      return { user, nextRaw };
    });

    if (!result) {
      clearRefreshCookie(res);
      throw new ApiError(401, 'Refresh token invalid or expired.', 'UNAUTHORIZED');
    }

    setRefreshCookie(res, result.nextRaw);
    const accessToken = signAccessToken(result.user.id);
    res.json({ accessToken, user: result.user });
  }),
);

router.post(
  '/logout',
  verifyCookieCsrf,
  asyncHandler(async (req, res) => {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (rawToken) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.tokenHash, hashToken(rawToken)), isNull(refreshTokens.revokedAt)));
    }
    clearRefreshCookie(res);
    res.status(204).end();
  }),
);

router.get(
  '/session',
  asyncHandler(async (req, res) => {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      res.json({ accessToken: null, user: null });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const [existing] = await db
      .select({ userId: refreshTokens.userId })
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, now),
        ),
      )
      .limit(1);

    if (!existing) {
      clearRefreshCookie(res);
      res.json({ accessToken: null, user: null });
      return;
    }

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        loyaltyPoints: users.loyaltyPoints,
        loyaltyTier: users.loyaltyTier,
      })
      .from(users)
      .where(eq(users.id, existing.userId))
      .limit(1);

    if (!user) {
      clearRefreshCookie(res);
      res.json({ accessToken: null, user: null });
      return;
    }

    res.json({ accessToken: signAccessToken(user.id), user });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    res.json({ user: req.user });
  }),
);

export default router;
