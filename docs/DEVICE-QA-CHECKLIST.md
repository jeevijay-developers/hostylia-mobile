# Android device QA — pre-production gate

Install the **internal-track** AAB (or EAS production artifact), not Expo Go / dev client.

## Device matrix

- [ ] Low-end Android 8–10 (API 26–29)
- [ ] Modern Android 13+ (API 33+)

## Smoke checklist

| # | Flow | Pass? | Notes |
|---|------|-------|-------|
| 1 | Fresh install — opens, no debug/OTP stub UI | | |
| 2 | Phone OTP login (real SIM) — MSG91 SMS → verify → role dashboard | | |
| 3 | Email/password staff login → correct shell | | |
| 4 | Student fees — Easebuzz payment page (in the app) → pay in a UPI app → back in Hostylia → "Confirming" → Paid once Easebuzz confirms. **Real money: use a minimum-amount invoice on a demo account** (QA matrix §4) | | |
| 4a | Close the payment page after approving in the UPI app → the app checks and shows the payment, never "No money was taken" | | |
| 5 | Kill app → reopen → session persists | | |
| 6 | Airplane mode → offline banner / graceful errors | | |
| 7 | Hardware back on OTP / profile | | |
| 8 | Camera permission for QR / photo (Android 13+) | | |
| 9 | Deny camera — no crash | | |
| 10 | Legal links open privacy / terms / account-deletion | | |
| 11 | Sign out → login screen | | |

## TalkBack spot-check (optional)

- [ ] Login phone field labelled
- [ ] Tab bar navigable
- [ ] Easebuzz payment page (WebView) usable enough for payment

## Sign-off

| Field | Value |
|-------|-------|
| Build / versionCode | |
| Track | Internal |
| Tested by | |
| Date | |
| Blockers remaining | |
| Ready for closed/production? | Yes / No |

Update `docs/ANDROID-LAUNCH-CHECKLIST.md` Launch Approval table when signed off.
