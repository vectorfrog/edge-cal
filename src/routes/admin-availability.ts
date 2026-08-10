/**
 * Admin availability routes: weekly grid UI and save endpoint.
 *
 * These routes are protected: requireAdmin is applied once in index.ts
 * (app.use('/admin/*', requireAdmin)) instead of per-route.
 */

import { Hono } from 'hono';
import type { Env } from '../types';
import {
  getAvailabilityRules,
  replaceAvailabilityRules,
} from '../db';
import { availabilityGrid } from '../templates/availability-grid';

const router = new Hono<{
  Bindings: Env;
  Variables: { userId: string; userEmail: string };
}>();

// Admin Availability: Show weekly grid
router.get('/admin/availability', async (c) => {
  const userId = c.get('userId') as string;

  // Fetch current availability rules
  const rules = await getAvailabilityRules(c.env.DB, userId);

  // Convert rules to a format for JavaScript.
  // The blob is interpolated into a <script> tag, so escape "<" to prevent
  // a "</script>" sequence in the data from breaking out of the script.
  const rulesData = JSON.stringify(rules).replace(/</g, '\\u003c');

  return c.html(availabilityGrid(rulesData));
});

// Admin Availability: Save rules
router.post('/admin/availability', async (c) => {
  const userId = c.get('userId') as string;

  try {
    const body = await c.req.json<{ rules: Array<{ day_of_week: number; start_time: string; end_time: string }> }>();

    // Validate rules
    if (!body.rules || !Array.isArray(body.rules)) {
      return c.json({ error: 'Invalid rules format' }, 400);
    }

    for (const rule of body.rules) {
      // Validate day_of_week
      if (rule.day_of_week < 0 || rule.day_of_week > 6) {
        return c.json({ error: 'Invalid day_of_week: must be 0-6' }, 400);
      }

      // Validate time format
      const timeRegex = /^([0-1][0-9]|2[0-3]):[0-5][0-9]$/;
      if (!timeRegex.test(rule.start_time) || !timeRegex.test(rule.end_time)) {
        return c.json({ error: 'Invalid time format: must be HH:MM' }, 400);
      }

      // Validate end_time > start_time
      if (rule.end_time <= rule.start_time) {
        return c.json({ error: 'Invalid time range: end_time must be after start_time' }, 400);
      }
    }

    // Replace all rules atomically
    await replaceAvailabilityRules(c.env.DB, userId, body.rules);

    return c.json({ success: true, message: 'Availability updated successfully' });
  } catch (error) {
    console.error(JSON.stringify({ msg: 'availability_save_error', error: String(error) }));
    return c.json({ error: 'Something went wrong — check the server logs' }, 500);
  }
});

export default router;
