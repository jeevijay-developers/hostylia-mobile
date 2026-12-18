/** Production legal URLs on hostylia.com (same pages as the web app). */
export const LEGAL_ORIGIN = "https://hostylia.com";
export const PRIVACY_POLICY_URL = `${LEGAL_ORIGIN}/privacy`;
export const TERMS_OF_SERVICE_URL = `${LEGAL_ORIGIN}/terms`;
export const ACCOUNT_DELETION_URL = `${LEGAL_ORIGIN}/account-deletion`;
export const SUPPORT_EMAIL = "team@hostylia.com";
/** General help email (student Profile "Help & support" without the Complaints module). */
export const SUPPORT_CONTACT_MAILTO = `mailto:${SUPPORT_EMAIL}`;
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Hostylia account deletion request")}`;
