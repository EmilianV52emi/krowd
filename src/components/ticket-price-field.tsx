import { Switch, View } from 'react-native';

import { CurrencyPicker } from '@/components/currency-picker';
import { ThemedText } from '@/components/themed-text';
import { FieldLabel, Row, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Currency } from '@/lib/currency';
import { useT } from '@/lib/i18n';

/** "60" / "59,90" → number, "" → null (no price yet), anything else → NaN. */
export function parsePrice(s: string) {
  const v = s.trim().replace(',', '.');
  if (!v) return null;
  return /^\d{1,6}(\.\d{1,2})?$/.test(v) ? Number(v) : NaN;
}

type Props = {
  paid: boolean;
  onPaidChange: (paid: boolean) => void;
  price: string;
  onPriceChange: (price: string) => void;
  currency: Currency;
  onCurrencyChange: (c: Currency) => void;
};

/** "Paid ticket" switch (off = free); the price and its currency only show when it's on. */
export function TicketPriceField({ paid, onPaidChange, price, onPriceChange, currency, onCurrencyChange }: Props) {
  const t = useT();
  const theme = useTheme();
  const invalid = paid && Number.isNaN(parsePrice(price));
  return (
    <View style={{ gap: Spacing.three }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold">{t('eventForm.paidTicket')}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {t('eventForm.paidTicketHelp')}
          </ThemedText>
        </View>
        <Switch
          value={paid}
          onValueChange={onPaidChange}
          trackColor={{ true: theme.primaryFill, false: theme.backgroundSelected }}
          thumbColor={theme.text}
        />
      </Row>
      {paid ? (
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <TextField
              label={t('eventForm.price')}
              placeholder={t('eventForm.pricePlaceholder')}
              keyboardType="decimal-pad"
              value={price}
              onChangeText={onPriceChange}
              maxLength={9}
              error={invalid ? t('eventForm.priceInvalid') : null}
            />
          </View>
          <View style={{ gap: Spacing.two }}>
            <FieldLabel>{t('currency.label')}</FieldLabel>
            <CurrencyPicker value={currency} onChange={onCurrencyChange} />
          </View>
        </Row>
      ) : null}
    </View>
  );
}
