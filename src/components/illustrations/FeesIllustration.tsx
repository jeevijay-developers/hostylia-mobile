/**
 * Fees empty state — a receipt/invoice with coin stack.
 * Hand-crafted SVG; no third-party art.
 */
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";

import { useIllustrationColors } from "@/theme/use-theme-colors";

interface Props {
  width?: number;
  height?: number;
}

export function FeesIllustration({ width = 160, height = 140 }: Props) {
  const c = useIllustrationColors();
  return (
    <Svg width={width} height={height} viewBox="0 0 160 140" fill="none">
      {/* Receipt body */}
      <Rect x="38" y="12" width="72" height="98" rx="6" fill={c.paper} />
      <Rect x="38" y="12" width="72" height="98" rx="6" stroke={c.line} strokeWidth="1.5" />

      {/* Receipt zigzag bottom */}
      <Path
        d="M38 104 L44 110 L50 104 L56 110 L62 104 L68 110 L74 104 L80 110 L86 104 L92 110 L98 104 L104 110 L110 104"
        stroke={c.line}
        strokeWidth="1.5"
        fill="none"
      />

      {/* Rupee symbol area */}
      <Circle cx="74" cy="42" r="16" fill={c.wash} />
      <Path
        d="M68 36 H80 M68 36 C68 36 76 36 76 42 C76 48 68 48 68 48 H80 M72 48 L80 58"
        stroke={c.accent}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Line items */}
      <Rect x="48" y="66" width="32" height="4" rx="2" fill={c.line} />
      <Rect x="86" y="66" width="16" height="4" rx="2" fill={c.accent} opacity="0.3" />
      <Rect x="48" y="76" width="24" height="4" rx="2" fill={c.line} />
      <Rect x="90" y="76" width="12" height="4" rx="2" fill={c.line} />
      <Rect x="48" y="86" width="28" height="4" rx="2" fill={c.line} />
      <Rect x="86" y="86" width="16" height="4" rx="2" fill={c.accent} opacity="0.25" />

      {/* Coin stack */}
      <Rect x="103" y="92" width="26" height="7" rx="3.5" fill={c.accentBright} opacity="0.7" />
      <Rect x="103" y="84" width="26" height="7" rx="3.5" fill={c.accentBright} opacity="0.8" />
      <Rect x="103" y="76" width="26" height="7" rx="3.5" fill={c.accent} />
      <Line x1="103" y1="79.5" x2="129" y2="79.5" stroke={c.onAccent} strokeWidth="0.8" opacity="0.4" />

      {/* Check mark on top coin */}
      <Path
        d="M111 80 L115 84 L122 77"
        stroke={c.onAccent}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
