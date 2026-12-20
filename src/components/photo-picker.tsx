import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Icon, Row, type IconName } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDesignStyles } from '@/hooks/use-design-styles';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/lib/i18n';
import { CameraDeniedError, cropPhoto, rotatePhoto, takeOrChoose, type Photo } from '@/lib/photos';

type Options = {
  /** Width / height of the result: 1 for avatars, 4/5 for banners. */
  aspect: number;
  /** Shows a round guide (avatars). The saved image is still the square around it. */
  round?: boolean;
  /** Longest side of the saved image, in pixels. */
  maxWidth: number;
};

const MAX_ZOOM = 5;
// The cropper is a darkroom whatever the theme, so the photo reads true.
const STAGE = '#07080F';
const ON_STAGE = '#F1E9DA';

/**
 * Camera or library, then our own cropper: drag to move, pinch (or +/−) to zoom, rotate.
 * `pick()` resolves with the framed JPEG's local URI, or null if the user backs out.
 */
export function usePhotoPicker(options: Options): { pick: () => Promise<string | null>; modal: ReactNode } {
  const t = useT();
  const [step, setStep] = useState<'closed' | 'source' | 'crop'>('closed');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const pending = useRef<{ resolve: (uri: string | null) => void; reject: (e: Error) => void } | null>(null);

  const finish = (uri: string | null) => {
    pending.current?.resolve(uri);
    pending.current = null;
    setStep('closed');
    setPhoto(null);
  };

  const choose = async (source: 'camera' | 'library') => {
    setStep('closed');
    // Let the sheet finish closing; iOS won't present the picker over a dismissing modal.
    if (Platform.OS !== 'web') await new Promise((r) => setTimeout(r, 350));
    try {
      const picked = await takeOrChoose(source);
      if (!picked) return finish(null);
      setPhoto(picked);
      setStep('crop');
    } catch (e) {
      pending.current?.reject(e instanceof CameraDeniedError ? new Error(t('photo.cameraDenied')) : (e as Error));
      pending.current = null;
    }
  };

  const pick = () =>
    new Promise<string | null>((resolve, reject) => {
      pending.current = { resolve, reject };
      // A computer has no camera worth offering here; go straight to the file chooser.
      if (Platform.OS === 'web') choose('library');
      else setStep('source');
    });

  const modal = (
    <>
      <SourceSheet visible={step === 'source'} onChoose={choose} onCancel={() => finish(null)} />
      {photo ? (
        <Modal visible={step === 'crop'} animationType="slide" onRequestClose={() => finish(null)} statusBarTranslucent>
          <Cropper photo={photo} options={options} onRotate={setPhoto} onCancel={() => finish(null)} onDone={finish} />
        </Modal>
      ) : null}
    </>
  );

  return { pick, modal };
}

function SourceSheet({
  visible,
  onChoose,
  onCancel,
}: {
  visible: boolean;
  onChoose: (s: 'camera' | 'library') => void;
  onCancel: () => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const option = (icon: IconName, label: string, source: 'camera' | 'library') => (
    <Pressable
      accessibilityRole="button"
      onPress={() => onChoose(source)}
      style={({ pressed }) => [styles.sourceOption, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={24} color="primary" />
      <ThemedText type="bold">{label}</ThemedText>
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onCancel} accessibilityLabel={t('common.cancel')} />
      <View style={styles.sheetDock} pointerEvents="box-none">
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing.three) },
          ]}>
          <Row gap={Spacing.three}>
            {option('camera-outline', t('photo.take'), 'camera')}
            {option('images-outline', t('photo.library'), 'library')}
          </Row>
          <Button title={t('common.cancel')} variant="ghost" onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

function clampOffset(offset: number, base: number, zoom: number, frame: number) {
  'worklet';
  const max = Math.max(0, (base * zoom - frame) / 2);
  return Math.min(max, Math.max(-max, offset));
}

