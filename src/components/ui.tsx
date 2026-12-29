import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Children, useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SeasonalBackdrop } from '@/components/seasonal-backdrop';
import { ThemedText } from '@/components/themed-text';
import { KROWD_LOGO } from '@/constants/images';
import { activeDesign, Designs, Gutter, MaxContentWidth, Stroke, WideContentWidth, Radius, SoftOf, Spacing, type ThemeColor } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme, useThemeFonts } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: ThemeColor }) {
  const theme = useTheme();
  return <Ionicons name={name} size={size} color={theme[color ?? 'text']} />;
}

// --- Layout --------------------------------------------------------------------

export type HeaderProps = {
  /** Mono line above the title, e.g. "JOI · 15 OCT". */
  kicker?: string;
  title: string;
  /** Rendered after the title in serif italic ("Salut, *Robert*"). */
  italic?: string;
  right?: ReactNode;
  /** Shows the Krowd logo + wordmark above the kicker (the Home screen's top bar). */
  brand?: boolean;
};

/** The Krowd logo, optionally followed by the "Krowd." wordmark in the design's display font. */
export function BrandMark({ size = 32, wordmark = true }: { size?: number; wordmark?: boolean }) {
  const theme = useTheme();
  const fonts = useThemeFonts();
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel="Krowd"
      style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(size / 4) }}>
      <Image source={KROWD_LOGO} style={{ width: size, height: size }} contentFit="contain" />
      {wordmark ? (
        <ThemedText style={{ fontFamily: fonts.display, fontSize: size * 0.85, lineHeight: size }}>
          Krowd<ThemedText style={{ fontFamily: fonts.display, fontSize: size * 0.85, lineHeight: size, color: theme.primary }}>.</ThemedText>
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Big serif title used by the tab screens, which have no native header. */
export function ScreenHeader({ kicker, title, italic, right, brand }: HeaderProps) {
  const theme = useTheme();
  const capsule = Designs[activeDesign()].shape.kickerCapsule;
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <View style={{ flex: 1, gap: capsule ? Spacing.two : Spacing.one }}>
        {brand ? (
          <View style={{ marginBottom: Spacing.two }}>
            <BrandMark size={34} />
          </View>
        ) : null}
        {kicker ? (
          capsule ? (
            // Minimalist: the kicker in a solid pill, like a screen-title capsule.
            <View
              style={{
                alignSelf: 'flex-start',
                height: 28,
                paddingHorizontal: 14,
                borderRadius: Radius.pill,
                backgroundColor: theme.primaryFill,
                justifyContent: 'center',
              }}>
              <ThemedText type="label" themeColor="onPrimary" style={{ letterSpacing: 1 }}>
                {kicker}
              </ThemedText>
            </View>
          ) : (
            <ThemedText type="label" themeColor="textSecondary">
              {kicker}
            </ThemedText>
          )
        ) : null}
        <ThemedText type="title" numberOfLines={2}>
          {title}
          {italic ? (
            <ThemedText type="title" italic>
              {' '}
              {italic}
            </ThemedText>
          ) : null}
        </ThemedText>
      </View>
      {right}
    </Row>
  );
}

/** Roughly the footer bar (button + padding) plus a buffer. */
const FOOTER_CLEARANCE = 96;

type ScreenProps = PropsWithChildren<{
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  /** Draws a ScreenHeader and pads for the status bar (screens without a native header). */
  header?: HeaderProps;
  /** On a computer, use the whole width (grids, columns) instead of a phone-width column. Forms stay narrow. */
  wide?: boolean;
  style?: StyleProp<ViewStyle>;
}>;

export function Screen({ children, scroll = true, refreshing, onRefresh, footer, header, wide, style }: ScreenProps) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const big = wide && layout.wide;
  const desktopPad = layout.width >= 1200 ? 32 : 24;
  const widthStyle = big && { maxWidth: WideContentWidth, paddingHorizontal: desktopPad };
  const webNoOverflowX = Platform.OS === 'web' ? ({ overflowX: 'hidden' } as unknown as ViewStyle) : null;
  const content = (
    <View
      style={[
        styles.screenInner,
        widthStyle,
        header && { paddingTop: insets.top + (layout.wide ? Spacing.five : Spacing.four) },
        // Without a footer the last control (a form's submit button) must clear the home indicator.
        !footer && { paddingBottom: Spacing.six + insets.bottom },
        // With one, leave a footer's worth of room under the last card: if iOS (PWA, keyboard
        // closing) briefly sizes the app taller than what's visible, nothing ends up behind the bar.
        !!footer && { paddingBottom: FOOTER_CLEARANCE + insets.bottom },
        !scroll && { flex: 1 },
        style,
      ]}>
      {header ? <ScreenHeader {...header} /> : null}
      {children}
    </View>
  );
  return (
    // minHeight: 0 lets the scroll area shrink when iOS changes the viewport, so the footer
    // (Invite / Edit, Post…) is never pushed below the screen edge.
    <View style={[{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: theme.background }, webNoOverflowX]}>
      <SeasonalBackdrop />
      {scroll ? (
        <ScrollView
          style={[{ flex: 1, minHeight: 0, width: '100%' }, webNoOverflowX]}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.textSecondary} />
            ) : undefined
          }>
          {content}
        </ScrollView>
      ) : (
        content
      )}
      {footer ? (
        <View
          style={[
            styles.footer,
            // 12 px above the home indicator (or the bottom edge when there is none).
            { borderTopColor: theme.border, backgroundColor: theme.background, paddingBottom: 12 + insets.bottom },
          ]}>
          <View style={[styles.footerInner, big && { maxWidth: WideContentWidth - 2 * desktopPad }]}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Lays children out in as many equal columns as fit (each at least `minItemWidth`),
 * one column on a phone. Measures itself, so it works inside sidebars and split views.
 */
export function Grid({
  children,
  minItemWidth = 320,
  maxColumns = 4,
  gap = Spacing.four,
  equalHeight = false,
}: PropsWithChildren<{ minItemWidth?: number; maxColumns?: number; gap?: number; equalHeight?: boolean }>) {
  const { width: viewportWidth, wide } = useLayout();
  const [measured, setMeasured] = useState(0);
  const items = Children.toArray(children).filter(Boolean);
  // Estimate width before first onLayout so desktop doesn't flash a single column.
  const desktopPad = viewportWidth >= 1200 ? 64 : 48;
  const fallbackWidth = Math.max(0, Math.min(viewportWidth, wide ? viewportWidth - 240 : viewportWidth) - (wide ? desktopPad : Gutter.width * 2));
  const width = measured || fallbackWidth;
  const columns = width ? Math.max(1, Math.min(maxColumns, Math.floor((width + gap) / (minItemWidth + gap)))) : 1;
  const rowGap = columns > 1 ? gap + Spacing.two : gap;

  if (Platform.OS === 'web') {
    return (
      <View
        onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          columnGap: gap,
          rowGap,
          alignItems: equalHeight ? 'stretch' : 'start',
          width: '100%',
          minWidth: 0,
        } as unknown as ViewStyle}>
        {items.map((child, i) => (
          <View
            key={i}
            style={{
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              height: equalHeight ? '100%' : undefined,
            } as unknown as ViewStyle}>
            {child}
          </View>
        ))}
      </View>
    );
  }

  const itemWidth = columns > 1 ? Math.floor((width - gap * (columns - 1)) / columns) : undefined;
  return (
    <View
      onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: equalHeight ? 'stretch' : 'flex-start',
        columnGap: gap,
        rowGap,
        width: '100%',
      }}>
      {items.map((child, i) => (
        <View key={i} style={[itemWidth ? { width: itemWidth } : { width: '100%' }, { minWidth: 0 }]}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** Main content with a side column next to it on a computer; stacked (main first) on a phone. */
export function Columns({ main, side, sideWidth = 400 }: { main: ReactNode; side: ReactNode; sideWidth?: number }) {
  const { wide } = useLayout();
  if (!wide) {
    return (
      <View style={{ gap: 28 }}>
        {main}
        {side}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.six }}>
      <View style={{ flex: 1, minWidth: 0, gap: 28 }}>{main}</View>
      <View style={{ width: sideWidth, gap: 28 }}>{side}</View>
    </View>
  );
}

export function Row({ children, gap = Spacing.two, style }: PropsWithChildren<{ gap?: number; style?: StyleProp<ViewStyle> }>) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Section({ title, action, children }: PropsWithChildren<{ title: string; action?: ReactNode }>) {
  return (
    <View style={{ gap: Spacing.three }}>
      <Row style={{ justifyContent: 'space-between', minHeight: 24 }}>
        <ThemedText type="label" themeColor="textSecondary">
          {title}
        </ThemedText>
        {action}
      </Row>
      {children}
    </View>
  );
}

export function Card({ children, onPress, style }: PropsWithChildren<{ onPress?: () => void; style?: StyleProp<ViewStyle> }>) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const base = [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.75 }]}>
      {children}
    </Pressable>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />;
}

