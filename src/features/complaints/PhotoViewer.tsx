/**
 * Full-screen complaint photo viewer (web ComplaintAttachments preview, made
 * touch-first):
 *
 * - Swipe between photos (horizontal paging list), or the previous / next
 *   buttons (screen readers, and anyone who prefers taps).
 * - Pinch to zoom (1x to 4x), drag while zoomed, double-tap to toggle 2.5x.
 *   Paging is locked while a photo is zoomed so a drag pans the photo.
 * - `scopeId` (student id, or the property id for staff) only scopes the
 *   signed-URL cache key. Each photo is a short-lived signed URL (useComplaintPhotoUrl), fetched
 *   only for the visible photo and its neighbours, cached in memory only
 *   (never written to the disk cache: they are private).
 * - Share (web "Download"): signs a fresh URL and opens the system share
 *   sheet, which is the phone's save path (share.ts). Errors show inline,
 *   because a toast would sit under this full-screen Modal.
 * - Black media ground with light chrome (`mediaOverlay`), as for every photo
 *   viewer; the Modal has its own gesture root (Android requirement).
 */
import { Image } from "expo-image";
import { ChevronLeft, ChevronRight, CircleAlert, ImageOff, Share, Share2, X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { haptics, Text } from "@/design";
import { mediaOverlay } from "@/theme/tokens";

import type { ComplaintAttachment } from "./model";
import { complaintWriteErrorKey, useComplaintPhotoUrl } from "./queries";
import { shareComplaintPhoto } from "./share";

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

function ViewerButton({
  icon: Icon,
  label,
  onPress,
  isDisabled,
  isBusy,
}: {
  icon: typeof X;
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  isBusy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled || isBusy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!isDisabled, busy: !!isBusy }}
      hitSlop={6}
      className="items-center justify-center rounded-full active:opacity-70"
      style={{
        width: 44,
        height: 44,
        backgroundColor: mediaOverlay.scrim,
        opacity: isDisabled ? 0.35 : 1,
      }}
    >
      {isBusy ? (
        <ActivityIndicator color={mediaOverlay.foreground} />
      ) : (
        <Icon size={22} color={mediaOverlay.foreground} strokeWidth={2.2} />
      )}
    </Pressable>
  );
}