function Cropper({
  photo,
  options,
  onRotate,
  onCancel,
  onDone,
}: {
  photo: Photo;
  options: Options;
  onRotate: (p: Photo) => void;
  onCancel: () => void;
  onDone: (uri: string) => void;
}) {
  const styles = useDesignStyles(makeStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);

  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue({ zoom: 1, x: 0, y: 0 });
  // Where the +/− buttons are heading, so quick taps add up instead of reading a half-finished animation.
  const goal = useSharedValue(1);

  // The frame: as large as fits, with a margin, at the requested aspect.
  const margin = Spacing.four;
  const frameW = Math.max(0, Math.min(stage.w - margin * 2, (stage.h - margin * 2) * options.aspect));
  const frameH = frameW / options.aspect;
  // The photo covers the frame at zoom 1.
  const fit = frameW ? Math.max(frameW / photo.width, frameH / photo.height) : 0;
  const baseW = photo.width * fit;
  const baseH = photo.height * fit;
  // Gestures run on the UI thread with the callbacks they were first given, so they read sizes from here.
  const dims = useSharedValue({ baseW, baseH, frameW, frameH });
  useEffect(() => {
    dims.set({ baseW, baseH, frameW, frameH });
  }, [dims, baseW, baseH, frameW, frameH]);

  const pan = Gesture.Pan()
    .onStart(() => {
      start.set({ zoom: zoom.get(), x: x.get(), y: y.get() });
    })
    .onUpdate((e) => {
      const d = dims.get();
      x.set(clampOffset(start.get().x + e.translationX, d.baseW, zoom.get(), d.frameW));
      y.set(clampOffset(start.get().y + e.translationY, d.baseH, zoom.get(), d.frameH));
    });

  const pinch = Gesture.Pinch()
    .onStart(() => {
      start.set({ zoom: zoom.get(), x: x.get(), y: y.get() });
    })
    .onUpdate((e) => {
      const d = dims.get();
      zoom.set(Math.min(MAX_ZOOM, Math.max(1, start.get().zoom * e.scale)));
      goal.set(zoom.get());
      x.set(clampOffset(x.get(), d.baseW, zoom.get(), d.frameW));
      y.set(clampOffset(y.get(), d.baseH, zoom.get(), d.frameH));
    });

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: zoom.get() }],
  }));

  const zoomBy = (factor: number) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, goal.get() * factor));
    goal.set(z);
    zoom.set(withTiming(z, { duration: 160 }));
    x.set(withTiming(clampOffset(x.get(), baseW, z, frameW), { duration: 160 }));
    y.set(withTiming(clampOffset(y.get(), baseH, z, frameH), { duration: 160 }));
  };

  const reset = () => {
    goal.set(1);
    zoom.set(1);
    x.set(0);
    y.set(0);
  };

  const rotate = async () => {
    setBusy(true);
    try {
      onRotate(await rotatePhoto(photo));
      reset();
    } finally {
      setBusy(false);
    }
  };

  const done = async () => {
    setBusy(true);
    try {
      // From the frame's point of view back to the photo's own pixels.
      const scale = fit * zoom.get();
      const shownW = baseW * zoom.get();
      const shownH = baseH * zoom.get();
      const uri = await cropPhoto(
        photo,
        {
          originX: ((shownW - frameW) / 2 - x.get()) / scale,
          originY: ((shownH - frameH) / 2 - y.get()) / scale,
          width: frameW / scale,
          height: frameH / scale,
        },
        options.maxWidth,
      );
      onDone(uri);
    } finally {
      setBusy(false);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  // One thick ring around the frame dims everything outside it (round for avatars).
  const ring = Math.max(stage.w, stage.h);
  const innerRadius = options.round ? frameW / 2 : Radius.md;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: STAGE }}>
      <Row style={[styles.cropHeader, { paddingTop: insets.top + Spacing.two }]}>
        <Button title={t('common.cancel')} variant="ghost" small onPress={onCancel} />
        <ThemedText type="heading" style={{ color: ON_STAGE }}>
          {t('photo.frame')}
        </ThemedText>
        <View style={{ width: 72 }} />
      </Row>

      <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
        <View style={styles.stage} onLayout={onLayout}>
          {frameW > 0 ? (
            <>
              {/* The gesture belongs to the stage; a browser would otherwise start dragging the <img>. */}
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: 'absolute',
                    left: (stage.w - baseW) / 2,
                    top: (stage.h - baseH) / 2,
                    width: baseW,
                    height: baseH,
                  },
                  imageStyle,
                ]}>
                <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Animated.View>
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: (stage.w - frameW) / 2 - ring,
                  top: (stage.h - frameH) / 2 - ring,
                  width: frameW + ring * 2,
                  height: frameH + ring * 2,
                  borderWidth: ring,
                  borderRadius: innerRadius + ring,
                  borderColor: 'rgba(7, 8, 15, 0.72)',
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: (stage.w - frameW) / 2,
                  top: (stage.h - frameH) / 2,
                  width: frameW,
                  height: frameH,
                  borderRadius: innerRadius,
                  borderWidth: 1,
                  borderColor: 'rgba(241, 233, 218, 0.8)',
                }}
              />
            </>
          ) : null}
        </View>
      </GestureDetector>

      <View style={[styles.cropFooter, { paddingBottom: Math.max(insets.bottom, Spacing.three) }]}>
        <ThemedText type="small" style={{ color: ON_STAGE, opacity: 0.7, textAlign: 'center' }}>
          {Platform.OS === 'web' ? t('photo.hintWeb') : t('photo.hint')}
        </ThemedText>
        <Row style={{ justifyContent: 'center' }} gap={Spacing.four}>
          <StageButton name="remove" label={t('photo.zoomOut')} onPress={() => zoomBy(1 / 1.3)} />
          <StageButton name="refresh" label={t('photo.rotate')} onPress={rotate} />
          <StageButton name="add" label={t('photo.zoomIn')} onPress={() => zoomBy(1.3)} />
        </Row>
        <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center' }}>
          {busy ? <ActivityIndicator color={ON_STAGE} /> : <Button title={t('photo.use')} onPress={done} />}
        </View>
      </View>
    </GestureHandlerRootView>
  );
}

function StageButton({ name, label, onPress }: { name: IconName; label: string; onPress: () => void }) {
  const styles = useDesignStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.stageButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={name} size={24} color={ON_STAGE} />
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(7, 8, 15, 0.55)' },
    sheetDock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
    sheet: {
      gap: Spacing.two,
      padding: Spacing.three,
      borderTopLeftRadius: Radius.xl,
      borderTopRightRadius: Radius.xl,
      borderTopWidth: 1,
      width: '100%',
      maxWidth: 560,
    },
    sourceOption: {
      flex: 1,
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: Spacing.four,
      borderWidth: 1,
      borderRadius: Radius.lg,
    },
    cropHeader: { justifyContent: 'space-between', paddingHorizontal: Spacing.two, paddingBottom: Spacing.two },
    stage: { flex: 1, overflow: 'hidden' },
    cropFooter: { gap: Spacing.three, paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
    stageButton: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: 'rgba(241, 233, 218, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
