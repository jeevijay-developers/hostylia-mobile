/**
 * Avatar: a round photo via expo-image (disk cache, fade-in, optional
 * blurhash placeholder) with an initials fallback (no photo, still loading
 * or failed to load), or a person glyph when there is no name either.
 *
 * Signed URLs: storage reads use short-lived signed URLs whose query string
 * changes on every refresh. Pass the storage PATH as `cacheKey` so the disk
 * cache survives URL rotation. `StorageAvatar` does that for the private
 * `avatars` bucket (signs through `useAvatarUrl`, RLS-gated).
 *
 * Initials use the brand soft tone (never the brand gradient).
 */
import { Image } from "expo-image";
import { UserRound } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { useAvatarUrl } from "@/lib/avatar";
import { useToneColors } from "@/theme/use-theme-colors";

export type AvatarSize = "sm" | "md" | "lg" | "xl";

const DIAMETER: Record<AvatarSize, number> = { sm: 32, md: 40, lg: 56, xl: 88 };

/** Up to two initials from a display name ("Asha K. Rao" → "AR"). */
export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter((p) => p.length > 0);
  const first = parts[0];
  if (!first) return "";
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return `${first.charAt(0)}${last ? last.charAt(0) : ""}`.toUpperCase();
}

export type AvatarProps = {
  /** Display name, for initials and the accessibility label. */
  name?: string | null;
  /** Image URL (signed or public). */
  uri?: string | null;
  /** Stable cache key for rotating signed URLs (the storage path). */
  cacheKey?: string | null;
  blurhash?: string | null;
  size?: AvatarSize;
  /** Hide from screen readers when the name is read next to it. */
  isDecorative?: boolean;
  className?: string;
};

export function Avatar({
  name,
  uri,
  cacheKey,
  blurhash,
  size = "md",
  isDecorative = false,
  className,
}: AvatarProps) {
  const diameter = DIAMETER[size];
  const brand = useToneColors("brand");
  const [failed, setFailed] = useState(false);
  const initials = initialsOf(name);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = typeof uri === "string" && uri.length > 0 && !failed;
  const a11y = isDecorative
    ? { accessible: false, importantForAccessibility: "no-hide-descendants" as const }
    : { accessible: true, accessibilityRole: "image" as const, accessibilityLabel: name ?? undefined };

  return (
    <View
      className={cx(
        "items-center justify-center overflow-hidden rounded-full border border-tone-brand-border bg-tone-brand-bg",
        className,
      )}
      style={{ width: diameter, height: diameter }}
      {...a11y}
    >
      {initials ? (
        <Text
          variant={size === "xl" ? "title1" : size === "lg" ? "title3" : size === "md" ? "subhead" : "caption1"}
          className="font-semibold text-tone-brand"
          maxFontSizeMultiplier={1.2}
        >
          {initials}
        </Text>
      ) : (
        <UserRound size={Math.round(diameter * 0.55)} color={brand.fg} strokeWidth={1.8} />
      )}
      {showImage ? (
        <Image
          source={{ uri, cacheKey: cacheKey ?? undefined }}
          placeholder={blurhash ? { blurhash } : undefined}
          contentFit="cover"
          transition={150}
          cachePolicy="disk"
          recyclingKey={cacheKey ?? uri}
          onError={() => setFailed(true)}
          style={{ position: "absolute", width: diameter, height: diameter }}
          accessible={false}
        />
      ) : null}
    </View>
  );
}

export type StorageAvatarProps = Omit<AvatarProps, "uri" | "cacheKey"> & {
  /** Path in the private `avatars` bucket (or a legacy absolute URL). */
  path: string | null | undefined;
};

/** Avatar for a profile/student photo stored in the private `avatars` bucket. */
export function StorageAvatar({ path, ...rest }: StorageAvatarProps) {
  const uri = useAvatarUrl(path);
  return <Avatar uri={uri} cacheKey={path ?? undefined} {...rest} />;
}
