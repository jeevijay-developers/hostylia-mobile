/**
 * Decorative full-screen background for the login screen.
 * Soft teal organic blobs in corners + faint dot grid accents.
 * Pointer events disabled — purely visual, never intercepts touches.
 */
import { useWindowDimensions, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";

export function LoginBackground() {
  const { width, height } = useWindowDimensions();

  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
    >
      <Svg
        width={width}
        height={height}
        viewBox="0 0 375 812"
        preserveAspectRatio="xMidYMid slice"
      >
        <Defs>
          {/* Top-left blob gradient */}
          <LinearGradient id="blobL" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#00D8CC" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#00B4B4" stopOpacity="0.04" />
          </LinearGradient>
          {/* Top-right blob gradient */}
          <LinearGradient id="blobR" x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#00B4B4" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#00D8CC" stopOpacity="0.03" />
          </LinearGradient>
        </Defs>

        {/* Upper-left organic blob — bleeds off top-left corner */}
        <Path
          d="M-50 -30 C10 0, 110 -15, 120 65 C130 145, 35 215, -25 175 C-85 135, -110 20, -50 -30 Z"
          fill="url(#blobL)"
        />

        {/* Upper-right smaller blob */}
        <Path
          d="M395 -20 C425 25, 415 95, 368 108 C321 121, 298 78, 318 38 C338 -2, 365 -65, 395 -20 Z"
          fill="url(#blobR)"
        />

        {/* Dot grid — right side of upper area (5 cols × 4 rows) */}
        <Circle cx={310} cy={60} r={1.8} fill="#00B4B4" fillOpacity={0.22} />
        <Circle cx={322} cy={60} r={1.8} fill="#00B4B4" fillOpacity={0.18} />
        <Circle cx={334} cy={60} r={1.8} fill="#00B4B4" fillOpacity={0.14} />
        <Circle cx={346} cy={60} r={1.8} fill="#00B4B4" fillOpacity={0.1} />
        <Circle cx={358} cy={60} r={1.8} fill="#00B4B4" fillOpacity={0.08} />

        <Circle cx={310} cy={72} r={1.8} fill="#00B4B4" fillOpacity={0.18} />
        <Circle cx={322} cy={72} r={1.8} fill="#00B4B4" fillOpacity={0.15} />
        <Circle cx={334} cy={72} r={1.8} fill="#00B4B4" fillOpacity={0.12} />
        <Circle cx={346} cy={72} r={1.8} fill="#00B4B4" fillOpacity={0.08} />
        <Circle cx={358} cy={72} r={1.8} fill="#00B4B4" fillOpacity={0.06} />

        <Circle cx={310} cy={84} r={1.8} fill="#00B4B4" fillOpacity={0.14} />
        <Circle cx={322} cy={84} r={1.8} fill="#00B4B4" fillOpacity={0.1} />
        <Circle cx={334} cy={84} r={1.8} fill="#00B4B4" fillOpacity={0.08} />
        <Circle cx={346} cy={84} r={1.8} fill="#00B4B4" fillOpacity={0.06} />

        <Circle cx={310} cy={96} r={1.8} fill="#00B4B4" fillOpacity={0.1} />
        <Circle cx={322} cy={96} r={1.8} fill="#00B4B4" fillOpacity={0.08} />
        <Circle cx={334} cy={96} r={1.8} fill="#00B4B4" fillOpacity={0.06} />

        {/* Dot grid — left side, mid-screen height */}
        <Circle cx={18} cy={190} r={1.8} fill="#00B4B4" fillOpacity={0.2} />
        <Circle cx={30} cy={190} r={1.8} fill="#00B4B4" fillOpacity={0.16} />
        <Circle cx={42} cy={190} r={1.8} fill="#00B4B4" fillOpacity={0.12} />

        <Circle cx={18} cy={202} r={1.8} fill="#00B4B4" fillOpacity={0.16} />
        <Circle cx={30} cy={202} r={1.8} fill="#00B4B4" fillOpacity={0.12} />
        <Circle cx={42} cy={202} r={1.8} fill="#00B4B4" fillOpacity={0.08} />

        <Circle cx={18} cy={214} r={1.8} fill="#00B4B4" fillOpacity={0.12} />
        <Circle cx={30} cy={214} r={1.8} fill="#00B4B4" fillOpacity={0.08} />
        <Circle cx={42} cy={214} r={1.8} fill="#00B4B4" fillOpacity={0.06} />

        <Circle cx={18} cy={226} r={1.8} fill="#00B4B4" fillOpacity={0.08} />
        <Circle cx={30} cy={226} r={1.8} fill="#00B4B4" fillOpacity={0.06} />
      </Svg>
    </View>
  );
}
