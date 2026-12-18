/**
 * Gate-pass UI (Phase 2 student gate pass; web src/components/student/gate-pass/*).
 * One import path for the screens; the pieces live in focused files:
 *
 * - `status.tsx`: `PassStatusPill` (classic, parent screens), `PassStatusChip`
 *   (glass), `PassAlerts` (overdue / leave-window-over / late-return banners).
 * - `pass-cards.tsx`: `CurrentPassCard`, `PassHistoryList`,
 *   `GatePassSkeleton` (glass).
 * - `qr-card.tsx`: `PassQrCard`, the rotating QR with manual verification.
 * - `request-sheet.tsx`: `GatePassRequestSheet` (mockup 12).
 * - `sheets.tsx`: `GatePassRulesSheet`, `CancelPassSheet`.
 * - `errors.ts`: `gatePassErrorMessage`.
 */
export { gatePassErrorMessage } from "./errors";
export { CurrentPassCard, GatePassSkeleton, PassHistoryList } from "./pass-cards";
export { PassQrCard } from "./qr-card";
export { GatePassRequestSheet } from "./request-sheet";
export { CancelPassSheet, GatePassRulesSheet } from "./sheets";
export { PassAlerts, PassStatusChip, PassStatusPill } from "./status";
