import Svg, { Path } from "react-native-svg";

/** Hostylia tower motif — matches web EmptyState TowerMark. */
export function WardenTowerMark({
  size = 64,
  color,
}: {
  size?: number;
  color: string;
}) {
  const height = size * (80 / 64);
  return (
    <Svg width={size} height={height} viewBox="0 0 64 80" fill="none">
      <Path d="M32 4 L56 18 V72 H8 V18 Z" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M20 32 H28 V44 H20 Z" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M36 32 H44 V44 H36 Z" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M20 52 H28 V64 H20 Z" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M36 52 H44 V72" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M32 4 V18" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
