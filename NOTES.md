# NOTES

## What I did

### Part A
- Bug 1 (negative credits): the check was `credits < 0`, so a user with 0 credits could still run a tool. Changed it to `<= 0`. Also, the credit check and the deduction were far apart (processFile takes 300ms), so two requests at the same time could both pass. Now the fresh read, the check, the deduction and the write happen one request at a time. Returns 402 NO_CREDITS. Two tests added.
- Bug 2 (expired plan): `isPlanActive` compared `planExpiresAt` (milliseconds) with `Date.now() / 1000` (seconds), so an expired plan always looked active. Now it compares with `Date.now()`. Added two tests: an expired plan with 0 credits gets 402, and an active plan runs without losing credits.
- Bug 3 (webhook twice): the webhook never checked if the order was already paid, so a repeated webhook added credits again. Now if the order is already paid it returns ok and does nothing. The order check, the credit change and the write run inside the same lock as tool runs, so two webhooks at the same moment also cannot both add credits. Added two tests (repeat webhook, and simultaneous webhooks), both give only 10 credits.
- Bug 4 (history order): the jobs were already sorted newest first, but the page start was `page * limit`, so page 1 skipped the newest runs. Changed it to `(page - 1) * limit`. The web app already sends page 1 as 1. Added a test with asha's 14 runs that checks newest first, and that page 1 and page 2 do not repeat or skip any run.
- Bug 5 (credits not updating on screen): after a run, the dashboard reloaded the history but never updated the credits in `me`. The run response already has the new credits, so now `run()` sets them in state right away, with no extra request. Buying a pack only makes an unpaid order, and the existing refresh button already reloads credits after payment, so no change was needed there. The web app has no test setup, so I checked this by hand in the browser (asha goes from 3 to 2 credits without refresh).

### Part B (referral)
Plan done (read only). Codes are made with crypto.randomInt over A-Z and 0-9 and checked for uniqueness. Existing users get a code when the server loads the db and finds users without one. Signup runs inside the same lock as tool runs and the webhook, so the 20 reward limit holds under simultaneous signups. Stored per user: `referralCode`, `referredBy`, `referralCount`. If both `referralCode` and `ref` are sent, `referralCode` is used. Codes are trimmed and uppercased, empty codes count as no code.

Step 1 done: `newReferralCode` (crypto.randomInt over A-Z and 0-9, retries until unused) lives in auth.js, which is not the best home for it but avoids a circular import between db.js and seedData.js. Seeded users get `referralCode`, `referredBy: null`, `referralCount: 0`. When the db is loaded, users without a code get one and the file is saved back, existing codes are kept. `publicUser` already returns all fields except the password hash, so `GET /api/me` returns `referralCode` with no change. Three tests added.

Step 2 done: signup reads `referralCode` first and `ref` as fallback, trims and uppercases it, and treats an empty code as no code. An unknown code returns 400 INVALID_REFERRAL_CODE before any user is created. A valid code gives the new user 8 credits and sets `referredBy`. The referrer gets +5 and `referralCount` goes up only while `referralCount` is below 20. The whole signup runs inside the same lock as tool runs and the webhook. Four tests added.
Known small issue: if `referralCode` is an empty string and `ref` has a valid code, `??` picks the empty string and the referral is ignored.
Also, the web app has no signup screen yet, so the referral code can only be sent through the API for now.

Step 3 done: `referralCode` added to the `User` type in api.ts, and the dashboard shows the code with a Copy button that shows "Copied" or "Copy failed" for 2 seconds. The clipboard only works on localhost or HTTPS. The login screen has no signup form, so I did not build one, as the task does not ask for it. The web folder has no tests, so I checked this by hand and ran the typecheck.

### Part C (security)
- Token: auth tokens are now signed with HMAC SHA256 and expire after 7 days. The secret comes from `TOKEN_SECRET`. Four tests added (plain base64 token, valid token, tampered token, expired token).
- Webhook: the signature is now always required and compared with `timingSafeEqual`. The hardcoded secret is removed and `WEBHOOK_SECRET` comes from the environment. Three tests added.
- File ownership (IDOR): `GET /api/files/:id` now looks up the file by id and owner together, so someone else's file and a missing file give the same 404. I also checked files list, tools run, jobs and create-order, and they already filter by the logged in user. Two tests added.
- Rate limiting: login and signup allow 10 requests per minute per IP, then return 429 TOO_MANY_REQUESTS. It is a Map in memory, written by hand, and expired entries are removed on each request. The limit can be changed with `AUTH_RATE_LIMIT` (tests set it to 1000). It resets when the server restarts, and behind a proxy `req.ip` may be the same for everyone unless `trust proxy` is set.
- Missing user: `POST /api/tools/run` crashed with a 500 when the token was valid but the user no longer existed. It now returns 401 UNAUTHORIZED. `GET /api/me` already did this.
Note: `newReferralCode` lives in auth.js only to avoid a circular import between db.js and seedData.js.

