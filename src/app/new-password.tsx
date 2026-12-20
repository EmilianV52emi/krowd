import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, ErrorText, PasswordField, Screen, TextField } from '@/components/ui';
import { MIN_PASSWORD, savePassword } from '@/features/account';
import { useT } from '@/lib/i18n';
import { errorMessage } from '@/lib/errors';

/** Shown after "forgot password" got you back in with an email code. */
export default function NewPasswordScreen() {
  const t = useT();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = repeat.length > 0 && repeat !== password;
  const canSave = password.length >= MIN_PASSWORD && repeat === password && (code === null || code.length >= 6);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await savePassword(password, code ?? undefined);
      if (result === 'needs-code') setCode('');
      else router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <Screen
      footer={
        <>
          <Button title={t('common.save')} loading={busy} disabled={!canSave} onPress={save} />
          <Button title={t('newPassword.later')} variant="ghost" onPress={() => router.back()} />
        </>
      }>
      <ThemedText themeColor="textSecondary">{t('newPassword.body')}</ThemedText>
      <PasswordField label={t('settings.newPassword')} autoComplete="new-password" autoFocus value={password} onChangeText={setPassword} />
      <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: -20 }}>
        {t('settings.passwordRule')}
      </ThemedText>
      <PasswordField
        label={t('settings.confirmPassword')}
        autoComplete="new-password"
        value={repeat}
        onChangeText={setRepeat}
        onSubmitEditing={() => canSave && save()}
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
    </Screen>
  );
}
