# Export / document Android signing credentials for offline backup.
# Run after first successful `eas build --platform android --profile production`.
#
# Usage:
#   .\scripts\backup-android-signing.ps1
#
# Stores NOTHING in git. Print paths and checklist only.

$ErrorActionPreference = "Stop"
Write-Host ""
Write-Host "Hostylia Android signing backup checklist" -ForegroundColor Cyan
Write-Host "Package: com.hostylia.mobile"
Write-Host ""
Write-Host "1. Download credentials from EAS (interactive):"
Write-Host "     bunx eas-cli credentials -p android"
Write-Host "   Choose production → Download keystore / view fingerprints."
Write-Host ""
Write-Host "2. Store offline (password manager + encrypted USB / secure vault):"
Write-Host "   - .jks / .keystore file"
Write-Host "   - keystore password, key alias, key password"
Write-Host "   - SHA-1 and SHA-256 fingerprints (upload + Play App Signing)"
Write-Host ""
Write-Host "3. After Play Console enrolls Play App Signing, copy the"
Write-Host "   App signing key SHA-256 into:"
Write-Host "   hostylia-residence-hub/public/.well-known/assetlinks.json"
Write-Host "   and src/routes/.well-known/assetlinks[.]json.ts"
Write-Host "   Then redeploy the hub."
Write-Host ""
Write-Host "4. Never commit *.jks, *.keystore, or passwords to git (already gitignored)."
Write-Host ""
