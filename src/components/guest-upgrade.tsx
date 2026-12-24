import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, Icon, PasswordField, Row, TextField, type IconName } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { setUpgradePassword, startEmailUpgrade, verifyEmailUpgrade } from '@/lib/guest-auth';
import { useT } from '@/lib/i18n';
import { linkOAuth } from '@/lib/oauth';
import { takeOAuthError } from '@/lib/oauth-providers';
import { useAuth } from '@/providers/auth-provider';

// Guests (joined through an invite link, no account) can do everything a guest on the list
// can. Anything that needs an account opens this sheet instead of an error, and the sheet
// saves the account in place: same user id, so nothing they added is lost.

type Gate = {
  /** Runs `action` for accounts; for guests opens the upgrade sheet. Returns whether it ran. */
  requireAccount: (action?: () => void) => boolean;
  openUpgrade: (reason?: 'save' | 'needAccount') => void;
};

const GateContext = createContext<Gate | null>(null);

export function GuestGateProvider({ children }: PropsWithChildren) {
  const { isGuest } = useAuth();
  const [open, setOpen] = useState<'save' | 'needAccount' | null>(null);
  // Back from "Continue with Google" with an error (that Google account is already on Krowd…).
  const [returnError, setReturnError] = useState<string | null>(null);

  useEffect(() => {
    if (!isGuest) return;
    const e = takeOAuthError();
    if (!e) return;
    // Next tick, and never cancelled: the error is taken once, so a Strict Mode re-run mustn't lose it.
    setTimeout(() => {
      setReturnError(errorMessage(e));
      setOpen('save');
    }, 0);
  }, [isGuest]);

  const openUpgrade = useCallback((reason: 'save' | 'needAccount' = 'save') => setOpen(reason), []);
  const requireAccount = useCallback(
    (action?: () => void) => {
      if (isGuest) {
        setOpen('needAccount');
        return false;
      }
      action?.();
      return true;
    },
    [isGuest],
  );

  return (
    <GateContext.Provider value={{ requireAccount, openUpgrade }}>
      {children}
      {/* Mounted per opening, so every time starts at the first step. */}
      {isGuest && open ? (
        <UpgradeSheet
          visible
          reason={open}
          initialError={returnError}
          onClose={() => {
            setOpen(null);
            setReturnError(null);
          }}
        />
      ) : null}
    </GateContext.Provider>
  );
}

export function useGuestGate() {
  const ctx = useContext(GateContext);
  if (!ctx) throw new Error('useGuestGate must be used inside <GuestGateProvider>');
  return ctx;
}

type Step = 'choose' | 'email' | 'code' | 'password' | 'done';

function UpgradeSheet({
  visible,
  reason,
  initialError,
  onClose,
}: {
  visible: boolean;
  reason: 'save' | 'needAccount';
  initialError: string | null;
  onClose: () => void;
}) {
  const t = useT();
  const [step, setStep] = useState<Step>('choose');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const google = () => run(() => linkOAuth('google')); // the web leaves the page here
  const sendCode = () =>
    run(async () => {
      const { needsCode } = await startEmailUpgrade(email);
      setStep(needsCode ? 'code' : 'password');
    });
  const confirm = () =>
    run(async () => {
      await verifyEmailUpgrade(email, code);
      setStep('password');
    });
  const savePassword = () =>
    run(async () => {
      await setUpgradePassword(password);
      setStep('done');
    });

  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: Spacing.three }}>
        {step === 'done' ? (
          <>
            <Row>
              <Icon name="checkmark-circle" color="success" />
              <ThemedText type="bold" style={{ flex: 1 }}>
                {t('guest.saved')}
              </ThemedText>
            </Row>
            <Button title={t('common.done')} onPress={onClose} />
          </>
        ) : (
          <>
            <ThemedText type="heading">{t(reason === 'needAccount' ? 'guest.needAccountTitle' : 'guest.sheetTitle')}</ThemedText>
            {step === 'choose' ? (
              <>
                <View style={{ gap: Spacing.two }}>
                  <Perk icon="sparkles-outline" text={t('guest.perkKeep')} />
                  <Perk icon="calendar-outline" text={t('guest.perkHistory')} />
                  <Perk icon="notifications-outline" text={t('guest.perkNotify')} />
                  <Perk icon="star-outline" text={t('guest.perkCohost')} />
                </View>
                {error ? <ErrorText message={error} /> : null}
                <Button title={t('join.google')} icon="logo-google" loading={busy} onPress={google} />
                <Button title={t('guest.withEmail')} icon="mail-outline" variant="secondary" disabled={busy} onPress={() => setStep('email')} />
              </>
            ) : null}

            {step === 'email' ? (
              <>
                <TextField
                  label={t('guest.emailLabel')}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  placeholder={t('signIn.emailPlaceholder')}
                  returnKeyType="send"
                  onSubmitEditing={validEmail ? sendCode : undefined}
                />
                {error ? <ErrorText message={error} /> : null}
                <Button title={t('guest.sendCode')} loading={busy} disabled={!validEmail} onPress={sendCode} />
              </>
            ) : null}

            {step === 'code' ? (
              <>
                <ThemedText themeColor="textSecondary">{t('guest.codeSent', { email: email.trim() })}</ThemedText>
                <TextField
                  label={t('guest.codeLabel')}
                  value={code}
                  onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={10}
                  placeholder="123456"
                />
                {error ? <ErrorText message={error} /> : null}
                <Button title={t('guest.confirm')} loading={busy} disabled={code.length < 6} onPress={confirm} />
              </>
            ) : null}

            {step === 'password' ? (
              <>
                <PasswordField
                  label={t('guest.passwordLabel')}
                  value={password}
                  onChangeText={setPassword}
                  autoComplete="new-password"
                  textContentType="newPassword"
                />
                {error ? <ErrorText message={error} /> : null}
                <Button title={t('guest.setPassword')} loading={busy} disabled={password.length < 6} onPress={savePassword} />
                <Button title={t('guest.later')} variant="ghost" disabled={busy} onPress={() => setStep('done')} />
              </>
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

function Perk({ icon, text }: { icon: IconName; text: string }) {
  return (
    <Row>
      <Icon name={icon} color="primary" size={18} />
      <ThemedText style={{ flex: 1 }}>{text}</ThemedText>
    </Row>
  );
}

const DISMISS_KEY = 'krowd.guestBannerHidden';

/** On a party page, for guests: who they're signed in as and a compact "Save account". Hides for this visit. */
export function GuestBanner() {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const t = useT();
  const { isGuest, profile } = useAuth();
  const { openUpgrade } = useGuestGate();
  const [hidden, setHidden] = useState(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (!isGuest || hidden) return null;

  const hide = () => {
    setHidden(true);
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {}
  };

  return (
    <View style={[styles.banner, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small">{t('guest.banner', { name: profile?.display_name ?? '' })}</ThemedText>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button small variant="ghost" title={t('guest.dismiss')} onPress={hide} />
        <Button small title={t('guest.save')} onPress={() => openUpgrade('save')} />
      </Row>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    banner: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  });
