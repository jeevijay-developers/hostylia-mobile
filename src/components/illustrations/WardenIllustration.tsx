/**
 * Warden daily brief — clipboard with checklist and a small key badge.
 * Hand-crafted SVG; no third-party art.
 */
import Svg, { Circle, Path, Rect } from "react-native-svg";

interface Props {
  width?: number;
  height?: number;
}

export function WardenIllustration({ width = 180, height = 160 }: Props) {
  return (
    <Svg width={width} height={height} viewBox="0 0 180 160" fill="none">
      {/* Clipboard body */}
      <Rect x="38" y="28" width="104" height="116" rx="8" fill="#FFFFFF" stroke="#DCE4E7" strokeWidth="1.5" />

      {/* Clipboard clip */}
      <Rect x="68" y="20" width="44" height="18" rx="5" fill="#F0F3F3" stroke="#DCE4E7" strokeWidth="1.5" />
      <Rect x="78" y="24" width="24" height="8" rx="3" fill="#DCE4E7" />

      {/* Header bar */}
      <Rect x="50" y="54" width="80" height="8" rx="2" fill="#00696F" opacity="0.12" />
      <Rect x="50" y="54" width="40" height="8" rx="2" fill="#00696F" opacity="0.2" />

      {/* Checklist item 1 — checked */}
      <Circle cx="58" cy="80" r="6" fill="#00696F" opacity="0.15" />
      <Path
        d="M55 80 L57 82 L61 78"
        stroke="#00696F"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Rect x="70" y="77" width="52" height="4" rx="2" fill="#DCE4E7" />
      <Rect x="70" y="83" width="34" height="3" rx="1.5" fill="#F0F3F3" />

      {/* Checklist item 2 — checked */}
      <Circle cx="58" cy="100" r="6" fill="#00696F" opacity="0.15" />
      <Path
        d="M55 100 L57 102 L61 98"
        stroke="#00696F"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Rect x="70" y="97" width="44" height="4" rx="2" fill="#DCE4E7" />
      <Rect x="70" y="103" width="28" height="3" rx="1.5" fill="#F0F3F3" />

      {/* Checklist item 3 — pending */}
      <Circle cx="58" cy="120" r="6" fill="none" stroke="#DCE4E7" strokeWidth="1.5" />
      <Rect x="70" y="117" width="48" height="4" rx="2" fill="#F0F3F3" />
      <Rect x="70" y="123" width="30" height="3" rx="1.5" fill="#F0F3F3" />

      {/* Key badge bottom right */}
      <Circle cx="122" cy="118" r="14" fill="#00696F" opacity="0.1" />
      <Circle cx="122" cy="118" r="14" fill="none" stroke="#00696F" strokeWidth="1" opacity="0.3" />
      {/* Key shape */}
      <Circle cx="120" cy="114" r="5" fill="none" stroke="#00696F" strokeWidth="1.5" opacity="0.7" />
      <Path
        d="M124 118 L132 126"
        stroke="#00696F"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.7"
      />
      <Path
        d="M130 124 L130 127 M127 122 L127 125"
        stroke="#00696F"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.7"
      />
    </Svg>
  );
}