// --- Controls --------------------------------------------------------------------

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  /** primary = amber pill · secondary = outlined · ghost = amber text · danger = outlined brick */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, variant = 'primary', icon, loading, small, disabled, style, ...rest }: ButtonProps) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const fonts = useThemeFonts();
  const fg: ThemeColor =
    variant === 'primary' ? 'onPrimary' : variant === 'danger' ? 'danger' : variant === 'ghost' ? 'primary' : 'text';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'ghost' && { paddingHorizontal: small ? Spacing.two : Spacing.three },
        variant === 'primary' && { backgroundColor: theme.primaryFill },
        // Retro: every button carries an ink outline, the filled one too.
        variant === 'primary' && Designs[activeDesign()].shape.buttonOutline && { borderWidth: Stroke.width, borderColor: theme.text },
        variant === 'secondary' && { borderWidth: 1, borderColor: theme.text },
        variant === 'danger' && { borderWidth: 1, borderColor: theme.danger },
        { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={theme[fg]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
          <ThemedText
            themeColor={fg}
            style={{ fontFamily: variant === 'primary' ? fonts.sansBold : fonts.sansSemiBold, fontSize: small ? 14 : 16 }}>
            {title}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  color,
  label,
  outlined,
  size,
  disabled,
  busy,
}: {
  name: IconName;
  onPress: () => void;
  color?: ThemeColor;
  label: string;
  /** Round 44px outlined button, as in screen headers. */
  outlined?: boolean;
  size?: number;
  disabled?: boolean;
  /** Shows a small spinner in place of the icon and ignores taps. */
  busy?: boolean;
}) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const px = size ?? (outlined ? 20 : 24);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [
        { opacity: pressed ? 0.5 : 1, padding: 4 },
        outlined && { ...styles.roundButton, borderColor: theme.border },
      ]}>
      {busy ? (
        <View style={{ width: px, height: px, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="small" color={theme.textSecondary} />
        </View>
      ) : (
        <Icon name={name} size={px} color={color ?? 'text'} />
      )}
    </Pressable>
  );
}

