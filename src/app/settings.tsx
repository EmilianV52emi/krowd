import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Card, Columns, Divider, Grid, ErrorText, Icon, IconButton, Loading, PasswordField, QueryError, Row, Screen, Section, Segmented, TextField, type IconName } from '@/components/ui';
import { availableDesigns, Designs, Spacing, type DesignId } from '@/constants/theme';
import { createVerifier, deleteAccount, MIN_PASSWORD, savePassword, useRevokeSession, useSessions, useSignOutOthers, type DeviceSession } from '@/features/account';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { CURRENCIES, preferredCurrency, setPreferredCurrency, type Currency } from '@/lib/currency';
import { timeAgo } from '@/lib/format';
import { useI18n, useT, type LangSetting } from '@/lib/i18n';
import { usePreferences, type AppearanceSetting } from '@/lib/preferences';
import { registerForPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { useAuth, useMe } from '@/providers/auth-provider';
import { christmasActive } from '@/theme/seasonal';

/** Asks before something destructive; Alert has no buttons on web, so the browser's confirm stands in. */
function confirm(title: string, body: string, action: string, onConfirm: () => void, cancel: string) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${body}`)) onConfirm();
    return;
  }
  Alert.alert(title, body, [
    { text: cancel, style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

/** Appearance, design, language, notifications and account — opened from the gear on Profile. */
export default function SettingsScreen() {
  const { t, setting, setLanguage } = useI18n();
  const prefs = usePreferences();
  const { signOut } = useAuth();

  return (
    <Screen wide>
      <Columns
        main={
          <>
            <Section title={t('settings.appearance')}>
              <Segmented<AppearanceSetting>
                value={prefs.appearance}
                onChange={prefs.setAppearance}
                options={[
                  { value: 'system', label: t('settings.appearance.system') },
                  { value: 'light', label: t('settings.appearance.light') },
                  { value: 'dark', label: t('settings.appearance.dark') },
                ]}
              />
            </Section>

            <Section title={t('settings.design')}>
              <Grid minItemWidth={300} maxColumns={2} gap={Spacing.three}>
                {availableDesigns().map((id) => (
                  <DesignCard key={id} id={id} selected={prefs.design === id} onPress={() => prefs.setDesign(id)} />
                ))}
              </Grid>
              <ThemedText type="small" themeColor="textSecondary">
                {t('settings.designMore')}
              </ThemedText>
              <SeasonalToggle />
            </Section>

            <Section title={t('profile.language')}>
              <Segmented<LangSetting>
                value={setting}
                onChange={setLanguage}
                options={[
                  { value: 'ro', label: 'Română' },
                  { value: 'en', label: 'English' },
                  { value: 'system', label: t('settings.appearance.system') },
                ]}
              />
            </Section>

            <Section title={t('settings.currency')}>
              <CurrencySetting />
            </Section>

            <Section title={t('settings.notifications')}>
              <PushToggle />
            </Section>
          </>
        }
        side={
          <>
            <Section title={t('settings.account')}>
              <AccountCard />
            </Section>

            <Section title={t('settings.devices')}>
              <Devices />
            </Section>

            <View style={{ gap: Spacing.three }}>
              <Button title={t('common.signOut')} variant="danger" icon="log-out-outline" onPress={signOut} />
              <DeleteAccount />
            </View>
          </>
        }
      />
    </Screen>
  );
}

/** A small swatch of the design, drawn in its own colours and display face. */
function DesignCard({ id, selected, onPress }: { id: DesignId; selected: boolean; onPress: () => void }) {
  const { lang } = useI18n();
  const theme = useTheme();
  const scheme = useColorScheme();
  const design = Designs[id];
  const c = design.colors[scheme];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.three,
        padding: Spacing.two,
        paddingRight: Spacing.three,
        borderRadius: design.shape.radius.lg,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? theme.primary : theme.border,
        backgroundColor: theme.backgroundElement,
        opacity: pressed ? 0.75 : 1,
      })}>
      <View
        style={{
          width: 88,
          height: 64,
          borderRadius: design.shape.radius.md,
          backgroundColor: c.background,
          borderWidth: Math.max(1, design.shape.stroke),
          borderColor: c.border,
          padding: Spacing.two,
          justifyContent: 'space-between',
        }}>
        <ThemedText style={{ color: c.text, fontFamily: design.fonts.display, fontSize: 20, lineHeight: 22 }}>Aa</ThemedText>
        <Row gap={Spacing.one}>
          {[c.primaryFill, c.accent, c.success].map((color, i) => (
            <View
              key={i}
              style={{
                width: 12,
                height: 12,
                borderRadius: Math.min(design.shape.radius.pill, 6),
                backgroundColor: color,
                borderWidth: design.shape.buttonOutline ? 1 : 0,
                borderColor: c.text,
              }}
            />
          ))}
        </Row>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="heading" style={{ fontFamily: design.fonts.display }}>
          {design.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {design.tagline[lang]}
        </ThemedText>
      </View>
      {selected ? <Icon name="checkmark-circle" size={24} color="primary" /> : null}
    </Pressable>
  );
}

/** Holiday decorations on/off — only shown while the season is on. */
function SeasonalToggle() {
  const t = useT();
  const theme = useTheme();
  const { seasonalDecor, setSeasonalDecor } = usePreferences();
  if (!christmasActive()) return null;
  return (
    <Row style={{ justifyContent: 'space-between' }} gap={Spacing.three}>
      <View style={{ flex: 1 }}>
        <ThemedText type="bold">{t('seasonal.decor')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('seasonal.decorHelp')}
        </ThemedText>
      </View>
      <Switch
        value={seasonalDecor}
        onValueChange={setSeasonalDecor}
        trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
        thumbColor={theme.text}
        accessibilityLabel={t('seasonal.decor')}
      />
    </Row>
  );
}

function PushToggle() {
  const t = useT();
  const theme = useTheme();
  const me = useMe();
  const { push, setPush } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  if (Platform.OS === 'web') {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {t('settings.pushWeb')}
      </ThemedText>
    );
  }

  const toggle = async (on: boolean) => {
    setBusy(true);
    setDenied(false);
    setPush(on);
    if (on) {
      const token = await registerForPush(me.id, { ask: true });
      if (!token) {
        setPush(false);
        setDenied(true);
      }
    } else {
      await supabase.from('push_tokens').delete().eq('user_id', me.id);
    }
    setBusy(false);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      <Row style={{ justifyContent: 'space-between' }} gap={Spacing.three}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold">{t('settings.push')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('settings.pushHelp')}
          </ThemedText>
        </View>
        <Switch
          value={push}
          disabled={busy}
          onValueChange={toggle}
          trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
          thumbColor={theme.text}
        />
      </Row>
      {denied ? <ErrorText message={t('settings.pushDenied')} /> : null}
    </View>
  );
}

function AccountCard() {
  const t = useT();
  const { session } = useAuth();
  const user = session?.user;
  const hasPassword = !!user?.user_metadata?.has_password;
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const mismatch = repeat.length > 0 && repeat !== password;
  const canSave = password.length >= MIN_PASSWORD && repeat === password && (code === null || code.length >= 6);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await savePassword(password, code ?? undefined);
      if (result === 'needs-code') {
        setCode('');
      } else {
        setOpen(false);
        setPassword('');
        setRepeat('');
        setCode(null);
        setSaved(true);
      }
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <Card style={{ gap: Spacing.three }}>
      <View style={{ gap: 2 }}>
        <ThemedText type="label" themeColor="textSecondary">
          {t('settings.email')}
        </ThemedText>
        <ThemedText type="bold">{user?.email}</ThemedText>
      </View>
      <Divider />
      <View style={{ gap: 2 }}>
        <ThemedText type="label" themeColor="textSecondary">
          {t('settings.password')}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {saved ? t('settings.passwordSaved') : hasPassword ? t('settings.passwordSet') : t('settings.passwordNone')}
        </ThemedText>
      </View>
      {open ? (
        <View style={{ gap: Spacing.three }}>
          <PasswordField
            label={t('settings.newPassword')}
            autoComplete="new-password"
            autoFocus
            value={password}
            onChangeText={setPassword}
          />
          <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: -Spacing.two }}>
            {t('settings.passwordRule')}
          </ThemedText>
          <PasswordField
            label={t('settings.confirmPassword')}
            autoComplete="new-password"
            value={repeat}
            onChangeText={setRepeat}
            error={mismatch ? t('settings.passwordMismatch') : null}
          />
          {code !== null ? (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                {t('settings.passwordCode')}
              </ThemedText>
              <TextField
                label={t('signIn.code')}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={10}
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
              />
            </>
          ) : null}
          {error ? <ErrorText message={error} /> : null}
          <Row>
            <Button title={t('common.save')} small loading={busy} disabled={!canSave} onPress={save} />
            <Button
              title={t('common.cancel')}
              small
              variant="ghost"
              onPress={() => {
                setOpen(false);
                setPassword('');
                setRepeat('');
                setCode(null);
                setError(null);
              }}
            />
          </Row>
        </View>
      ) : (
        <Button
          title={hasPassword || saved ? t('settings.changePassword') : t('settings.setPassword')}
          icon="key-outline"
          variant="secondary"
          small
          style={{ alignSelf: 'flex-start' }}
          onPress={() => {
            setSaved(false);
            setOpen(true);
          }}
        />
      )}
    </Card>
  );
}

/** Required by the app stores: the account and everything in it goes, for good. */
function DeleteAccount() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button title={t('settings.deleteAccount')} variant="danger" icon="trash-outline" onPress={() => setOpen(true)} />
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        {open ? <DeleteAccountSheet onClose={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}

/** Password (or an email code, for accounts without one) first, then "Are you sure?", then delete. */
function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const theme = useTheme();
  const { session } = useAuth();
  const email = session?.user.email ?? '';
  const [verifier] = useState(createVerifier);
  const [mode, setMode] = useState<'password' | 'code'>(session?.user.user_metadata?.has_password ? 'password' : 'code');
  const [password, setPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Leaving without deleting ends the proof session, so it doesn't linger as a signed-in device.
  const close = () => {
    verifier.auth.signOut({ scope: 'local' }).catch(() => {});
    onClose();
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  const askToConfirm = (accessToken: string) =>
    confirm(
      t('settings.deleteAccountConfirm'),
      t('settings.deleteAccountBody'),
      t('settings.deleteAccountAction'),
      () => run(() => deleteAccount(accessToken)),
      t('common.cancel'),
    );

  const checkPassword = () =>
    run(async () => {
      const { data, error } = await verifier.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.code === 'invalid_credentials' ? t('settings.deleteWrongPassword') : errorMessage(error));
      askToConfirm(data.session.access_token);
    });

  const sendCode = () =>
    run(async () => {
      const { error } = await verifier.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (error) throw error;
      setCodeSent(true);
    });

  const checkCode = () =>
    run(async () => {
      const { data, error } = await verifier.auth.verifyOtp({ email, token: code, type: 'email' });
      if (error || !data.session) throw new Error((error ? errorMessage(error) : t('settings.deleteWrongCode')));
      askToConfirm(data.session.access_token);
    });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom']}>
      <View style={{ padding: Spacing.three, gap: Spacing.three }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <ThemedText type="heading">{t('settings.deleteAccount')}</ThemedText>
          <IconButton name="close" label={t('common.close')} onPress={close} />
        </Row>
        <ThemedText themeColor="textSecondary">{t('settings.deleteAccountBody')}</ThemedText>

        {mode === 'password' ? (
          <>
            <PasswordField
              label={t('settings.deleteYourPassword')}
              autoComplete="current-password"
              autoFocus
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={() => password && checkPassword()}
            />
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('signIn.continue')} variant="danger" loading={busy} disabled={!password} onPress={checkPassword} />
            <Button
              title={t('settings.deleteUseCode')}
              variant="ghost"
              small
              style={{ alignSelf: 'flex-start' }}
              onPress={() => {
                setError(null);
                setMode('code');
              }}
            />
          </>
        ) : !codeSent ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {t('settings.deleteCodeHelp', { email })}
            </ThemedText>
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('settings.deleteSendCode')} variant="secondary" icon="mail-outline" loading={busy} onPress={sendCode} />
          </>
        ) : (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {t('settings.deleteCodeSent', { email })}
            </ThemedText>
            <TextField
              label={t('signIn.code')}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              autoFocus
              maxLength={10}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
            />
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('signIn.continue')} variant="danger" loading={busy} disabled={code.length < 6} onPress={checkCode} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const PLATFORM_ICON: Record<string, IconName> = {
  ios: 'phone-portrait-outline',
  android: 'phone-portrait-outline',
  web: 'laptop-outline',
};

function Devices() {
  const t = useT();
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const signOutOthers = useSignOutOthers();

  if (sessions.isPending) return <Loading />;
  if (sessions.error) return <QueryError error={sessions.error} onRetry={sessions.refetch} />;

  const list = sessions.data;
  const others = list.filter((s) => !s.is_current).length;
  const nameOf = (s: DeviceSession) => s.label ?? t('settings.unknownDevice');

  return (
    <View style={{ gap: Spacing.three }}>
      <Card style={{ gap: Spacing.three }}>
        {list.map((s, i) => (
          <View key={s.id} style={{ gap: Spacing.three }}>
            {i > 0 ? <Divider /> : null}
            <Row gap={Spacing.three}>
              <Icon name={(s.platform && PLATFORM_ICON[s.platform]) || 'help-circle-outline'} size={22} color="textSecondary" />
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="bold" numberOfLines={1}>
                  {nameOf(s)}
                </ThemedText>
                {s.is_current ? null : (
                  <ThemedText type="mono" themeColor="textSecondary">
                    {t('settings.lastActive', { ago: timeAgo(s.last_active) })}
                  </ThemedText>
                )}
              </View>
              {s.is_current ? (
                <Badge label={t('settings.thisDevice')} color="success" />
              ) : (
                <Button
                  title={t('settings.signOutDevice')}
                  variant="ghost"
                  small
                  disabled={revoke.isPending}
                  onPress={() =>
                    confirm(
                      t('settings.signOutDeviceConfirm', { name: nameOf(s) }),
                      t('settings.signOutDeviceBody'),
                      t('settings.signOutDevice'),
                      () => revoke.mutate(s.id, { onError: (e) => Alert.alert(t('common.error'), errorMessage(e)) }),
                      t('common.cancel'),
                    )
                  }
                />
              )}
            </Row>
          </View>
        ))}
      </Card>
      {others > 0 ? (
        <Button
          title={t('settings.signOutOthers')}
          variant="secondary"
          small
          loading={signOutOthers.isPending}
          style={{ alignSelf: 'flex-start' }}
          onPress={() =>
            confirm(
              t('settings.signOutOthersConfirm'),
              t('settings.signOutOthersBody'),
              t('settings.signOutDevice'),
              () => signOutOthers.mutate(undefined, { onError: (e) => Alert.alert(t('common.error'), errorMessage(e)) }),
              t('common.cancel'),
            )
          }
        />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          {t('settings.onlyThis')}
        </ThemedText>
      )}
    </View>
  );
}

/** Default ticket currency for new events: the phone's until changed here. */
function CurrencySetting() {
  const t = useT();
  const [value, setValue] = useState<Currency>(preferredCurrency);
  return (
    <View style={{ gap: Spacing.two }}>
      <Segmented<Currency>
        value={value}
        onChange={(c) => {
          setValue(c);
          setPreferredCurrency(c);
        }}
        options={CURRENCIES.map((c) => ({ value: c, label: c }))}
      />
      <ThemedText type="small" themeColor="textSecondary">
        {t('settings.currencyHelp')}
      </ThemedText>
    </View>
  );
}
