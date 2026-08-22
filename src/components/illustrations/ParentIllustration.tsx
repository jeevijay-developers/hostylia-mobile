/**
 * Parent overview — shield with a small building inside.
 * Conveys safety / guardian watch. Hand-crafted SVG; no third-party art.
 */
import Svg, { Circle, Path, Rect } from "react-native-svg";

interface Props {
  width?: number;
  height?: number;
}

export function ParentIllustration({ width = 180, height = 160 }: Props) {
  return (
    <Svg width={width} height={height} viewBox="0 0 180 160" fill="none">
      {/* Shield background */}
      <Path
        d="M90 12 L148 35 L148 82 C148 112 120 132 90 148 C60 132 32 112 32 82 L32 35 Z"
        fill="#F0F3F3"
        stroke="#DCE4E7"
        strokeWidth="2"
      />

      {/* Shield teal inner highlight */}
      <Path
        d="M90 24 L136 43 L136 82 C136 107 114 124 90 138 C66 124 44 107 44 82 L44 43 Z"
        fill="#FFFFFF"
        stroke="#00B4B4"
        strokeWidth="1"
        opacity="0.4"
      />

      {/* Mini building inside shield */}
      {/* Left column */}
      <Rect x="68" y="72" width="12" height="40" rx="2" fill="#00696F" opacity="0.5" />
      {/* Center column — tallest */}
      <Rect x="84" y="58" width="12" height="54" rx="2" fill="#00696F" opacity="0.8" />
      {/* Right column */}
      <Rect x="100" y="66" width="12" height="46" rx="2" fill="#00696F" opacity="0.6" />

      {/* Windows */}
      <Rect x="71" y="76" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.6" />
      <Rect x="76" y="76" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.6" />
      <Rect x="87" y="63" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.6" />
      <Rect x="92" y="63" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.6" />
      <Rect x="87" y="71" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.5" />
      <Rect x="92" y="71" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.5" />
      <Rect x="103" y="70" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.6" />
      <Rect x="108" y="70" width="3" height="3" rx="0.5" fill="#FFFFFF" opacity="0.6" />

      {/* Ground */}
      <Rect x="62" y="112" width="56" height="3" rx="1.5" fill="#DCE4E7" />

      {/* Star dots */}
      <Circle cx="55" cy="48" r="2" fill="#00D8CC" opacity="0.4" />
      <Circle cx="125" cy="40" r="1.5" fill="#00B4B4" opacity="0.4" />
      <Circle cx="130" cy="60" r="1.5" fill="#00D8CC" opacity="0.3" />
    </Svg>
  );
}
