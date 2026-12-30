/**
 * Vector geometry of the Hostylia lockup for the launch animation, traced from
 * the 1491 x 584 brand master (hostylia-logo.png in the web repo). All numbers
 * are in that artwork's units. Colours live in `launchLogo` (theme/tokens.ts).
 */

export type Box = { x: number; y: number; width: number; height: number };

/** The whole lockup and the H mark. Same vertical centre (y = 291). */
export const LOCKUP: Box = { x: 30, y: 16, width: 1440, height: 550 };
export const MARK: Box = { x: 30, y: 16, width: 362, height: 550 };

/**
 * Centre of the house. The native splash image (assets/splash-*.png) puts this
 * point at the centre of the screen, so the animation starts on it.
 */
export const HOUSE_CENTER = { x: 211, y: 390 };

export const HOUSE_PATH =
  "M39 228L117 284V412L206 361L297 412V284L383 223V558H297V471L207 418L117 471V558H39Z";
export const DOOR_PATH = "M117 471L207 418L297 471V549H117Z";

/** Each tower rises inside its box, whose bottom edge is hidden behind the roof. */
export const TOWERS = {
  left: { box: { x: 101, y: 125, width: 48, height: 287 }, path: "M147 129V289L103 260V160Z" },
  center: { box: { x: 175, y: 21, width: 64, height: 379 }, path: "M237 25V349L207 333L177 349V68Z" },
  right: { box: { x: 266, y: 125, width: 48, height: 287 }, path: "M268 129L312 160V260L268 289Z" },
} as const;

/** Window panes, in the order they light up (clockwise from top left). */
export const WINDOW_SIZE = 25;
export const WINDOWS = [
  { x: 177, y: 469 },
  { x: 213, y: 469 },
  { x: 213, y: 505 },
  { x: 177, y: 505 },
] as const;

/** The wordmark rises inside this band. */
export const WORD_BAND = { y: 268, height: 140 };
/** H O S T Y L I A. `stroke` letters are drawn as a line of that width. */
export const LETTERS: readonly { x: number; width: number; path: string; stroke?: number }[] = [
  { x: 462, width: 120, path: "M467 277H492V327H553V277H578V400H553V348H492V400H467Z" },
  { x: 608, width: 144, path: "M736 337A55.5 53 0 1 1 625 337A55.5 53 0 1 1 736 337Z", stroke: 25 },
  {
    x: 768,
    width: 114,
    path: "M865.5 295C851 287 836 283.5 822 283.5C803 283.5 789 292 789 307C789 322 803 326 826 331.5C851 337.5 865 344 865 361.5C865 380 848 391.5 824 391.5C806 391.5 791 386.5 779 377",
    stroke: 24,
  },
  { x: 895, width: 114, path: "M900 277H1003V298H964V400H940V298H900Z" },
  { x: 1016, width: 132, path: "M1022 277H1048L1083 330L1118 277H1143L1095 353V400H1071V353Z" },
  { x: 1160, width: 96, path: "M1165 277H1189V378H1251V400H1165Z" },
  { x: 1267, width: 34, path: "M1272 277H1295V400H1272Z" },
  { x: 1316, width: 144, path: "M1385 276H1393L1456 400H1429L1389 322L1349 400H1321Z" },
];
/** The teal triangle inside the last A. */
export const ACCENT: Box = { x: 1363, y: 358, width: 50, height: 44 };
export const ACCENT_PATH = "M1388 360L1411 400H1365Z";

export const TAGLINE: Box = { x: 555, y: 456, width: 790, height: 36 };
export const TAGLINE_STROKE = 4.8;
export const TAGLINE_PATH =
  "M581 466.4C578.4 464.7 575.4 464.1 572.4 464.1C568 464.1 565.1 466.2 565.1 469C565.1 475.6 579.9 471.6 579.9 479C579.9 482 576.5 483.9 572.4 483.9C568.6 483.9 566 482.8 564 481M593.1 486V465.5L604 480L614.9 465.5V486M626.8 486L638 465L649.2 486M630.5 479.6H645.5M661.1 486V464.1H670.5C674.5 464.1 676.9 466.6 676.9 470.6C676.9 474.6 674.5 477.6 670.5 477.6H661.1M671.5 477.6L677.4 486M686 464.1H707M696.5 462V486M731.1 486V464.1H740.5C744.5 464.1 746.9 466.6 746.9 470.6C746.9 474.6 744.5 477.6 740.5 477.6H731.1M741.5 477.6L747.4 486M775 464.1H760.1V483.9H775M760.1 474H773M802 466.4C799.4 464.7 796.4 464.1 793.4 464.1C789 464.1 786.1 466.2 786.1 469C786.1 475.6 800.9 471.6 800.9 479C800.9 482 797.5 483.9 793.4 483.9C789.6 483.9 787 482.8 785 481M813.5 462V486M829.1 464.1H838C844.5 464.1 847.9 469 847.9 474C847.9 479 844.5 483.9 838 483.9H829.1ZM877 464.1H861.1V483.9H877M861.1 474H875M889.1 486V465.5L906.9 482.5V462M918 464.1H939M928.5 462V486M949 462V486M960.8 486L971.5 465L982.2 486M964.5 479.6H978.5M994.1 462V483.9H1009M1034.1 486V465.5L1045.5 480L1056.9 465.5V486M1068.8 486L1079.5 465L1090.2 486M1072.5 479.6H1086.5M1102.1 486V465.5L1119.9 482.5V462M1131.8 486L1143 465L1154.2 486M1135.5 479.6H1150.5M1183.5 467.2C1181 465.2 1178 464.1 1175 464.1C1168 464.1 1164.1 468.5 1164.1 474C1164.1 479.5 1168 483.9 1175 483.9C1178 483.9 1180.6 483 1182.9 481.4V474M1213 464.1H1197.1V483.9H1213M1197.1 474H1211M1225.1 486V465.5L1236 480L1246.9 465.5V486M1277 464.1H1261.1V483.9H1277M1261.1 474H1275M1289.1 486V465.5L1306.9 482.5V462M1317 464.1H1338M1327.5 462V486";
/** The rules on both sides draw outwards from the tagline. */
export const RULES = {
  left: { x: 460, y: 470.5, width: 86, height: 4 },
  right: { x: 1353, y: 470.5, width: 107, height: 4 },
} as const;
