import { router } from 'expo-router';

import { UserRow } from '@/components/cards';
import { ProfileForm } from '@/components/profile-form';
import { Button, Screen, Section } from '@/components/ui';
import { useBlockedUsers, useFriendAction } from '@/features/friends';
import { useT } from '@/lib/i18n';
import { useMe } from '@/providers/auth-provider';

export default function ProfileEditScreen() {
  const t = useT();
  const me = useMe();
  const blocked = useBlockedUsers();
  const action = useFriendAction();

  return (
    <Screen>
      <ProfileForm userId={me.id} initial={me} submitLabel={t('common.save')} onSaved={() => router.back()} />
      {blocked.data?.length ? (
        <Section title={t('profileEdit.blocked')}>
          {blocked.data.map((p) => (
            <UserRow
              key={p.id}
              user={p}
              onPress={() => {}}
              right={
                <Button small variant="secondary" title={t('user.unblock')} onPress={() => action.mutate({ action: 'unblock', userId: p.id })} />
              }
            />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