export function FieldLabel({ children }: PropsWithChildren) {
  return (
    <ThemedText type="label" themeColor="textSecondary">
      {children}
    </ThemedText>
  );
}

/**
 * Web (iPhone PWA especially): the app is pinned to the visible area, so when the keyboard
 * opens the scroll area shrinks but nothing scrolls the field back into view — a field low
 * on the page ends up behind the footer. Centre it once the keyboard has settled.
 */
function keepInView(target: unknown) {
  const el = target as { scrollIntoView?: (o: ScrollIntoViewOptions) => void } | null;
  if (Platform.OS !== 'web' || !el?.scrollIntoView) return;
  for (const delay of [120, 450]) setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), delay);
}

export function TextField({ label, error, style, ...rest }: TextInputProps & { label?: string; error?: string | null }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const fonts = useThemeFonts();
  return (
    <View style={{ gap: Spacing.two }}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <TextInput
        placeholderTextColor={theme.textSecondary}
        selectionColor={theme.primary}
        style={[
          styles.input,
          {
            color: theme.text,
            fontFamily: fonts.sans,
            backgroundColor: theme.backgroundElement,
            borderColor: error ? theme.danger : theme.border,
          },
          rest.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 14 },
          style,
        ]}
        {...rest}
        onFocus={(e) => {
          keepInView(e.target);
          rest.onFocus?.(e);
        }}
        // Search, titles, messages… aren't contact details: without this iOS shows the
        // AutoFill bar (contacts / passwords) over the keyboard. Auth and profile fields
        // pass their own value (email, new-password, one-time-code, name).
        autoComplete={rest.autoComplete ?? 'off'}
      />
      {error ? <ErrorText message={error} /> : null}
    </View>
  );
}