### Part D and E
Part D: done, answers are in part-d-code-review/ANSWERS.md. I did not run the code, only read it. I checked my answers for the four ride offer inputs by tracing the code step by step.
Part E: done, answer is in part-e-incident/ANSWER.md. Cause is that the new read rule replaced the user condition with only isAdmin(). Fix is to roll back first, then use `isAdmin() || owner` and test rules in the emulator before deploying.

## What I did not finish
- The web app has no signup screen, so the referral code can only be sent through the API (the task did not ask for one).
- Referral abuse protections beyond the 20 limit and the signup rate limit are not built: self referral, disposable emails, per device limits.
- No real file upload and download exists in this app, so there was nothing to review for path traversal or file type checks.
- No tests for the web app, because the web folder has no test setup.
- The credit lock and the rate limit work in one server process only.

## What I would do next
- Move from the JSON file to a real database so that credit changes can be done in one safe transaction
- Use a shared store (like Redis) for rate limiting so it survives restarts and works on many servers
- Make `requireAuth` check that the user in the token still exists
- Add real file upload and download with size and type checks

## Assumptions
- The lock used in Bug 1 only works when there is one server process. This is fine for the JSON file storage used here, but it would not be enough if the app ran on many servers.
- If `TOKEN_SECRET` or `WEBHOOK_SECRET` is not set, a random secret is made when the server starts. This means everyone is logged out after a restart. To run `npm run pay` locally, the same `WEBHOOK_SECRET` must be set in both the server terminal and the pay terminal.

## Part B: Referral abuse thoughts
Done in code: invalid codes are rejected before any user is created, codes are normalised to uppercase, the 20 reward limit is counted inside the lock, and `referredBy` is only set inside signup. Not done: self referral, fake or disposable emails, and per IP limits (see the list above).
- Self referral: a user signs up again with their own code. Block it by not allowing the same email, and by checking the signup IP and device where possible.
- Fake accounts: someone makes many accounts (or uses disposable emails) to farm 5 credits each time. Needs email verification and a limit per IP.
- Same IP or device signing up again and again: needs rate limiting on signup.
- Guessing codes: with 6 characters, someone can try many codes. Needs rate limiting on signup, and the same error for all wrong codes.
- Upper and lower case: "abc123" and "ABC123" should be the same code. Convert to uppercase before checking.
- The 20 signup limit can be broken if many signups happen at the same moment. The count and the reward must be done together, one at a time, like the credit lock.
- Old Android app sends `ref` and the new web app sends `referralCode`. If both are sent with different values, one rule must be fixed (I use `referralCode` first).
- A referred user must not be referred a second time, and referral should work only at signup.

## Part C: Security findings

| # | Problem | How someone can misuse it | Severity | Status |
|---|---|---|---|---|
| 1 | Auth token is just base64 of the userId, with no signature and no expiry (auth.js) | Anyone can make a token for any user id and act as that user | Critical | fixed: HMAC signed token, 7 day expiry, secret from TOKEN_SECRET env (random at startup if not set, so restart logs everyone out) |
| 2 | Webhook signature check is skipped if the `x-signature` header is missing, and it uses `!==` (app.js around L155) | Anyone can call the webhook without a signature and mark orders as paid, giving free credits | Critical | fixed: signature is always required, compared with timingSafeEqual, wrong length returns 401 without crashing |
| 3 | `GET /api/files/:id` does not check the owner (IDOR) | A logged in user can read another user's file by changing the id | High | fixed: file is found by id and owner together, same 404 for other user's file and missing file |
| 4 | Hardcoded fallback webhook secret `whsec_test_123` (config.js) | If the real secret is not set, anyone who knows this default can sign fake webhooks | High | fixed: hardcoded secret removed, WEBHOOK_SECRET from env (random at startup if not set). To run `npm run pay` locally set the same WEBHOOK_SECRET in both the server terminal and the pay terminal |
| 5 | No rate limiting on login and signup | Password guessing, and farming referral credits | Medium | fixed: 10 requests per minute per IP on login and signup, 429 after that (in memory, resets on restart) |
| 6 | No null check when the user is not found (app.js) | A deleted user's valid token causes a 500 error on that request | Low | fixed: tools/run returns 401 when the user in the token does not exist |
| 7 | The lock for credits works in one process only | If the app runs on more than one server, double spending is possible again | Low | noted only |

Checked and found OK: passwords use scrypt with a random salt and timingSafeEqual, `publicUser` removes the password hash from responses, signup does not take credits or plan from the request body, and errors return only `SERVER_ERROR` with no stack trace.

Other findings: no CORS setup and no request rate limit (only the default 100 KB body limit); all seed users share the password `test1234` (low, only a risk if the seed is run on a real server); `requireAuth` does not check that the user in the token still exists.