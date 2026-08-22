/**
 * Complaints empty state — speech bubble with checklist lines.
 * Hand-crafted SVG; no third-party art.
 */
import Svg, { Circle, Path, Rect } from "react-native-svg";

interface Props {
  width?: number;
  height?: number;
}

export function ComplaintsIllustration({ width = 160, height = 140 }: Props) {
  return (
    <Svg width={width} height={height} viewBox="0 0 160 140" fill="none">
      {/* Main speech bubble */}
      <Path
        d="M20 20 C20 14 25 10 31 10 H129 C135 10 140 14 140 20 V82 C140 88 135 92 129 92 H68 L50 112 L54 92 H31 C25 92 20 88 20 82 Z"
        fill="#FFFFFF"
        stroke="#DCE4E7"
        strokeWidth="1.5"
      />

      {/* Resolved items (with teal check) */}
      <Circle cx="40" cy="34" r="6" fill="#00696F" opacity="0.15" />
      <Path
        d="M37 34 L39 36 L43 32"
        stroke="#00696F"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Rect x="52" y="31" width="48" height="4" rx="2" fill="#DCE4E7" />
      <Rect x="52" y="37" width="32" height="3" rx="1.5" fill="#F0F3F3" />

      {/* Resolved item 2 */}
      <Circle cx="40" cy="56" r="6" fill="#00696F" opacity="0.15" />
      <Path
        d="M37 56 L39 58 L43 54"
        stroke="#00696F"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Rect x="52" y="53" width="56" height="4" rx="2" fill="#DCE4E7" />
      <Rect x="52" y="59" width="28" height="3" rx="1.5" fill="#F0F3F3" />

      {/* Pending item (empty circle) */}
      <Circle cx="40" cy="78" r="6" fill="none" stroke="#DCE4E7" strokeWidth="1.5" />
      <Rect x="52" y="75" width="40" height="4" rx="2" fill="#F0F3F3" />
      <Rect x="52" y="81" width="24" height="3" rx="1.5" fill="#F0F3F3" />

      {/* Small second bubble */}
      <Path
        d="M100 102 C100 98 102 96 105 96 H132 C135 96 137 98 137 102 V118 C137 122 135 124 132 124 H105 C102 124 100 122 100 118 Z"
        fill="#F0F3F3"
        stroke="#DCE4E7"
        strokeWidth="1"
      />
      <Rect x="108" y="103" width="22" height="3" rx="1.5" fill="#DCE4E7" />
      <Rect x="108" y="109" width="16" height="3" rx="1.5" fill="#DCE4E7" />
      <Rect x="108" y="115" width="20" height="3" rx="1.5" fill="#DCE4E7" />
    </Svg>
  );
}
