import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { loyaltyLedger, users } from '../../src/db/schema.ts';
import { asyncHandler } from '../errors.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
});

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const [profile] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        loyaltyPoints: users.loyaltyPoints,
        loyaltyTier: users.loyaltyTier,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, req.user!.id))
      .limit(1);

    res.json({ profile });
  }),
);

router.patch(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = updateProfileSchema.parse(req.body);
    const [updated] = await db
      .update(users)
      .set({
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        loyaltyPoints: users.loyaltyPoints,
        loyaltyTier: users.loyaltyTier,
      });

    res.json({ profile: updated });
  }),
);

router.get(
  '/loyalty',
  asyncHandler(async (req: AuthRequest, res) => {
    const entries = await db
      .select()
      .from(loyaltyLedger)
      .where(eq(loyaltyLedger.userId, req.user!.id))
      .orderBy(desc(loyaltyLedger.createdAt))
      .limit(50);

    res.json({
      points: req.user!.loyaltyPoints,
      tier: req.user!.loyaltyTier,
      ledger: entries,
    });
  }),
);

export default router;