/** Pill toggle: outlined when off, cream fill when on. */
/** A password input with a show/hide eye. */
export function PasswordField(props: Omit<TextInputProps, 'secureTextEntry'> & { label?: string; error?: string | null }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <View>
      <TextField {...props} secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} style={[{ paddingRight: 52 }, props.style]} />
      <View style={{ position: 'absolute', right: 6, bottom: props.error ? 30 : 7 }}>
        <IconButton
          name={shown ? 'eye-off-outline' : 'eye-outline'}
          label={shown ? t('common.hidePassword') : t('common.showPassword')}
          color="textSecondary"
          size={20}
          onPress={() => setShown((s) => !s)}
        />
      </View>
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const fonts = useThemeFonts();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.text : 'transparent',
          borderColor: selected ? theme.text : theme.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      {icon ? <Icon name={icon} size={14} color={selected ? 'background' : 'textSecondary'} /> : null}
      {/* Same font either way: only the colours change, so a chip never changes size when tapped. */}
      <ThemedText type="small" themeColor={selected ? 'background' : 'text'} style={{ fontFamily: fonts.sans }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** Mono-cased filter pill (radius "3 KM"): amber outline when selected. */
export function FilterPill({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.filterPill, { borderColor: selected ? theme.primary : theme.border }]}>
      <ThemedText type="mono" themeColor={selected ? 'primary' : 'textSecondary'} style={{ textTransform: 'uppercase' }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Hug the content instead of filling the row. */
  compact?: boolean;
}) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  const fonts = useThemeFonts();
  return (
    <View style={[styles.segmented, { borderColor: theme.border }, compact && { alignSelf: 'flex-start' }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segment, !compact && { flex: 1 }, active && { backgroundColor: theme.text }]}>
            <ThemedText
              type="small"
              themeColor={active ? 'background' : 'textSecondary'}
              style={{ fontFamily: active ? fonts.sansSemiBold : fonts.sans }}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

// --- Display -------------------------------------------------------------------

const AVATAR_TINTS: ThemeColor[] = ['backgroundSelected', 'accentSoft', 'successSoft', 'warningSoft'];

export function Avatar({ uri, name, size = 40 }: { uri?: string | null; name?: string | null; size?: number }) {
  const theme = useTheme();
  const fonts = useThemeFonts();
  const label = (name ?? '?').trim();
  // Retro outlines every picture in ink.
  const outline = Designs[activeDesign()].shape.buttonOutline ? { borderWidth: 1, borderColor: theme.text } : null;
  if (uri) {
    return <Image source={{ uri }} style={[{ width: size, height: size, borderRadius: size / 2 }, outline]} contentFit="cover" />;
  }
  const tint = AVATAR_TINTS[[...label].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TINTS.length];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme[tint],
        alignItems: 'center',
        justifyContent: 'center',
        ...outline,
      }}>
      <ThemedText style={{ fontFamily: fonts.display, fontSize: size * 0.5, lineHeight: size * 0.62 }}>
        {label.charAt(0).toUpperCase() || '?'}
      </ThemedText>
    </View>
  );
}

export function AvatarStack({ people, max = 5, size = 28 }: { people: { id: string; avatar_url?: string | null; display_name?: string | null }[]; max?: number; size?: number }) {
  const theme = useTheme();
  const shown = people.slice(0, max);
  return (
    <Row gap={0}>
      {shown.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i ? -size / 3 : 0, borderWidth: 2, borderColor: theme.background, borderRadius: size }}>
          <Avatar uri={p.avatar_url} name={p.display_name} size={size} />
        </View>
      ))}
      {people.length > max ? (
        <ThemedText type="mono" themeColor="textSecondary" style={{ marginLeft: Spacing.two }}>
          +{people.length - max}
        </ThemedText>
      ) : null}
    </Row>
  );
}

/** Mono, uppercase status tag on a soft tint: MERG · POATE · GAZDĂ. */
/**
 * Music genres as one line of text that wraps like a bio — no pills. Each design has its own
 * separator: Late Set "POP | METAL", Retro "#pop  #metal", Minimalist "POP • METAL".
 */
