# Design review — Phase 1 reference screens

A device checklist for the five Phase 1 reference screens. Run it on one **iOS 26 device** (Liquid Glass) and one **Android device** (Material 3, Android 14 or newer). Use a **development build**: `@expo/ui` (native date and time pickers) is not in Expo Go. In Expo Go the pickers fall back to steppers, and that fallback needs checking too.

For every screen, check each of these passes:

| Pass | How to set it |
| --- | --- |
| Light and dark | Profile and Settings sheet, Theme; also the system setting with Theme on System |
| English and Hindi | Profile and Settings sheet, Language |
| Large text | iOS: Settings, Accessibility, Display and Text Size, Larger Text, at the largest non-accessibility size and at AX3. Android: Font size at maximum, Display size large |
| Reduce motion | iOS: Accessibility, Motion, Reduce Motion. Android: Remove animations |
| Reduce transparency | iOS only: Accessibility, Display and Text Size, Reduce Transparency |
| Screen reader | VoiceOver on iOS, TalkBack on Android |

Note each problem with the screen, the platform, the pass and a screenshot. Mark a line done only once it has been seen on both platforms.

---

## General, on every screen

- [ ] Glass appears only on chrome: tab bar, navigation bar and sheets on iOS 26. Cards are solid tonal surfaces, never glass.
- [ ] The large title collapses into the inline title on scroll (iOS). Content is never hidden under the bar or the tab bar, and the last row clears the tab bar.
- [ ] Spacing is generous and even (16pt page gutter, 12 to 16pt between cards). Nothing touches the screen edge.
- [ ] Every status shows a colour **and** an icon (pills, banners, timeline dots). Nothing relies on colour alone, including in dark mode.
- [ ] The teal brand gradient appears only on the brand mark, not on buttons or cards.
- [ ] Every tap target is at least 44pt, including the chevrons, the password eye, picker chips and the "See all" links.
- [ ] Hindi strings wrap and are not cut off with "…" on any button, pill, segment or KPI tile. Check that Devanagari matras are not clipped at the top of the line.
- [ ] At the largest text size, rows grow taller instead of truncating, and buttons stay readable.
- [ ] Skeletons show on first load (pull to refresh with a slow network: Developer settings, network link conditioner, or airplane mode then back).
- [ ] Error states: turn on airplane mode, then pull to refresh. You should see a clear error with a way to retry, and no blank screen.
- [ ] Entering animations are a short fade and rise with a small stagger. With Reduce Motion on they do not run, and layout changes do not spring.
- [ ] Haptics: a light tick on segment changes and swipe actions, success after a sent or approved action, warning before a reject or money action, error on a failure. There are none while scrolling.
- [ ] Screen reader: every icon-only button has a name; cards are read as one item with a useful label and hint; swipe actions are also offered as screen-reader actions.

---

## 1. Login, OTP and biometric lock (`app/(auth)/login`, `otp`)

- [ ] The brand header logo is sharp in both themes, with no white box behind it in dark mode.
- [ ] The Phone | Email control is native: a segmented control on iOS and the Material segmented buttons on Android. Switching fades the form without a jump in height.
- [ ] Phone: the "+91" prefix lines up with the text, the number keypad opens, and the help line reads clearly. An invalid number shows the danger banner under the form.
- [ ] Email: the email keyboard opens, Next moves to the password field, Go signs in. The eye toggle shows and hides the password and is announced by the screen reader.
- [ ] "Forgot password?": with no email it asks for one first; with an email it shows the same neutral info banner whether or not the account exists.
- [ ] Error banners (wrong password, rate limited) are announced by the screen reader without moving focus.
- [ ] The "Apply" link at the bottom opens the web apply page.
- [ ] The biometric hint appears only on devices with Face ID or a fingerprint enrolled, and names the right method.
- [ ] The keyboard never covers the focused field or the primary button, including in landscape on a small phone.
- [ ] OTP: the phone number shows in bold. The 6 boxes take SMS autofill on iOS ("From Messages") and on Android, a wrong code gives an error haptic and banner, the resend countdown works, and Back returns to login with the number kept.
- [ ] Biometric lock (turn it on in Settings, background the app for more than the lock timeout, then return): the unlock prompt opens on its own. After a failure the icon turns red; "Sign out" is a soft danger button.
- [ ] Development builds only: the test-accounts card still fills the credentials.

## 2. Student Home (`app/student/(tabs)/home`)

