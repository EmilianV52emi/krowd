import { useMutation, useQueryClient } from '@tanstack/react-query';

import { supabase, unwrap } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export type ProfileInput = Pick<Profile, 'username' | 'display_name' | 'bio' | 'home_city' | 'avatar_url' | 'base_music'>;

/** Insert on onboarding, update afterwards. */
export function useSaveProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: Partial<ProfileInput>) =>
      unwrap(
        await supabase
          .from('profiles')
          .upsert({ id: userId, ...input })
          .select('*')
          .single(),
      ) as Profile,
    onSuccess: (p) => {
      qc.setQueryData(['profile', userId], p);
      qc.invalidateQueries({ queryKey: ['profile', userId] });
    },
  });
}

/** True when the username breaks the DB rule (3–20 of a-z, 0-9, _). */
export function usernameInvalid(u: string) {
  return !/^[a-z0-9_]{3,20}$/.test(u);
}
