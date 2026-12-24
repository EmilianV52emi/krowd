import { useIsMutating } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Ticket } from '@/components/cards';
import { ThemedText } from '@/components/themed-text';
import { Avatar, Button, EmptyState, ErrorText, Loading, Row, Screen, TextField } from '@/components/ui';
import { BANNER_FALLBACK } from '@/constants/images';
import { Radius, Spacing } from '@/constants/theme';
import { JOIN_AS_GUEST_KEY, useInvitePreview, useJoinAsGuest, useJoinByCode, type InvitePreview } from '@/features/events';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { eventWhenLine } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { startOAuth } from '@/lib/oauth';
import { fetchEnabledProviders } from '@/lib/oauth-providers';
import { pendingInvite } from '@/lib/pending-invite';
import { useAuth } from '@/providers/auth-provider';

/**
 * An invite link. Signed out: the party's card, then "join as guest" with just a name
 * (if the host allows it) or sign in. Signed in (account or guest): straight into the
 * party if already on the list, otherwise one tap to join.
 */
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const t = useT();
  const { session, profile, isGuest, userId } = useAuth();
  const ready = !!session && !!profile;
  // An account mid-onboarding finishes that first, then comes back here.
  const midOnboarding = !!session && !profile && !isGuest;
  const preview = useInvitePreview(code, userId);
  const p = preview.data;

  useEffect(() => {
    if (!midOnboarding || !code) return;
    pendingInvite.set(code);
    router.replace('/onboarding');
  }, [midOnboarding, code]);

  // Already on the list (or just joined): into the party.
  useEffect(() => {
    if (ready && p?.is_member) router.replace(`/event/${p.id}`);
  }, [ready, p?.is_member, p?.id]);

  if (midOnboarding || preview.isPending || (ready && p?.is_member)) return <Loading />;
  if (!p) {
    return (
      <Screen>
        <EmptyState icon="link-outline" title={t('join.invalid')} />
      </Screen>
    );
  }
  return ready ? <JoinAsMember code={code} preview={p} /> : <JoinSignedOut code={code} preview={p} />;
}

function PreviewCard({ preview: p }: { preview: InvitePreview }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  const [broken, setBroken] = useState(false);
  const place = p.venue_name ?? p.area;
  return (
    <>
      {p.banner_url ? (
        <View style={[styles.banner, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          <Image
            source={broken ? BANNER_FALLBACK : { uri: p.banner_url }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
            onError={() => setBroken(true)}
          />
        </View>
      ) : null}
      <Row>
        <Avatar uri={p.host_avatar} name={p.host_name} size={32} />
        <ThemedText themeColor="textSecondary" style={{ flex: 1 }} numberOfLines={1}>
          {t('join.invitedYou', { name: p.host_name })}
        </ThemedText>
      </Row>
      <Ticket
        startsAt={p.starts_at}
        title={p.title}
        subtitle={p.theme ? t('card.theme', { theme: p.theme }) : null}
        meta={[eventWhenLine(p.starts_at, p.ends_at), place, t('join.info', { n: p.going_count })].filter(Boolean).join(' · ')}
      />
    </>
  );
}

/** Signed in (an account, or a guest who already has a name): one tap onto the list. */
function JoinAsMember({ code, preview }: { code: string; preview: InvitePreview }) {
  const t = useT();
  const join = useJoinByCode();
  return (
    <Screen
      footer={
        <>
          {join.error ? <ErrorText message={errorMessage(join.error)} /> : null}
          <Button
            title={t('join.join')}
            loading={join.isPending}
            onPress={() => join.mutate(code, { onSuccess: (eventId) => router.replace(`/event/${eventId}`) })}
          />
        </>
      }>
      <PreviewCard preview={preview} />
    </Screen>
  );
}

/** Not signed in: a name and "Join as guest", or Google / an existing account. */
function JoinSignedOut({ code, preview }: { code: string; preview: InvitePreview }) {
  const t = useT();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [googleOn, setGoogleOn] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const joinAsGuest = useJoinAsGuest();
  // The screen remounts while the new session loads; keep showing that it's working.
  const joining = useIsMutating({ mutationKey: JOIN_AS_GUEST_KEY }) > 0;
  const trimmed = name.trim();
  const validName = trimmed.length >= 2 && trimmed.length <= 30;

  useEffect(() => {
    let active = true;
    fetchEnabledProviders().then((p) => active && setGoogleOn(!!p?.google));
    return () => {
      active = false;
    };
  }, []);

  const enterAsGuest = () => {
    setError(null);
    joinAsGuest.mutate({ code, name: trimmed }, { onError: (e) => setError(errorMessage(e)) });
  };

  const withAccount = () => {
    pendingInvite.set(code);
    router.push('/sign-in');
  };

  const withGoogle = async () => {
    setError(null);
    pendingInvite.set(code); // resumed after the round trip (onboarding first if it's a new account)
    setGoogleBusy(true);
    try {
      await startOAuth('google');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <Screen>
      <PreviewCard preview={preview} />

      {preview.allow_guests ? (
        // In the scroll area, not the footer: TextField scrolls itself above the iOS keyboard,
        // and the button sits right under it.
        <View style={{ gap: Spacing.three }}>
          <TextField
            label={t('join.nameLabel')}
            placeholder={t('join.namePlaceholder')}
            value={name}
            onChangeText={setName}
            maxLength={30}
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            returnKeyType="go"
            onSubmitEditing={validName && !joining ? enterAsGuest : undefined}
          />
          {error ? <ErrorText message={error} /> : null}
          <Button title={t('join.asGuest')} loading={joining} disabled={!validName} onPress={enterAsGuest} />
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {t('join.or')}
          </ThemedText>
        </View>
      ) : (
        <ThemedText themeColor="textSecondary">{t('join.guestsOff')}</ThemedText>
      )}

      <View style={{ gap: Spacing.two }}>
        {!preview.allow_guests && error ? <ErrorText message={error} /> : null}
        {googleOn ? (
          <Button title={t('join.google')} icon="logo-google" variant="secondary" loading={googleBusy} disabled={joining} onPress={withGoogle} />
        ) : null}
        <Button
          title={preview.allow_guests ? t('join.haveAccount') : t('join.signIn')}
          variant={preview.allow_guests ? 'ghost' : 'primary'}
          disabled={joining}
          onPress={withAccount}
        />
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
          {t('join.accountPerks')}
        </ThemedText>
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    banner: { aspectRatio: 16 / 9, borderWidth: 1, borderRadius: Radius.lg, overflow: 'hidden' },
  });
