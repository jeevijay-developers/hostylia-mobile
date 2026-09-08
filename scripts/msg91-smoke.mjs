/**
 * Smoke-test MSG91 auth without sending an SMS.
 * Usage: node --env-file=.env scripts/msg91-smoke.mjs
 */
const key = process.env.MSG91_AUTH_KEY;
if (!key) {
  console.error("MSG91_AUTH_KEY missing in env");
  process.exit(1);
}

const url = `https://control.msg91.com/api/v5/flow/?authkey=${encodeURIComponent(key)}`;
const res = await fetch(url, { method: "GET" });
const body = await res.text();
console.log("HTTP", res.status);
console.log(body);

// Expected when auth is valid but no template_id: {"message":"template id missing","type":"error"}
if (res.status === 200 && body.includes("template id missing")) {
  console.log("OK — MSG91 authkey accepted by Flow API");
  process.exit(0);
}

console.error("Unexpected response — check authkey / account");
process.exit(1);
