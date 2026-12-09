import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { parsePlatformStats, parseRestaurantStats, type PlatformStats, type RestaurantStats } from './rows';

/** Estadísticas del restaurante en ese periodo (restaurant_stats, con la sesión del usuario: la BD mira el rol). */
export async function getRestaurantStats(restaurantId: string, period: { from: string; to: string }): Promise<RestaurantStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('restaurant_stats', {
    p_restaurant_id: restaurantId,
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`restaurant_stats: ${error.message}`);
  return parseRestaurantStats(data);
}

/** Métricas globales para la portada de /admin (platform_stats: solo FByte). */
export async function getPlatformStats(): Promise<PlatformStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('platform_stats');
  if (error) throw new Error(`platform_stats: ${error.message}`);
  return parsePlatformStats(data);
}