function ZoomablePhoto({
  scopeId,
  photo,
  width,
  height,
  isNear,
  isActive,
  onZoomChange,
}: {
  scopeId: string;
  photo: ComplaintAttachment;
  width: number;
  height: number;
  isNear: boolean;
  isActive: boolean;
  onZoomChange: (isZoomed: boolean) => void;
}) {
  const { t } = useTranslation();
  const url = useComplaintPhotoUrl(scopeId, photo.id, isNear);
  const [hasFailed, setFailed] = useState(false);
  const [isZoomed, setZoomed] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const reportZoom = useCallback(
    (zoomed: boolean) => {
      setZoomed(zoomed);
      onZoomChange(zoomed);
    },
    [onZoomChange],
  );

  // Leaving a photo resets its zoom, so coming back shows it whole.
  useEffect(() => {
    if (isActive) return;
    scale.value = 1;
    savedScale.value = 1;
    tx.value = 0;
    ty.value = 0;
    savedTx.value = 0;
    savedTy.value = 0;
    setZoomed(false);
  }, [isActive, savedScale, savedTx, savedTy, scale, tx, ty]);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(MAX_SCALE, Math.max(1, savedScale.value * e.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value <= 1.01) {
        scale.value = withTiming(1);
        savedScale.value = 1;
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        savedTx.value = 0;
        savedTy.value = 0;
        scheduleOnRN(reportZoom, false);
      } else {
        scheduleOnRN(reportZoom, true);
      }
    });

  const pan = Gesture.Pan()
    .enabled(isZoomed)
    .averageTouches(true)
    .onUpdate((e) => {
      const maxX = ((scale.value - 1) * width) / 2;
      const maxY = ((scale.value - 1) * height) / 2;
      tx.value = Math.min(maxX, Math.max(-maxX, savedTx.value + e.translationX));
      ty.value = Math.min(maxY, Math.max(-maxY, savedTy.value + e.translationY));
    })
    .onEnd(() => {
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const zoomIn = scale.value <= 1.01;
      const next = zoomIn ? DOUBLE_TAP_SCALE : 1;
      scale.value = withTiming(next);
      savedScale.value = next;
      tx.value = withTiming(0);
      ty.value = withTiming(0);
      savedTx.value = 0;
      savedTy.value = 0;
      scheduleOnRN(reportZoom, zoomIn);
    });

  const gesture = Gesture.Exclusive(doubleTap, Gesture.Simultaneous(pinch, pan));

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const label = photo.original_filename?.trim() || t("complaints.photos.photo");
  const isBroken = hasFailed || url.isError;

  return (
    <View style={{ width, height }} className="items-center justify-center">
      {isBroken ? (
        <View className="items-center gap-3 px-8" accessible accessibilityLabel={t("complaints.photos.loadFailed")}>
          <ImageOff size={36} color={mediaOverlay.foreground} strokeWidth={1.8} />
          <Text variant="subhead" className="text-center" style={{ color: mediaOverlay.foreground }}>
            {t("complaints.photos.loadFailed")}
          </Text>
          <Pressable
            onPress={() => {
              setFailed(false);
              void url.refetch();
            }}
            accessibilityRole="button"
            accessibilityLabel={t("common.retry")}
            className="items-center justify-center rounded-full px-5 active:opacity-70"
            style={{ minHeight: 44, backgroundColor: mediaOverlay.scrim }}
          >
            <Text variant="subhead" className="font-semibold" style={{ color: mediaOverlay.foreground }}>
              {t("common.retry")}
            </Text>
          </Pressable>
        </View>
      ) : url.data ? (
        <GestureDetector gesture={gesture}>
          <Animated.View style={[{ width, height }, animatedStyle]}>
            <Image
              source={{ uri: url.data, cacheKey: `complaint-media-${photo.id}` }}
              cachePolicy="memory"
              contentFit="contain"
              transition={150}
              style={StyleSheet.absoluteFill}
              accessible
              accessibilityRole="image"
              accessibilityLabel={label}
              accessibilityHint={t("complaints.photos.zoomHint")}
              onError={() => setFailed(true)}
            />
          </Animated.View>
        </GestureDetector>
      ) : (
        <ActivityIndicator color={mediaOverlay.foreground} accessibilityLabel={t("common.loading")} />
      )}
    </View>
  );
}

