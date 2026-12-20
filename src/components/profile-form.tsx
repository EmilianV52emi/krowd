import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { usePhotoPicker } from '@/components/photo-picker';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, Chip, ErrorText, Row, Section, TextField } from '@/components/ui';
import { GENRES } from '@/constants/music';
import { Spacing } from '@/constants/theme';
import { useSaveProfile, usernameInvalid } from '@/features/profile';
import { useT } from '@/lib/i18n';
import { uploadPhoto } from '@/lib/photos';
import type { Profile } from '@/lib/types';
import { errorMessage } from '@/lib/errors';

type Props = { userId: string; initial?: Profile | null; submitLabel: string; onSaved?: () => void };

export function ProfileForm({ userId, initial, submitLabel, onSaved }: Props) {
  const t = useT();
  const save = useSaveProfile(userId);
  const [displayName, setDisplayName] = useState(initial?.display_name ?? '');
  const [username, setUsername] = useState(initial?.username ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [city, setCity] = useState(initial?.home_city ?? '');
  const [avatar, setAvatar] = useState(initial?.avatar_url ?? null);
  const [genres, setGenres] = useState<string[]>(initial?.base_music?.genres ?? []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Field errors show as you type a wrong username, or all at once when you press save.
  const [tried, setTried] = useState(false);
  const nameErr = tried && !displayName.trim() ? t('profileForm.nameRequired') : null;
  const uErr =
    username && usernameInvalid(username)
      ? t('profileForm.usernameRule')
      : tried && !username
        ? t('profileForm.usernameRequired')
        : null;

  const photo = usePhotoPicker({ aspect: 1, round: true, maxWidth: 640 });

  const changeAvatar = async () => {
    setError(null);
    try {
      const uri = await photo.pick();
      if (!uri) return;
      setUploading(true);
      setAvatar(await uploadPhoto('avatars', userId, uri));
    } catch (e) {
      setError(errorMessage(e, 'profileForm.uploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const submit = () => {
    setError(null);
    setTried(true);
    // Never a silently disabled button: say what's missing instead.
    if (!displayName.trim() || !username || usernameInvalid(username)) return;
    save.mutate(
      {
        display_name: displayName.trim(),
        username,
        bio: bio.trim() || null,
        home_city: city.trim() || null,
        avatar_url: avatar,
        base_music: { ...(initial?.base_music ?? {}), genres },
      },
      {
        onSuccess: () => onSaved?.(),
        onError: (e) =>
          setError(e.message.includes('profiles_username_key') ? t('profileForm.usernameTaken') : errorMessage(e)),
      },
    );
  };

  return (
    <View style={{ gap: Spacing.four }}>
      <Pressable onPress={changeAvatar} style={{ alignItems: 'center', gap: Spacing.two }}>
        <Avatar uri={avatar} name={displayName || '?'} size={96} />
        <ThemedText type="smallBold" themeColor="primary">
          {uploading ? t('profileForm.uploading') : avatar ? t('profileForm.changePhoto') : t('profileForm.addPhoto')}
        </ThemedText>
      </Pressable>

      <TextField
        label={t('profileForm.name')}
        placeholder={t('profileForm.namePlaceholder')}
        autoComplete="name"
        value={displayName}
        onChangeText={setDisplayName}
        maxLength={50}
        error={nameErr}
      />
      <TextField
        label={t('profileForm.username')}
        placeholder={t('profileForm.usernamePlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        value={username}
        onChangeText={(t) => setUsername(t.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
        maxLength={20}
        error={uErr}
      />
      <TextField label={t('profileForm.city')} placeholder={t('profileForm.cityPlaceholder')} value={city} onChangeText={setCity} />
      <TextField label={t('profileForm.bio')} placeholder={t('profileForm.bioPlaceholder')} value={bio} onChangeText={setBio} maxLength={160} multiline />

      <Section title={t('profileForm.music')}>
        <Row style={{ flexWrap: 'wrap' }}>
          {GENRES.map((g) => {
            const rank = genres.indexOf(g);
            const on = rank >= 0;
            return (
              <Chip
                key={g}
                label={on ? `${rank + 1}. ${g}` : g}
                selected={on}
                onPress={() => setGenres(on ? genres.filter((x) => x !== g) : [...genres, g])}
              />
            );
          })}
        </Row>
      </Section>

      {error ? <ErrorText message={error} /> : null}
      <Button title={submitLabel} disabled={uploading} loading={save.isPending} onPress={submit} />
      {photo.modal}
    </View>
  );
}
