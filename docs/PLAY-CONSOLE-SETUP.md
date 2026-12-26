# Google Play — store listing + App content (draft for operators)

Package: `com.hostylia.mobile`
App name: **Hostylia**

## Short description (≤80 chars)

Hostel & PG ops for Indian coaching institutes — fees, attendance, gate pass.

## Full description

Hostylia is the mobile companion for students, parents, and wardens using the Hostylia hostel management platform.

**Students**
• View fees and pay securely through Easebuzz
• Request and track gate passes
• Check attendance and mess info
• Raise and follow complaints

**Parents**
• Follow your child’s stay — attendance, fees, and gate events
• Pay fees when permitted by the hostel
• Stay informed through in-app notices

**Wardens**
• Daily brief and gate operations
• Approve gate passes and manage visitors
• Student roster and operational tools

Hostylia is operated by Jeevijay Technologies Private Limited for coaching-institute hostels and PGs in India. An invitation or admission link from your hostel is required.

Privacy: https://hostylia.com/privacy
Account deletion: https://hostylia.com/account-deletion
Support: team@hostylia.com

## Contact

- Email: team@hostylia.com
- Website: https://hostylia.com
- Privacy policy URL (App content): https://hostylia.com/privacy

## Graphics checklist

- [ ] Feature graphic 1024 × 500
- [ ] Phone screenshots (min 2) — login, student home, fees, gate pass
- [ ] App icon 512 × 512 (Play) — also keep Expo `assets/icon.png` 1024×1024

## Data safety (declare accurately)

Collected / shared as applicable:

| Data type | Purpose | Optional? | Processors |
|-----------|---------|-----------|------------|
| Phone number | Account auth (OTP via MSG91) | Required for phone login | Supabase Auth, MSG91 |
| Email | Staff / alternate login | Optional | Supabase Auth |
| Photos / camera | Profile photo, gate QR scan | Optional (permission) | Supabase Storage |
| Purchase history / financial | Hostel fee payments | Required for pay flow | Easebuzz (its payment page opens inside the app; card and UPI details are typed there and Hostylia never receives them) |
| Device / crash diagnostics | (none in v1 SDK) | — | Play Android vitals only |

- Encryption in transit: Yes (HTTPS / TLS)
- Account deletion: Yes — https://hostylia.com/account-deletion
- Ads: No
- Children: Target audience is hostel users; operators may enrol minors — follow Play “Families” / age rating questionnaire honestly

## Content rating

Complete IARC questionnaire in Play Console (utility / education / lifestyle as appropriate — Hostylia is residential management, not a game).

## App access (if login required)

Provide Play reviewers:

1. Test student phone OR email+password for a demo tenant
2. Note: Phone OTP requires SMS — prefer email/password staff or a pre-provisioned test account
3. Steps: Install → Login → Student home → Fees (payments are live: please do not pay; the demo account needs no payment to be reviewed)

## Permissions declarations

Match `app.json`:

- CAMERA — QR gate pass / profile photo
- INTERNET — API
- Photos (picker) — profile image
- NOT declared: microphone, contacts, precise location, SMS read

## Release tracks

1. Upload AAB to **Internal testing**
2. Add tester emails
3. After QA sign-off → Closed testing (optional) → Production
