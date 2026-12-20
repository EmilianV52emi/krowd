import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { usePhotoPicker } from '@/components/photo-picker';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Icon, Loading, Row, Screen, TextField } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useEvent } from '@/features/events';
import { useDeleteMemory, useMemory, useMyMemoryFor, useSaveMemory } from '@/features/memories';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { ticketLine } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { uploadPhoto } from '@/lib/photos';
import type { Memory } from '@/lib/types';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

type Party = { title: string; starts_at: string; banner: string | null };

/** Post (or edit) "I was there" for a party: your own photo from that night and a few words. */
export default function EditMemoryScreen() {
  const { id, eventId } = useLocalSearchParams<{ id?: string; eventId?: string }>();
  const byId = useMemory(id);
  const byEvent = useMyMemoryFor(id ? undefined : eventId);
  const event = useEvent(id ? undefined : eventId);

  const existing = id ? byId.data : byEvent.data;
  const loading = id ? byId.isPending : byEvent.isPending || event.isPending;
  if (loading) return <Loading />;

  const party: Party | null = existing
    ? { title: existing.title, starts_at: existing.starts_at, banner: existing.banner_url }
    : event.data
      ? { title: event.data.title, starts_at: event.data.starts_at, banner: event.data.cover_url ?? event.data.place_photo_url }
      : null;
  if (!party) return null;

  return <MemoryForm key={existing?.id ?? 'new'} existing={existing ?? null} eventId={eventId} party={party} />;
}

function MemoryForm({ existing, eventId, party }: { existing: Memory | null; eventId?: string; party: Party }) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const me = useMe();
  const save = useSaveMemory();
  const remove = useDeleteMemory();
  const photo = usePhotoPicker({ aspect: 4 / 5, maxWidth: 1080 });
  const [photoUrl, setPhotoUrl] = useState(existing?.photo_url ?? null);
  const [caption, setCaption] = useState(existing?.caption ?? '');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = photoUrl ?? party.banner;

  const pick = async () => {
    setError(null);
    try {
      const uri = await photo.pick();
      if (!uri) return;
      setUploading(true);
      setPhotoUrl(await uploadPhoto('memories', me.id, uri));
    } catch (e) {
      setError(errorMessage(e, 'profileForm.uploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const submit = () =>
    save.mutate(
      { id: existing?.id, eventId, photo_url: photoUrl, caption: caption.trim() || null },
      {
        onSuccess: (m) => router.replace({ pathname: '/memory/[id]', params: { id: m.id } }),
        onError: (e) => setError(e.message.includes('row-level security') ? t('memories.notAllowed') : errorMessage(e)),
      },
    );

  const del = () => {
    if (!existing) return;
    const go = () => remove.mutate(existing, { onSuccess: () => router.dismissTo('/profile') });
    if (Platform.OS === 'web') {
      if (window.confirm(t('memories.deleteConfirm'))) go();
      return;
    }
    Alert.alert(t('memories.deleteConfirm'), t('memories.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen
      footer={
        <Button
          title={existing ? t('common.save') : t('memories.post')}
          loading={save.isPending}
          disabled={uploading}
          onPress={submit}
        />
      }>
      <View style={{ gap: Spacing.one }}>
        <ThemedText type="label" themeColor="primary">
          {ticketLine(party.starts_at)}
        </ThemedText>
        <ThemedText type="title">
          <ThemedText type="title" italic themeColor="textSecondary">
            {t('memories.wasAt')}{' '}
          </ThemedText>
          {party.title}
        </ThemedText>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={photoUrl ? t('memories.changePhoto') : t('memories.addPhoto')}
        onPress={pick}
        style={({ pressed }) => [
          styles.frame,
          { borderColor: theme.border, backgroundColor: theme.backgroundElement, opacity: pressed ? 0.85 : 1 },
        ]}>
        {shown ? <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
        <View style={[styles.photoCta, shown ? { ...styles.photoCtaOver, backgroundColor: theme.primaryFill } : null]}>
          <Icon name="camera-outline" size={20} color={shown ? 'onPrimary' : 'primary'} />
          <ThemedText type="smallBold" themeColor={shown ? 'onPrimary' : 'primary'}>
            {uploading ? t('profileForm.uploading') : photoUrl ? t('memories.changePhoto') : t('memories.addPhoto')}
          </ThemedText>
        </View>
      </Pressable>
      <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: -Spacing.three }}>
        {photoUrl ? t('memories.ownPhoto') : t('memories.photoHelp')}
      </ThemedText>

      <TextField
        label={t('memories.caption')}
        placeholder={t('memories.captionPlaceholder')}
        value={caption}
        onChangeText={setCaption}
        maxLength={300}
        multiline
      />

      {error ? <ErrorText message={error} /> : null}
      <Row>
        {photoUrl ? <Button small variant="ghost" title={t('memories.removePhoto')} onPress={() => setPhotoUrl(null)} /> : null}
        {existing ? (
          <Button small variant="danger" title={t('memories.delete')} loading={remove.isPending} onPress={del} style={{ marginLeft: 'auto' }} />
        ) : null}
      </Row>
      {photo.modal}
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    frame: {
      aspectRatio: 4 / 5,
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      borderRadius: Radius.lg,
      borderWidth: 1,
      borderStyle: 'dashed',
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoCta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
    photoCtaOver: {
      position: 'absolute',
      bottom: Spacing.three,
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.two,
      borderRadius: Radius.pill,
    },
  });
