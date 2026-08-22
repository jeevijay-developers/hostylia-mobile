/**
 * Mess empty state — a plate with fork and spoon.
 * Hand-crafted SVG; no third-party art.
 */
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";

interface Props {
  width?: number;
  height?: number;
}

export function MessIllustration({ width = 160, height = 140 }: Props) {
  return (
    <Svg width={width} height={height} viewBox="0 0 160 140" fill="none">
      {/* Plate shadow */}
      <Ellipse cx="80" cy="108" rx="44" ry="6" fill="#DCE4E7" opacity="0.5" />

      {/* Plate outer */}
      <Circle cx="80" cy="78" r="44" fill="#FFFFFF" />
      <Circle cx="80" cy="78" r="44" fill="none" stroke="#DCE4E7" strokeWidth="2" />

      {/* Plate inner ring */}
      <Circle cx="80" cy="78" r="34" fill="none" stroke="#F0F3F3" strokeWidth="2" />

      {/* Food item — simplified thali pattern */}
      <Circle cx="80" cy="78" r="24" fill="#F0F3F3" />

      {/* Small circular food items */}
      <Circle cx="80" cy="65" r="7" fill="#00696F" opacity="0.15" />
      <Circle cx="80" cy="65" r="4" fill="#00696F" opacity="0.4" />

      <Circle cx="67" cy="82" r="5" fill="#00B4B4" opacity="0.2" />
      <Circle cx="67" cy="82" r="2.5" fill="#00B4B4" opacity="0.5" />

      <Circle cx="93" cy="82" r="5" fill="#00D8CC" opacity="0.2" />
      <Circle cx="93" cy="82" r="2.5" fill="#00D8CC" opacity="0.4" />

      {/* Small dot garnish */}
      <Circle cx="75" cy="72" r="1.5" fill="#00696F" opacity="0.3" />
      <Circle cx="85" cy="72" r="1.5" fill="#00696F" opacity="0.3" />
      <Circle cx="80" cy="90" r="1.5" fill="#00B4B4" opacity="0.3" />

      {/* Fork — left side */}
      <Rect x="27" y="42" width="3" height="36" rx="1.5" fill="#51606B" opacity="0.4" />
      <Rect x="23" y="42" width="2" height="16" rx="1" fill="#51606B" opacity="0.3" />
      <Rect x="31" y="42" width="2" height="16" rx="1" fill="#51606B" opacity="0.3" />
      <Path d="M24 58 Q27 62 30 58" fill="#51606B" opacity="0.3" />

      {/* Spoon — right side */}
      <Rect x="130" y="58" width="3" height="40" rx="1.5" fill="#51606B" opacity="0.4" />
      <Ellipse cx="131.5" cy="48" rx="5" ry="8" fill="#51606B" opacity="0.3" />
      <Ellipse cx="131.5" cy="48" rx="3" ry="5" fill="#F0F3F3" opacity="0.8" />

      {/* Calendar/menu tag above */}
      <Rect x="68" y="18" width="24" height="16" rx="3" fill="#00696F" opacity="0.1" />
      <Rect x="68" y="18" width="24" height="16" rx="3" stroke="#00696F" strokeWidth="1" opacity="0.3" />
      <Rect x="72" y="23" width="6" height="2" rx="1" fill="#00696F" opacity="0.5" />
      <Rect x="72" y="27" width="10" height="2" rx="1" fill="#00696F" opacity="0.3" />
    </Svg>
  );
}