export function GenreLine({ genres, center }: { genres: string[]; center?: boolean }) {
  const theme = useTheme();
  const style = Designs[activeDesign()].shape.genres;
  const upper = style !== 'hashtags';
  const text = { fontSize: 13, lineHeight: 22, letterSpacing: upper ? 1.2 : 0.2 };
  return (
    <ThemedText type="mono" style={[text, center && { textAlign: 'center' }]}>
      {genres.map((g, i) => {
        const word = upper ? g.toUpperCase() : g.toLowerCase();
        if (style === 'hashtags') {
          return (
            <ThemedText key={g} type="mono" style={text}>
              {i ? '   ' : ''}
              <ThemedText type="mono" themeColor="textSecondary" style={text}>
                #
              </ThemedText>
              {word}
            </ThemedText>
          );
        }
        // The separator hangs on the word before it (non-breaking spaces), so a wrapped line
        // always starts with a genre, never with "|" or "•".
        const NB = '\u00A0';
        return (
          <ThemedText key={g} type="mono" style={text}>
            {word}
            {i < genres.length - 1 ? (
              <ThemedText
                type="mono"
                style={[text, { color: style === 'pipes' ? theme.border : theme.textSecondary }]}>
                {`${NB}${NB}${style === 'pipes' ? '|' : '•'}${NB} `}
              </ThemedText>
            ) : null}
          </ThemedText>
        );
      })}
    </ThemedText>
  );
}

export function Badge({ label, color = 'primary' }: { label: string; color?: ThemeColor }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme[SoftOf[color] ?? 'mutedSoft'] }]}>
      <ThemedText type="label" themeColor={color} style={{ fontSize: 10, letterSpacing: 1 }}>
        {label}
      </ThemedText>
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  const styles = useDesignStyles(makeStyles);
  const theme = useTheme();
  return (
    <View style={[styles.empty, { borderColor: theme.border }]}>
      <Icon name={icon} size={26} color="textSecondary" />
      <ThemedText type="heading" style={{ textAlign: 'center' }}>
        {title}
      </ThemedText>
      {body ? (
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
          {body}
        </ThemedText>
      ) : null}
      {action ? <View style={{ marginTop: Spacing.two }}>{action}</View> : null}
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.five, backgroundColor: theme.background }}>
      <ActivityIndicator color={theme.textSecondary} />
    </View>
  );
}

export function ErrorText({ message }: { message: string }) {
  return (
    <ThemedText type="small" themeColor="danger">
      {message}
    </ThemedText>
  );
}

export function QueryError({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const t = useT();
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.four, backgroundColor: theme.background }}>
      <EmptyState
        icon="cloud-offline-outline"
        title={t('common.somethingWrong')}
        body={errorMessage(error)}
        action={onRetry ? <Button title={t('common.retry')} variant="secondary" small onPress={onRetry} /> : null}
      />
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    scrollContent: { flexGrow: 1, alignItems: 'center', width: '100%' },
    screenInner: {
      width: '100%',
      minWidth: 0,
      maxWidth: MaxContentWidth,
      paddingHorizontal: Gutter.width,
      paddingTop: Spacing.three,
      gap: 28,
      paddingBottom: Spacing.six,
    },
    footer: { paddingHorizontal: Gutter.width, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
    footerInner: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.two },
    card: { borderRadius: Radius.lg, borderWidth: Stroke.width, padding: Spacing.three, gap: Spacing.two },
    button: {
      minHeight: 50,
      borderRadius: Radius.pill,
      paddingHorizontal: 22,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.two,
    },
    buttonSmall: { minHeight: 40, paddingHorizontal: Spacing.three },
    roundButton: {
      width: 44,
      height: 44,
      borderRadius: Radius.pill,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 0,
    },
    input: {
      borderWidth: 1,
      borderRadius: Radius.md,
      paddingHorizontal: 18,
      minHeight: 54,
      fontSize: 17,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one,
      paddingHorizontal: 14,
      minHeight: 36,
      borderRadius: Radius.pill,
      borderWidth: 1,
    },
    filterPill: { minHeight: 36, paddingHorizontal: 14, borderRadius: Radius.pill, borderWidth: 1, justifyContent: 'center' },
    segmented: { flexDirection: 'row', borderRadius: Radius.pill, borderWidth: 1, padding: 3 },
    segment: { alignItems: 'center', justifyContent: 'center', minHeight: 36, paddingHorizontal: 16, borderRadius: Radius.pill },
    badge: { borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' },
    empty: {
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: Spacing.five,
      paddingHorizontal: Spacing.four,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderRadius: Radius.lg,
    },
  });
