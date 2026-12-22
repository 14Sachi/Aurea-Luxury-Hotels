import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { notifications } from '../../src/db/schema.ts';
import { ApiError, asyncHandler } from '../errors.ts';
import { parsePositiveInt } from '../lib/bookings.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.user!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const unreadCount = rows.filter((r) => !r.isRead).length;
    res.json({ data: rows, unreadCount });
  }),
);

router.patch(
  '/:id/read',
  asyncHandler(async (req: AuthRequest, res) => {
    const id = parsePositiveInt(req.params['id'] ?? '');
    if (id === null) {
      throw new ApiError(400, 'Notification ID must be a positive integer.', 'INVALID_ID');
    }

    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.user!.id)))
      .returning();

    if (!updated) throw new ApiError(404, 'Notification not found.', 'NOT_FOUND');
    res.json({ notification: updated });
  }),
);

router.post(
  '/read-all',
  asyncHandler(async (req: AuthRequest, res) => {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, req.user!.id), eq(notifications.isRead, false)));
    res.status(204).end();
  }),
);

export default router;
