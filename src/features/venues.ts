import { useQuery } from '@tanstack/react-query';

import { supabase, unwrap } from '@/lib/supabase';

/**
 * Author + licence of a venue photo from PYPA's own venue database, e.g.
 * "Ana Pop · Wikimedia Commons · CC BY-SA 4.0". Free photos must name their author.
 * null for the host's own banners and community photos.
 */
export function usePhotoCredit(url: string | null | undefined) {
  return useQuery({
    queryKey: ['photo-credit', url],
    enabled: !!url,
    staleTime: Infinity,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('venues').select('photo_credit').eq('photo_url', url!).limit(1)) as {
        photo_credit: string | null;
      }[];
      return rows[0]?.photo_credit ?? null;
    },
  }).data ?? null;
}