export function ComplaintPhotoViewer({
  isOpen,
  onClose,
  scopeId,
  photos,
  initialIndex,
}: {
  isOpen: boolean;
  onClose: () => void;
  scopeId: string;
  photos: readonly ComplaintAttachment[];
  initialIndex: number;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const listRef = useRef<FlatList<ComplaintAttachment>>(null);
  const [index, setIndex] = useState(initialIndex);
  const [isZoomed, setZoomed] = useState(false);
  const [isSharing, setSharing] = useState(false);
  const [shareErrorKey, setShareErrorKey] = useState<string | null>(null);
  const sharingRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setIndex(initialIndex);
      setZoomed(false);
      setShareErrorKey(null);
    }
  }, [initialIndex, isOpen]);

  const count = photos.length;
  const safeIndex = Math.min(Math.max(index, 0), Math.max(count - 1, 0));
  const current = photos[safeIndex];

  const share = async () => {
    if (!current || sharingRef.current) return;
    sharingRef.current = true;
    haptics.selection();
    setSharing(true);
    setShareErrorKey(null);
    try {
      await shareComplaintPhoto({
        id: current.id,
        original_filename: current.original_filename,
        mime_type: current.mime_type,
        fallbackName: `${t("complaints.photos.photo")}-${safeIndex + 1}`,
        dialogTitle: t("complaints.photos.shareTitle"),
      });
    } catch (e) {
      haptics.error();
      setShareErrorKey(complaintWriteErrorKey(e, "complaints.photos.shareFailed"));
    } finally {
      sharingRef.current = false;
      setSharing(false);
    }
  };

  const goTo = (next: number) => {
    if (next < 0 || next >= count) return;
    haptics.selection();
    setShareErrorKey(null);
    setIndex(next);
    setZoomed(false);
    listRef.current?.scrollToIndex({ index: next, animated: true });
  };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1));
    if (next !== index) {
      setShareErrorKey(null);
      setIndex(next);
      setZoomed(false);
    }
  };

  const renderItem = ({ item, index: i }: ListRenderItemInfo<ComplaintAttachment>) => (
    <ZoomablePhoto
      scopeId={scopeId}
      photo={item}
      width={width}
      height={height}
      isNear={Math.abs(i - safeIndex) <= 1}
      isActive={i === safeIndex}
      onZoomChange={setZoomed}
    />
  );

  return (
    <Modal
      visible={isOpen}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      supportedOrientations={["portrait", "landscape"]}
    >
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: mediaOverlay.backdrop }}>
        {count > 0 ? (
          <FlatList
            ref={listRef}
            data={photos}
            keyExtractor={(p) => p.id}
            renderItem={renderItem}
            horizontal
            pagingEnabled
            scrollEnabled={!isZoomed}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={Math.min(initialIndex, count - 1)}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={onMomentumEnd}
            extraData={`${safeIndex}-${width}`}
            accessibilityLabel={t("complaints.photos.viewerLabel")}
          />
        ) : null}

        <View
          pointerEvents="box-none"
          className="absolute left-0 right-0 flex-row items-center justify-between px-4"
          style={{ top: insets.top + 8 }}
        >
          <ViewerButton icon={X} label={t("common.close")} onPress={onClose} />
          {count > 1 ? (
            <View className="rounded-full px-3 py-1.5" style={{ backgroundColor: mediaOverlay.scrim }}>
              <Text
                variant="subhead"
                className="font-semibold"
                style={{ color: mediaOverlay.foreground, fontVariant: ["tabular-nums"] }}
                accessibilityLabel={t("complaints.photos.position", { index: safeIndex + 1, count })}
              >
                {`${safeIndex + 1} / ${count}`}
              </Text>
            </View>
          ) : null}
          <ViewerButton
            icon={Platform.OS === "ios" ? Share : Share2}
            label={
              isSharing
                ? t("complaints.photos.sharing")
                : t("complaints.photos.share", { index: safeIndex + 1 })
            }
            onPress={() => void share()}
            isDisabled={!current}
            isBusy={isSharing}
          />
        </View>

        {shareErrorKey ? (
          <View
            pointerEvents="none"
            className="absolute left-0 right-0 items-center px-6"
            style={{ top: insets.top + 64 }}
          >
            <View
              className="flex-row items-center gap-2 rounded-2xl px-4 py-2.5"
              style={{ backgroundColor: mediaOverlay.scrim }}
              accessible
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              <CircleAlert size={18} color={mediaOverlay.foreground} strokeWidth={2} />
              <Text variant="subhead" className="shrink" style={{ color: mediaOverlay.foreground }}>
                {t(shareErrorKey)}
              </Text>
            </View>
          </View>
        ) : null}

        {count > 1 ? (
          <View
            pointerEvents="box-none"
            className="absolute left-0 right-0 flex-row items-center justify-between px-4"
            style={{ bottom: insets.bottom + 16 }}
          >
            <ViewerButton
              icon={ChevronLeft}
              label={t("complaints.photos.previous")}
              onPress={() => goTo(safeIndex - 1)}
              isDisabled={safeIndex === 0}
            />
            <ViewerButton
              icon={ChevronRight}
              label={t("complaints.photos.next")}
              onPress={() => goTo(safeIndex + 1)}
              isDisabled={safeIndex >= count - 1}
            />
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}
