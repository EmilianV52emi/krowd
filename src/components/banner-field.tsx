import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { usePhotoPicker } from '@/components/photo-picker';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, FieldLabel, Row } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { usePhotoCredit } from '@/features/venues';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import { uploadPhoto } from '@/lib/photos';
import { errorMessage } from '@/lib/errors';
import { useMe } from '@/providers/auth-provider';

type Props = {
  /** The host's own banner, if any. */
  cover: string | null;
  /** The venue's photo from PYPA's venue database, used when there's no own banner. */
  placePhoto: string | null;
  title: string;
  onChange: (cover: string | null) => void;
};

/** Banner shown on Discover: the host's photo, else the venue's photo. */
export function BannerField({ cover, placePhoto, title, onChange }: Props) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const fonts = useThemeFonts();
  const me = useMe();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = cover ?? placePhoto;
  const credit = usePhotoCredit(cover ? null : placePhoto);

  // 4:3, like the post on Discover, so what you frame is what people see.
  const photo = usePhotoPicker({ aspect: 4 / 3, maxWidth: 1080 });

  const pick = async () => {
    setError(null);
    try {
      const uri = await photo.pick();
      if (!uri) return;
      setUploading(true);
      onChange(await uploadPhoto('covers', me.id, uri));
    } catch (e) {
      setError(errorMessage(e, 'banner.failed'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={{ gap: Spacing.two }}>
      <FieldLabel>{t('banner.label')}</FieldLabel>
      <View style={[styles.frame, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        {shown ? (
          <Image source={{ uri: shown }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        ) : (
          <View style={styles.placeholder}>
            <ThemedText style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 34, textAlign: 'center' }} numberOfLines={3}>
              {title.trim() || t('banner.untitled')}
            </ThemedText>
          </View>
        )}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        {cover ? t('banner.own') : placePhoto ? t('banner.fromVenue') : t('banner.none')}
      </ThemedText>
      {credit ? (
        <ThemedText type="mono" themeColor="textSecondary" style={{ fontSize: 11, marginTop: -Spacing.one }}>
          {t('banner.credit', { credit })}
        </ThemedText>
      ) : null}
      <Row style={{ flexWrap: 'wrap' }}>
        <Button small variant="secondary" icon="image-outline" title={cover ? t('banner.change') : t('banner.pick')} loading={uploading} onPress={pick} />
        {cover ? (
          <Button small variant="ghost" title={placePhoto ? t('banner.useVenue') : t('common.remove')} onPress={() => onChange(null)} />
        ) : null}
      </Row>
      {error ? <ErrorText message={error} /> : null}
      {photo.modal}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    frame: { aspectRatio: 4 / 3, width: '100%', maxWidth: 420, borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden' },
    placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  });
