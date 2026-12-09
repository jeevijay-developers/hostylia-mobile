/**
 * Login hero — ascending building columns echoing the Hostylia logo mark.
 * Three vertical bars rising from a base, teal → cyan gradient mood.
 * Hand-crafted SVG; no third-party art.
 */
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

import { useIllustrationColors } from "@/theme/use-theme-colors";

interface Props {
  width?: number;
  height?: number;
}

export function LoginHeroIllustration({ width = 280, height = 200 }: Props) {
  const c = useIllustrationColors();
  return (
    <Svg width={width} height={height} viewBox="0 0 280 200" fill="none">
      <Defs>
        <LinearGradient id="colGrad" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor={c.accent} stopOpacity="1" />
          <Stop offset="1" stopColor={c.glow} stopOpacity="1" />
        </LinearGradient>
        <LinearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.wash} stopOpacity="0" />
          <Stop offset="1" stopColor={c.wash} stopOpacity="1" />
        </LinearGradient>
      </Defs>

      {/* Ground line */}
      <Rect x="40" y="163" width="200" height="3" rx="1.5" fill={c.line} />

      {/* Column 1 — shortest, leftmost */}
      <Rect x="72" y="123" width="34" height="42" rx="4" fill="url(#colGrad)" opacity="0.55" />
      {/* Window grid col 1 */}
      <Rect x="79" y="130" width="8" height="8" rx="1.5" fill={c.onAccent} opacity="0.6" />
      <Rect x="91" y="130" width="8" height="8" rx="1.5" fill={c.onAccent} opacity="0.6" />
      <Rect x="79" y="142" width="8" height="8" rx="1.5" fill={c.onAccent} opacity="0.4" />
      <Rect x="91" y="142" width="8" height="8" rx="1.5" fill={c.onAccent} opacity="0.4" />

      {/* Column 2 — tallest, center */}
      <Rect x="113" y="73" width="54" height="92" rx="5" fill="url(#colGrad)" />
      {/* Window grid col 2 */}
      <Rect x="121" y="82" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.65" />
      <Rect x="136" y="82" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.65" />
      <Rect x="150" y="82" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.4" />
      <Rect x="121" y="98" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.5" />
      <Rect x="136" y="98" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.65" />
      <Rect x="150" y="98" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.3" />
      <Rect x="121" y="114" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.4" />
      <Rect x="136" y="114" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.3" />
      <Rect x="150" y="114" width="11" height="11" rx="2" fill={c.onAccent} opacity="0.5" />
      {/* Door on center column */}
      <Rect x="130" y="143" width="20" height="22" rx="3" fill={c.ink} opacity="0.18" />
      <Circle cx="148" cy="155" r="2" fill={c.onAccent} opacity="0.8" />

      {/* Column 3 — medium, rightmost */}
      <Rect x="174" y="103" width="36" height="62" rx="4" fill="url(#colGrad)" opacity="0.7" />
      {/* Window grid col 3 */}
      <Rect x="181" y="111" width="9" height="9" rx="1.5" fill={c.onAccent} opacity="0.6" />
      <Rect x="194" y="111" width="9" height="9" rx="1.5" fill={c.onAccent} opacity="0.45" />
      <Rect x="181" y="125" width="9" height="9" rx="1.5" fill={c.onAccent} opacity="0.45" />
      <Rect x="194" y="125" width="9" height="9" rx="1.5" fill={c.onAccent} opacity="0.6" />
      <Rect x="181" y="139" width="9" height="9" rx="1.5" fill={c.onAccent} opacity="0.3" />
      <Rect x="194" y="139" width="9" height="9" rx="1.5" fill={c.onAccent} opacity="0.45" />

      {/* Stars / ambient dots */}
      <Circle cx="55" cy="50" r="2.5" fill={c.accentBright} opacity="0.4" />
      <Circle cx="230" cy="38" r="2" fill={c.glow} opacity="0.35" />
      <Circle cx="248" cy="72" r="1.5" fill={c.accent} opacity="0.3" />
      <Circle cx="42" cy="88" r="1.5" fill={c.accentBright} opacity="0.3" />

      {/* Ground fade overlay */}
      <Rect x="0" y="160" width="280" height="40" fill="url(#bgGrad)" />

      {/* Subtle moon arc in background */}
      <Path
        d="M218 18 C218 32 228 42 240 40 C232 44 220 40 216 30 Z"
        fill={c.glow}
        opacity="0.15"
      />
    </Svg>
  );
}
