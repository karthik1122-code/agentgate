# What changed on the recruiter-polish branch

Only the README changed. No code.

1. **A live-site line,** noting that the dashboard backend is on a free Render server that sleeps. The landing page's live gate does not need it.
2. **An "At a glance" section.** Why it's hard (prompt injection, salami-slicing a refund, repeated side effects after a crash), then the measured table:
   - 44 attacks: 37 denied, 7 held, 0 executed
   - 12 legitimate calls: 11 allowed, 1 held by design, 0 wrongly denied
   - 56/56 cases ending as required
   - 85 tests, with 2 needing Postgres
   - 15 hand-applied bugs, each caught by a test
3. **A note that `npm test` includes the adversarial suite** and fails on any wrong outcome (`test/adversarial.test.mjs`).
4. **Fixed a stale count:** the Run it block said 75 tests; it is now 83, plus 2 Postgres tests.
5. **A Mermaid diagram:** proposal, then canonicalise, policy, then deny, allow, or hold for approval by a different person. A held call is re-checked before it runs once, and everything goes to the hash-chained log.

Be ready to explain why "wrongly denied: 0" matters: a gate that blocks everything would score perfectly on attacks.

## If an interviewer asks

- **"Are these your numbers?"** Yes. Each one is printed by a command in the table, and you can run it in front of them. Never quote a number you can't reproduce.
- **"Why do you list limits?"** Because a number without its catch is misleading. Saying the limit first shows you understand what the number does and doesn't prove.
- **"What does the diagram show?"** Walk it left to right: where a request enters, what checks it passes, where data is stored.
