'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath, updateTag } from 'next/cache';
import { requirePlatformAdmin } from '@/lib/auth/guards';
import { DEMO_SLUG, DEMO_TIMEZONE } from '@/lib/demo/content';
import { DEMO_RESET_MESSAGES, resetDemo } from '@/lib/demo/reset';
import { demoResetDeps } from '@/lib/demo/storage';
import { PUBLIC_ALL_TAG, publicRestaurantTag } from '@/lib/public/tags';
import { todayInTimeZone } from '@/lib/schedule';

export type DemoResetState = { status: 'idle' | 'ok' | 'error'; message: string };

/** Borra la demo y la vuelve a crear con los datos de hoy. Solo FByte. */
export async function resetDemoAction(_prev: DemoResetState, _fd: FormData): Promise<DemoResetState> {
  const user = await requirePlatformAdmin();
  let result: Awaited<ReturnType<typeof resetDemo>>;
  try {
    result = await resetDemo(
      { today: todayInTimeZone(DEMO_TIMEZONE), restaurantId: randomUUID(), adminId: user.id },
      demoResetDeps(),
    );
  } catch {
    console.error('[admin.demo]', 'FAILED');
    return { status: 'error', message: DEMO_RESET_MESSAGES.failed };
  }
  if (!result.ok) {
    return { status: 'error', message: result.code === 'DEMO_SLUG_TAKEN' ? DEMO_RESET_MESSAGES.slugTaken : DEMO_RESET_MESSAGES.failed };
  }
  // La mini-web, la carta y la reserva de /demo salen nuevas al momento.
  updateTag(publicRestaurantTag(DEMO_SLUG));
  updateTag(PUBLIC_ALL_TAG);
  revalidatePath('/admin');
  return { status: 'ok', message: DEMO_RESET_MESSAGES.ok };
}
