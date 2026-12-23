import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { SeasonalBackdrop } from '@/components/seasonal-backdrop';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, PasswordField, Segmented, TextField } from '@/components/ui';
import { KROWD_LOGO } from '@/constants/images';
import { Spacing } from '@/constants/theme';
import { MIN_PASSWORD } from '@/features/account';
import { useLayout } from '@/hooks/use-layout';
import { useDesign } from '@/hooks/use-theme';
import { useI18n, type Lang } from '@/lib/i18n';
import { startOAuth } from '@/lib/oauth';
import { fetchEnabledProviders, takeOAuthError, type EnabledProviders, type OAuthProvider } from '@/lib/oauth-providers';
import { pendingNewPassword } from '@/lib/pending-password';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';

/**
 * Email + password: sign in, or create an account. The email code is only the way back in
 * when you forgot your password (then the app asks for a new one) — and, if the project
 * asks for it, the one-time check that a new account's email is really yours.
 */
const PROVIDER_NAME: Record<OAuthProvider, string> = { google: 'Google', apple: 'Apple' };

type Step = 'signIn' | 'signUp' | 'confirm' | 'forgot' | 'forgotCode';

export default function SignInScreen() {
  const { colors: theme, fonts, shape } = useDesign();
  const { t, lang, setLanguage } = useI18n();
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  // Most iPhones (667–852 pt tall): a smaller logo and wordmark so the whole form, down to
  // "New here? Create account", fits without scrolling.
  const compact = useWindowDimensions().height < 900;
  const [step, setStep] = useState<Step>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Sign-up only: typed twice so a typo doesn't lock the new account out.
  const [confirmPassword, setConfirmPassword] = useState('');
  const mismatch = !!confirmPassword && confirmPassword !== password;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  // A provider's error from the redirect we just came back from (cancelled, not configured…).
  const [error, setError] = useState<string | null>(() => {
    const e = takeOAuthError();
    return e ? errorMessage(e) : null;
  });
  const [providers, setProviders] = useState<EnabledProviders | null>(null);
  const [oauthBusy, setOauthBusy] = useState<OAuthProvider | null>(null);

  useEffect(() => {
    let active = true;
    fetchEnabledProviders().then((p) => active && setProviders(p));
    return () => {
      active = false;
    };
  }, []);

  /** Google / Apple. A provider not switched on in Supabase gets a clear line, never a dead page. */
  const social = async (provider: OAuthProvider) => {
    setError(null);
    if (providers && !providers[provider]) return setError(t('signIn.providerOff', { provider: PROVIDER_NAME[provider] }));
    setOauthBusy(provider);
    try {
      await startOAuth(provider);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      // On the web the page is already leaving; on a phone we're back from the auth browser.
      setOauthBusy(null);
    }
  };

  const cleanEmail = email.trim().toLowerCase();
  const validEmail = /\S+@\S+\.\S+/.test(cleanEmail);

  const goTo = (next: Step) => {
    setError(null);
    setCode('');
    setStep(next);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const signIn = () =>
    run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (error) setError(error.code === 'invalid_credentials' ? t('signIn.wrongPassword') : errorMessage(error));
      // On success the auth listener flips the route guard to onboarding/tabs.
    });

  const signUp = () =>
    run(async () => {
      if (password.length < MIN_PASSWORD) return setError(t('settings.passwordRule'));
      if (password !== confirmPassword) return setError(t('signIn.passwordsDontMatch'));
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        // `lang` lets the email template pick Romanian or English.
        options: { data: { lang, has_password: true } },
      });
      if (error) {
        return setError(
          error.code === 'user_already_exists' || error.code === 'email_exists' ? t('signIn.exists') : errorMessage(error),
        );
      }
      // With email confirmation on, an address that already has an account comes back with no identities.
      if (data.user && !data.user.identities?.length) return setError(t('signIn.exists'));
      // No session means the project wants the email confirmed first: a code is on its way.
      if (!data.session) goTo('confirm');
    });

  const confirm = () =>
    run(async () => {
      const { error } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code, type: 'signup' });
      if (error) setError(errorMessage(error));
    });

  const sendRecoveryCode = () =>
    run(async () => {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false, data: { lang } },
      });
      if (error) {
        return setError(error.code === 'otp_disabled' || error.status === 422 ? t('signIn.noAccount') : errorMessage(error));
      }
      goTo('forgotCode');
    });

  const recover = () =>
    run(async () => {
      pendingNewPassword.set();
      const { error } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code, type: 'email' });
      if (error) {
        pendingNewPassword.take();
        setError(errorMessage(error));
      }
    });

  const languageSwitch = (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
      <Segmented<Lang>
        compact
        value={lang}
        onChange={setLanguage}
        options={[
          { value: 'ro', label: 'RO' },
          { value: 'en', label: 'EN' },
        ]}
      />
    </View>
  );

  const brand = (
    <View style={{ gap: compact && !wide ? Spacing.two : Spacing.three }}>
      <ThemedText type="label" themeColor="primary">
        {t('signIn.kicker')}
      </ThemedText>
      <Image
        source={KROWD_LOGO}
        style={wide ? { width: 140, height: 140 } : compact ? { width: 56, height: 56 } : { width: 80, height: 80 }}
        contentFit="contain"
        accessibilityIgnoresInvertColors
      />
      <ThemedText style={[styles.wordmark, compact && styles.wordmarkCompact, wide && styles.wordmarkWide, { fontFamily: fonts.display }]}>
        Krowd
        <ThemedText style={[styles.wordmark, compact && styles.wordmarkCompact, wide && styles.wordmarkWide, { fontFamily: fonts.display, color: theme.primary }]}>.</ThemedText>
      </ThemedText>
      <ThemedText type="heading" themeColor="textSecondary" style={{ fontSize: 26, lineHeight: 31 }}>
        {t('signIn.tagline1')}
        {'\n'}
        <ThemedText type="heading" italic themeColor="textSecondary" style={{ fontSize: 26, lineHeight: 31 }}>
          {t('signIn.tagline2')}
        </ThemedText>
      </ThemedText>
    </View>
  );

  const socialButtons = (
    <View style={{ gap: Spacing.two }}>
      <Button
        title={t('signIn.google')}
        variant="secondary"
        icon="logo-google"
        loading={oauthBusy === 'google'}
        disabled={!!oauthBusy}
        onPress={() => social('google')}
      />
      <Button
        title={t('signIn.apple')}
        variant="secondary"
        icon="logo-apple"
        loading={oauthBusy === 'apple'}
        disabled={!!oauthBusy}
        onPress={() => social('apple')}
      />
      <Row2>
        <ThemedText type="small" themeColor="textSecondary">
          {t('signIn.orEmail')}
        </ThemedText>
      </Row2>
    </View>
  );

  const emailField = (
    <TextField
      label={t('signIn.email')}
      placeholder={t('signIn.emailPlaceholder')}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
      textContentType="emailAddress"
      keyboardType="email-address"
      inputMode="email"
      value={email}
      onChangeText={setEmail}
    />
  );

  const codeField = (onSubmit: () => void) => (
    <TextField
      label={t('signIn.code')}
      placeholder="00000000"
      keyboardType="number-pad"
      autoComplete="one-time-code"
      autoFocus
      maxLength={10}
      value={code}
      onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
      onSubmitEditing={onSubmit}
      style={{ fontFamily: fonts.mono, fontSize: 26, letterSpacing: 8, textAlign: 'center' }}
    />
  );

  /** Small text link, e.g. "Forgot your password?". */
  const link = (label: string, onPress: () => void, align: 'center' | 'flex-end' = 'center') => (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ alignSelf: align }}>
      {({ hovered }) => (
        <ThemedText
          type="smallBold"
          themeColor="primary"
          style={hovered || shape.underlineLinks ? { textDecorationLine: 'underline' } : undefined}>
          {label}
        </ThemedText>
      )}
    </Pressable>
  );

  const switcher = (question: string, action: string, next: Step) => (
    <Row2>
      <ThemedText type="small" themeColor="textSecondary">
        {question}
      </ThemedText>
      {link(action, () => goTo(next))}
    </Row2>
  );

  const heading = (title: string, body?: string) => (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="title">{title}</ThemedText>
      {body ? <ThemedText themeColor="textSecondary">{body}</ThemedText> : null}
    </View>
  );

  const form = (() => {
    switch (step) {
      case 'signIn':
        return (
          <View style={styles.form}>
            {heading(t('signIn.welcomeBack'))}
            {socialButtons}
            {emailField}
            <PasswordField
              label={t('signIn.password')}
              autoComplete="current-password"
              textContentType="password"
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={signIn}
            />
            {link(t('signIn.forgot'), () => goTo('forgot'), 'flex-end')}
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('signIn.signIn')} loading={busy} disabled={!validEmail || !password} onPress={signIn} />
            {switcher(t('signIn.noAccountYet'), t('signIn.createAccount'), 'signUp')}
          </View>
        );
      case 'signUp':
        return (
          <View style={styles.form}>
            {heading(t('signIn.createTitle'))}
            {socialButtons}
            {emailField}
            <PasswordField
              label={t('signIn.password')}
              autoComplete="new-password"
              textContentType="newPassword"
              value={password}
              onChangeText={setPassword}
            />
            <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: -Spacing.two }}>
              {t('settings.passwordRule')}
            </ThemedText>
            <PasswordField
              label={t('signIn.confirmPassword')}
              autoComplete="new-password"
              textContentType="newPassword"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              onSubmitEditing={signUp}
              error={mismatch ? t('signIn.passwordsDontMatch') : null}
            />
            {error ? <ErrorText message={error} /> : null}
            <Button
              title={t('signIn.createAccount')}
              loading={busy}
              disabled={!validEmail || password.length < MIN_PASSWORD || confirmPassword !== password}
              onPress={signUp}
            />
            {switcher(t('signIn.haveAccount'), t('signIn.signIn'), 'signIn')}
          </View>
        );
      case 'confirm':
        return (
          <View style={styles.form}>
            {heading(t('signIn.confirmTitle'), t('signIn.sentTo', { email: cleanEmail }))}
            {codeField(confirm)}
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('signIn.continue')} loading={busy} disabled={code.length < 6} onPress={confirm} />
            {link(t('signIn.back'), () => goTo('signUp'))}
          </View>
        );
      case 'forgot':
        return (
          <View style={styles.form}>
            {heading(t('signIn.forgotTitle'), t('signIn.forgotBody'))}
            {emailField}
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('signIn.send')} loading={busy} disabled={!validEmail} onPress={sendRecoveryCode} />
            {link(t('signIn.back'), () => goTo('signIn'))}
          </View>
        );
      case 'forgotCode':
        return (
          <View style={styles.form}>
            {heading(t('signIn.forgotTitle'), t('signIn.sentTo', { email: cleanEmail }))}
            {codeField(recover)}
            {error ? <ErrorText message={error} /> : null}
            <Button title={t('signIn.continue')} loading={busy} disabled={code.length < 6} onPress={recover} />
            {link(t('signIn.back'), () => goTo('forgot'))}
          </View>
        );
    }
  })();

  // On a computer: the brand on a panel to the left, the form centred on the right.
  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.background }}>
        <SeasonalBackdrop />
        <View style={[styles.brandPanel, { backgroundColor: theme.backgroundElement, borderRightColor: theme.border }]}>{brand}</View>
        <View style={{ flex: 1, padding: Spacing.five }}>
          {languageSwitch}
          <View style={{ flex: 1, justifyContent: 'center', width: '100%', maxWidth: 420, alignSelf: 'center' }}>{form}</View>
        </View>
      </View>
    );
  }

  return (
    // The bottom inset goes on the scroll content instead, so the last link scrolls clear of the home indicator.
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: theme.background }}>
      <SeasonalBackdrop />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // On the web the page already shrinks to the visible area (public/index.html); avoiding again would jump twice.
        enabled={Platform.OS !== 'web'}
        style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[
            styles.container,
            compact && { gap: Spacing.four },
            // Room under the button: with the keyboard (and AutoFill bar) up it can still scroll fully into view.
            { paddingBottom: Math.max(48, insets.bottom + Spacing.five) },
          ]}
          keyboardShouldPersistTaps="handled"
          // Phone only. On the web react-native-web blurs the field on ANY scroll — including the one that
          // brings the email field into view when it's tapped — so the keyboard closed right after opening.
          keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}>
          {languageSwitch}
          {brand}
          {form}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Row2({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' }}>{children}</View>;
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    gap: Spacing.five,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    justifyContent: 'space-between',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  form: { gap: Spacing.three },
  wordmark: { fontSize: 96, lineHeight: 92, letterSpacing: -1 },
  wordmarkCompact: { fontSize: 64, lineHeight: 64 },
  wordmarkWide: { fontSize: 168, lineHeight: 160, letterSpacing: -2 },
  brandPanel: { flex: 1, maxWidth: 720, justifyContent: 'center', padding: Spacing.six, borderRightWidth: 1 },
});
