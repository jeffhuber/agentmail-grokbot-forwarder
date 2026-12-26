#!/usr/bin/env node
/**
 * Small proof script for message.from → allowlist email extraction.
 * Run: node scripts/check-email-parse.js
 * (from repo root; loads forwarder/api/index.js helpers)
 */
const path = require("node:path");
const handler = require(path.join(__dirname, "..", "forwarder", "api", "index.js"));
const { extractEmail, parseAllowlist, isAllowlisted, isSenderAuthenticated } = handler;

const cases = [
  ["you@example.com", "you@example.com"],
  ["Operator <you@example.com>", "you@example.com"],
  ['"Operator" <operator@example.com>', "operator@example.com"],
  ["  Name  <YOU@Example.COM>  ", "you@example.com"],
  ["not-an-email", ""],
  ["", ""],
  [null, ""],
  ['"<you@example.com>" <attacker@example.org>', ""],
  ["<you@example.com> <attacker@example.org>", ""],
  ["attacker@example.org (<you@example.com>)", ""],
  ['"you@example.com"@example.org', ""],
  ["you@example.com, attacker@example.org", ""],
  ["Group: you@example.com;", ""],
  ['"you"@example.com', ""],
  ['Operator <"you"@example.com>', ""],
  ["you@example.com <attacker@example.org>", ""],
];

let failed = 0;
for (const [input, expected] of cases) {
  const got = extractEmail(input);
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(
    JSON.stringify({ input, expected, got, ok })
  );
}

const allow = parseAllowlist(
  "you@example.com, Operator <operator@example.com>, "
);
console.log("allowlist:", allow);

const allowlistCases = [
  {
    name: "empty deny-all",
    got: isAllowlisted("you@example.com", []),
    expected: false,
  },
  {
    name: "match angle",
    got: isAllowlisted(extractEmail("Operator <you@example.com>"), allow),
    expected: true,
  },
  ...[
    '"<you@example.com>" <attacker@example.org>',
    "<you@example.com> <attacker@example.org>",
    "attacker@example.org (<you@example.com>)",
    '"you@example.com"@example.org',
  ].map((from) => ({
    name: "reject spoof " + from,
    got: isAllowlisted(extractEmail(from), allow),
    expected: false,
  })),
  {
    name: "reject other",
    got: isAllowlisted("other@example.com", allow),
    expected: false,
  },
];

for (const { name, got, expected } of allowlistCases) {
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(JSON.stringify({ name, expected, got, ok }));
}

const SENDER = "you@example.com";
const authCases = [
  ["missing authentication_results", {}, false],
  ["empty authentication_results", { authentication_results: {} }, false],
  ["dmarc pass", { authentication_results: { dmarc: "pass", dmarc_domain: "example.com" } }, true],
  ["dmarc pass other domain", { authentication_results: { dmarc: "pass", dmarc_domain: "example.org" } }, false],
  ["dmarc fail", { authentication_results: { dmarc: "fail", dmarc_domain: "example.com" } }, false],
  ["dkim pass aligned", { authentication_results: { dkim: "pass", dkim_domain: "Example.COM." } }, true],
  ["dkim pass subdomain signer", { authentication_results: { dkim: "pass", dkim_domain: "mail.example.com" } }, false],
  ["dkim pass unaligned", { authentication_results: { dkim: "pass", dkim_domain: "example.org" } }, false],
  ["dkim pass suffix trick", { authentication_results: { dkim: "pass", dkim_domain: "badexample.com" } }, false],
  ["dkim pass no domain", { authentication_results: { dkim: "pass" } }, false],
  ["dkim same-domain but dmarc fail", { authentication_results: { dmarc: "fail", dmarc_domain: "example.com", dkim: "pass", dkim_domain: "example.com" } }, false],
  ["dkim same-domain but dmarc temperror", { authentication_results: { dmarc: "temperror", dkim: "pass", dkim_domain: "example.com" } }, false],
  ["dkim aligned, dmarc none", { authentication_results: { dmarc: "none", dmarc_domain: "example.com", dkim: "pass", dkim_domain: "example.com" } }, true],
  ["spf pass only", { authentication_results: { spf: "pass", spf_domain: "example.com" } }, false],
  ["unauthenticated label", { labels: ["unauthenticated"], authentication_results: { dmarc: "pass", dmarc_domain: "example.com" } }, false],
];
for (const [name, msg, expected] of authCases) {
  const got = isSenderAuthenticated(msg, SENDER);
  const ok = got === expected;
  if (!ok) failed += 1;
  console.log(JSON.stringify({ name, expected, got, ok }));
}

if (failed) {
  console.error(`FAILED ${failed} case(s)`);
  process.exit(1);
}
console.log("OK");
