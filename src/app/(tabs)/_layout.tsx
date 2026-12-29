import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGuestGate } from '@/components/guest-upgrade';
import { PermissionsPrompt } from '@/components/permissions-prompt';
import { SnowCap } from '@/components/snow-cap';
import { ThemedText } from '@/components/themed-text';
import { Avatar, BrandMark, Button, type IconName } from '@/components/ui';
import { Radius, Spacing, Stroke } from '@/constants/theme';
import { useLayout } from '@/hooks/use-layout';
import { useDesign, useTheme } from '@/hooks/use-theme';
import { useFriendRequests } from '@/features/friends';
import { useT } from '@/lib/i18n';
import { useAuth, useMe } from '@/providers/auth-provider';

const ICONS: Record<string, [IconName, IconName]> = {
  index: ['home-outline', 'home'],
  discover: ['compass-outline', 'compass'],
  friends: ['people-outline', 'people'],
  profile: ['person-outline', 'person'],
};

function tabIcon(name: string) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Ionicons name={ICONS[name][focused ? 1 : 0]} size={23} color={color as string} />;
  };
}

/** The amber "+" in the middle opens the create sheet instead of a tab. */
function CreateButton({ label }: { label: string }) {
  const { colors: theme, shape } = useDesign();
  const { requireAccount } = useGuestGate();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 52, height: 52 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => requireAccount(() => router.push('/create'))}
        style={({ pressed }) => ({
          width: 52,
          height: 52,
          borderRadius: Math.min(Radius.pill, 26),
          backgroundColor: theme.primaryFill,
          borderWidth: shape.buttonOutline ? Stroke.width : 0,
          borderColor: theme.text,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.8 : 1,
        })}>
        <Ionicons name="add" size={28} color={theme.onPrimary} />
      </Pressable>
      {/* Holiday snow on the "+" — decorative overlay, the 52 px hit target is unchanged. */}
      <SnowCap variant="button" />
      </View>
    </View>
  );
}

/** On a computer the tabs become a side bar: wordmark, the pages, a big Create, and you at the bottom. */
function SideBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  const me = useMe();
  const { requireAccount } = useGuestGate();

  const go = (index: number) => {
    const route = state.routes[index];
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name, route.params);
  };

  return (
    <View
      style={{
        width: 240,
        flexShrink: 0,
        minHeight: 0,
        borderRightWidth: 1,
        borderRightColor: theme.border,
        backgroundColor: theme.background,
        paddingTop: insets.top + Spacing.five,
        paddingBottom: Spacing.four,
        paddingHorizontal: Spacing.three,
        gap: Spacing.five,
      }}>
      <View style={{ paddingHorizontal: Spacing.three }}>
        <BrandMark size={48} />
      </View>

      <View style={{ gap: Spacing.one }}>
        {state.routes.map((route, index) => {
          if (!ICONS[route.name]) return null;
          const focused = state.index === index;
          const label = descriptors[route.key].options.title ?? route.name;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onPress={() => go(index)}
              style={({ pressed, hovered }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.three,
                paddingHorizontal: Spacing.three,
                minHeight: 48,
                borderRadius: Radius.md,
                backgroundColor: focused ? theme.backgroundSelected : hovered ? theme.backgroundElement : 'transparent',
                opacity: pressed ? 0.75 : 1,
              })}>
              <Ionicons name={ICONS[route.name][focused ? 1 : 0]} size={22} color={focused ? theme.text : theme.textSecondary} />
              <ThemedText type={focused ? 'bold' : 'default'} themeColor={focused ? 'text' : 'textSecondary'} style={{ fontSize: 17 }}>
                {label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      <Button title={t('tabs.create')} icon="add" onPress={() => requireAccount(() => router.push('/create'))} />

      <View style={{ flex: 1 }} />

      <Pressable
        onPress={() => go(state.routes.findIndex((r) => r.name === 'profile'))}
        style={({ hovered }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: Spacing.two,
          padding: Spacing.two,
          borderRadius: Radius.md,
          backgroundColor: hovered ? theme.backgroundElement : 'transparent',
        })}>
        <Avatar uri={me.avatar_url} name={me.display_name} size={36} />
        <View style={{ flex: 1 }}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {me.display_name}
          </ThemedText>
          <ThemedText type="mono" themeColor="textSecondary" numberOfLines={1}>
            @{me.username}
          </ThemedText>
        </View>
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const { colors: theme, fonts, shape } = useDesign();
  const t = useT();
  const { wide } = useLayout();
  const requests = useFriendRequests();
  const { isGuest } = useAuth();
  const { requireAccount } = useGuestGate();
  // Guests (no account) see Home and Profile; Discover and Friends open the "save your account" sheet.
  const accountsOnly = { tabPress: (e: { preventDefault: () => void }) => void (requireAccount() || e.preventDefault()) };
  const incoming = requests.data?.incoming.length ?? 0;
  const insets = useSafeAreaInsets();
  // Sits on the bottom edge; pads for the home indicator (never less than 12) instead of a fixed height.
  const bottomPad = Math.max(12, insets.bottom);
  return (
    <>
      <Tabs
        tabBar={wide ? (props) => <SideBar {...props} /> : undefined}
        screenOptions={{
          headerShown: false,
          tabBarPosition: wide ? 'left' : 'bottom',
          tabBarActiveTintColor: theme.text,
          tabBarInactiveTintColor: theme.textSecondary,
          tabBarLabelStyle: shape.tabCapsules
            ? { fontFamily: fonts.sansSemiBold, fontSize: 9.5, letterSpacing: 0.6, textTransform: 'uppercase' }
            : { fontFamily: fonts.sansMedium, fontSize: 11 },
          // Holiday snow along the top edge of the bar (renders nothing outside the season).
          tabBarBackground: () => (
            <View style={{ flex: 1, backgroundColor: theme.background }}>
              <SnowCap variant="bar" />
            </View>
          ),
          tabBarStyle: {
            backgroundColor: theme.background,
            borderTopColor: theme.border,
            height: 56 + 8 + bottomPad,
            paddingTop: 8,
            paddingBottom: bottomPad,
          },
        }}>
        <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: tabIcon('index') }} />
        <Tabs.Screen name="discover" options={{ title: t('tabs.discover'), tabBarIcon: tabIcon('discover') }} listeners={accountsOnly} />
        <Tabs.Screen
          name="new"
          options={{ title: t('tabs.create'), tabBarButton: () => <CreateButton label={t('tabs.create')} /> }}
        />
        <Tabs.Screen
          name="friends"
          listeners={accountsOnly}
          options={{
            title: t('tabs.friends'),
            tabBarIcon: tabIcon('friends'),
            tabBarBadge: incoming || undefined,
            tabBarBadgeStyle: { backgroundColor: theme.primaryFill, color: theme.onPrimary, fontSize: 10 },
          }}
        />
        <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: tabIcon('profile') }} />
      </Tabs>
      {/* First time in: notifications + location, asked once per device. Guests get notifications with an account. */}
      {isGuest ? null : <PermissionsPrompt />}
    </>
  );
}
