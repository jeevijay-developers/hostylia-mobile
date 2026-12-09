/**
 * QR code renderer using toqr (pure-JS encoder, already in node_modules)
 * and react-native-svg (already a project dependency).
 * Avoids any additional native-module installs.
 *
 * Colours default to `qrColors` (black on white in both themes): scanners
 * need full contrast, so callers put the code on its own white tile.
 */
import type { ReactElement } from "react";
import Svg, { Rect } from "react-native-svg";
import { toQR } from "toqr";

import { qrColors } from "@/theme/tokens";

interface QrCodeProps {
  value: string;
  size?: number;
  dark?: string;
  light?: string;
}

export function QrCode({
  value,
  size = 200,
  dark = qrColors.module,
  light = qrColors.background,
}: QrCodeProps) {
  // toQR returns a flat Uint8Array: 1 = dark module, 0 = light module.
  // Row-major order, dimension = sqrt(length).
  const matrix = toQR(value, 1 /* ECLevel.L */);
  const dim = Math.round(Math.sqrt(matrix.length));
  const cellSize = size / dim;

  const darkRects: ReactElement[] = [];
  for (let row = 0; row < dim; row++) {
    for (let col = 0; col < dim; col++) {
      if (matrix[row * dim + col]) {
        darkRects.push(
          <Rect
            key={`${row}-${col}`}
            x={col * cellSize}
            y={row * cellSize}
            width={cellSize}
            height={cellSize}
            fill={dark}
          />,
        );
      }
    }
  }

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Rect x={0} y={0} width={size} height={size} fill={light} />
      {darkRects}
    </Svg>
  );
}
