import { useMutation } from '@tanstack/react-query';

import { supabase, unwrap } from '@/lib/supabase';

export type SharedPost = { event: string } | { outing: string };

/** Sends a Discover post to friends as a notification. Resolves to how many were notified. */
export function useSharePost() {
  return useMutation({
    mutationFn: async ({ post, to }: { post: SharedPost; to: string[] }) =>
      unwrap(
        await supabase.rpc('share_post', {
          p_event: 'event' in post ? post.event : null,
          p_outing: 'outing' in post ? post.outing : null,
          p_to: to,
        }),
      ) as number,
  });
}
