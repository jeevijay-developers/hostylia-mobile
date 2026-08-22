/**
 * Gate Pass empty state — an open gate/door with QR grid pattern.
 * Hand-crafted SVG; no third-party art.
 */
import Svg, { Circle, Path, Rect } from "react-native-svg";

interface Props {
  width?: number;
  height?: number;
}

export function GatePassIllustration({ width = 160, height = 140 }: Props) {
  return (
    <Svg width={width} height={height} viewBox="0 0 160 140" fill="none">
      {/* Door frame */}
      <Rect x="44" y="22" width="72" height="96" rx="5" fill="#F0F3F3" stroke="#DCE4E7" strokeWidth="1.5" />

      {/* Left door panel — open (rotated perspective) */}
      <Path
        d="M44 22 L44 118 L72 110 L72 30 Z"
        fill="#FFFFFF"
        stroke="#DCE4E7"
        strokeWidth="1.5"
      />

      {/* Right door panel — closed */}
      <Rect x="72" y="22" width="44" height="96" rx="0" fill="#FFFFFF" stroke="#DCE4E7" strokeWidth="1" />

      {/* Doorknob left panel */}
      <Circle cx="68" cy="70" r="3" fill="#00696F" />

      {/* QR code block on right panel */}
      {/* QR outer squares */}
      <Rect x="80" y="38" width="10" height="10" rx="1.5" fill="#0A141E" opacity="0.12" />
      <Rect x="81.5" y="39.5" width="7" height="7" rx="1" fill="#F0F3F3" />
      <Rect x="83" y="41" width="4" height="4" rx="0.5" fill="#0A141E" opacity="0.7" />

      <Rect x="95" y="38" width="10" height="10" rx="1.5" fill="#0A141E" opacity="0.12" />
      <Rect x="96.5" y="39.5" width="7" height="7" rx="1" fill="#F0F3F3" />
      <Rect x="98" y="41" width="4" height="4" rx="0.5" fill="#0A141E" opacity="0.7" />

      <Rect x="80" y="52" width="10" height="10" rx="1.5" fill="#0A141E" opacity="0.12" />
      <Rect x="81.5" y="53.5" width="7" height="7" rx="1" fill="#F0F3F3" />
      <Rect x="83" y="55" width="4" height="4" rx="0.5" fill="#0A141E" opacity="0.7" />

      {/* QR dots middle */}
      <Rect x="95" y="52" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="100" y="52" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="95" y="57" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="100" y="57" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="80" y="66" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="85" y="66" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="90" y="66" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="95" y="66" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />
      <Rect x="100" y="66" width="3" height="3" rx="0.5" fill="#0A141E" opacity="0.5" />

      {/* Teal checkmark badge */}
      <Circle cx="108" cy="95" r="12" fill="#00696F" />
      <Path
        d="M102 95 L106 99 L114 91"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Ground */}
      <Rect x="34" y="118" width="92" height="4" rx="2" fill="#DCE4E7" />

      {/* Small arc above door */}
      <Path d="M44 22 Q80 10 116 22" stroke="#00B4B4" strokeWidth="2" fill="none" opacity="0.5" />
    </Svg>
  );
}