- [ ] The greeting matches the time of day (morning, afternoon, evening, night), with the first name beneath it.
- [ ] Room card: room and bed are large and readable, and tapping opens the room allocation sheet. Without an allocation the card says so instead of showing an empty room.
- [ ] Dues card: with dues, it shows the total in rupees (Indian grouping, for example ₹12,500), an overdue pill (danger colour with an icon) and the next due date. "Pay now" opens the Fees tab. With nothing due it shows a green "All paid" pill with an icon. Hidden without `finance_view`.
- [ ] Today's mess: the four meals in order, the next meal marked "Up next"; empty state when no menu is published.
- [ ] Gate pass card: matches the newest active, approved or pending pass, and an overdue pass shows the danger tone. Tapping opens the Gate Pass tab.
- [ ] Recent notices: up to 5 rows; "See all" opens the notices screen.
- [ ] Quick actions: up to 4, only for permissions the student has. In Hindi the tile labels wrap onto two lines without clipping.
- [ ] Pull to refresh reloads every card at once.
- [ ] A student with no linked record sees the "not linked yet" state, not a crash.

## 3. Gate pass: request sheet, QR and timeline (`app/student/(tabs)/gate-pass`)

- [ ] Without KYC: an info banner is shown and "Request a pass" is disabled.
- [ ] The request sheet opens at about 92% with a grabber and drags down to close. On iOS 26 it is glass with solid fields.
- [ ] Reason (required) and destination (optional) fields; the keyboard does not cover the focused field inside the sheet.
- [ ] **iOS:** "Leave at" and "Return by" are compact native date-and-time pickers in the app accent colour, with Hindi month names in Hindi.
- [ ] **Android:** each field has a date chip and a time chip that open the Material date and time dialogs. Cancel leaves the value unchanged.
- [ ] Development build without `@expo/ui`, or Expo Go: the stepper fallback (±1 day, ±30 min) works and is announced.
- [ ] The quick chips (2h, 4h, 8h) set the return time; a return before the leave time shows the inline error and blocks sending.
- [ ] Sending gives a success haptic and toast, closes the sheet, and the new pass shows as Pending at the top.
- [ ] Active or approved pass: the QR is large (up to 280pt) and **black on white in dark mode too**. Scan it with the warden Scan tab at full and at low screen brightness. A QR error shows a retry.
- [ ] Pass detail sheet (tap a history row): the status pill, leave and return times, and a timeline whose steps show done, current, upcoming or failed with icons. Rejected passes show the warden's reason.
- [ ] The `?new=1` link (from Home quick actions) opens the request sheet once and does not open it again after closing.

## 4. Warden Brief (`app/warden/(tabs)/brief`)

- [ ] Six KPI tiles in a 2-column grid: Present, Absent, Out on pass, Overdue returns, Open complaints, Pending approvals. Each has an icon and a tone, and opens the right screen. Students with no attendance mark count as Present, as on the web.
- [ ] In Hindi and at large text, the tile labels wrap and the numbers stay on one line.
- [ ] Overdue list (up to 6 rows): name, room and hours late in the danger tone with an icon; "Open gate" goes to the gate feed. Shows a success empty state when nobody is late.
- [ ] Today's visitors: up to 5 rows with a status pill; "See all" opens Gate Visitors.
- [ ] Quick links appear only for permissions the warden has (scan, mess, notices, reports, activity).
- [ ] KYC queue: the same swipe rows as Admin Approvals (see below).
- [ ] Pull to refresh updates the KPIs; a failed KPI query shows an inline banner while the rest still loads.

## 5. Admin Approvals (`app/admin/(tabs)/approvals`)

- [ ] The tab badge shows the total pending count for the active property.
- [ ] The KYC | Refunds | Leave segmented control shows counts ("Refunds (2)"), and the label stays readable in Hindi. The selected segment survives a background and return, and `?segment=refunds` deep links work.
- [ ] Switching property from the header pill reloads all three queues.
- [ ] **KYC:** swipe right approves immediately with a success haptic, and the row leaves the list once the server answers. Swipe left opens the reject sheet, which requires a reason (at least 3 characters). Tapping a row opens the sheet with both buttons.
- [ ] **Refunds:** every action opens the confirm sheet with a "This moves money" warning, the amount in rupees and a required reason. Nothing changes until the server answers (no optimistic update). On a refund you raised yourself, Approve is disabled and an explanation is shown.
- [ ] **Leave:** read-only. The info banner explains that decisions are made on the web, and the detail sheet's "Continue on web" opens the web attendance page.
- [ ] VoiceOver and TalkBack offer "Approve" and "Reject" as actions on each row (no swipe needed).
- [ ] An error in one queue shows a retry and does not blank the other segments.

---

## Sign-off

| Screen | iOS 26 | Android | Reviewer | Date |
| --- | --- | --- | --- | --- |
| Login / OTP / Lock | | | | |
| Student Home | | | | |
| Gate pass | | | | |
| Warden Brief | | | | |
| Admin Approvals | | | | |
