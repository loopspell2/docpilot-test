# AI_LOG

## Tools used
- Antigravity (main coding assistant for reading code, fixes and tests)
- Claude (chat, for planning each step, writing prompts and reviewing the results)

## Important prompts
1. Token fix: "Change issueToken and requireAuth so the token is signed using HMAC SHA256 from Node's built-in crypto. Token carries user id and 7 day expiry. Reject changed, expired or badly formatted tokens with 401 using timingSafeEqual. Secret from env. Keep response shapes. Add tests."
2. Webhook idempotency: "Make the webhook safe to receive more than once. If the order is already paid return success and do nothing. Use the same lock as the tool run route so two webhooks at the same moment cannot both add credits. Add tests for repeat and simultaneous webhooks."
3. Credits bug: "Fix the zero credit check and make the check and the deduction happen together so two requests at the same time cannot both succeed with 1 credit. Add tests."
4. Referral signup: "Accept referralCode or ref, trim and uppercase, 400 INVALID_REFERRAL_CODE before creating a user, +5 for the new user, +5 for the referrer only up to 20 rewards, all inside the lock. Add tests including 20 limit and simultaneous signups."
5. Reviewing my own work: "Read the two code files and check my answers for Part D, and tell me what I missed."

## Where the AI was wrong or incomplete
1. Bug 4: I told the AI the jobs were not sorted. After reading the code, sorting was already there and only the page offset was wrong. I caught it when the AI showed line 138 already had the sort.
2. Bug 3: I told the AI to add --times to pay.mjs if missing. It already existed. The AI checked the file first, so no change was needed.
3. Webhook fix: the AI added three negative tests but no separate test for a correctly signed webhook. I caught it by reading the test list. The older webhook tests cover it because they send valid signatures.
4. Referral step: my own earlier token test flipped the last character of the signature. It only failed after other tests were added. The last base64url character of a 32 byte signature has unused bits, so flipping it can give the same bytes. I changed the test to flip the first character.
5. Missing user: I assumed both /api/me and /api/tools/run crash for a missing user. The AI checked and only tools/run did, so the change stayed small.
6. Part D: my first answers missed the package name check, the isClickable check, the int rating case and the missing Scaffold. I found them by asking the AI to check my answers.