# DocPilot — Practical Test

Welcome! DocPilot is a small PDF-tools web app. People log in, run tools on their files
(compress, merge, OCR …) and each run uses **1 credit**. They can buy a ₹9 pack (10 credits)
or a weekly / monthly plan (unlimited runs until the plan ends).

The app is "live" and has bugs, missing features and security problems. You are the developer.

**Time: 4 hours.** You will not finish everything — that is expected. Pick wisely,
and do what you pick properly. Quality beats quantity.

**AI tools are allowed and expected** (Claude Code, Cursor, Copilot, ChatGPT, anything).
But you must understand every line you submit. After the test you will explain your
changes to us without AI help.

---

## Setup (≈10 min)

Needs Node.js 20 or newer and Git.

```bash
git init && git add -A && git commit -m "start"      # do this first

cd server
npm install
npm run seed        # creates data/db.json with test users
npm run dev         # API on http://localhost:4000
npm test            # existing tests

cd ../web           # in a second terminal
npm install
npm run dev         # app on http://localhost:5173
```

Test users (password for all: `test1234`):

| Email | Starting state |
|---|---|
| asha@test.com | 3 credits, 2 files, 14 past runs |
| ravi@test.com | 0 credits |
| neha@test.com | weekly plan that ended 3 days ago, 0 credits |
| kiran@test.com | 1 credit |

`npm run seed` resets the data at any time (restart the server after it).
To pretend a payment happened: create an order in the app, then `npm run pay -- <orderId>`.

---

## Part A — Customer complaints (fix the bugs)

These came from the support team today:

1. *"Ravi sir ke account me credits **-1** dikha rahe hain. Unke paas 0 credit the, phir bhi tool chal gaya."*
2. *"Neha ma'am ka weekly plan 3 din pehle khatam ho gaya, phir bhi unka unlimited chal raha hai."*
3. *"Ek customer ne ₹9 ka pack liya aur unko **20 credits** mil gaye. Payment gateway ka support bolta hai
   unka system kabhi-kabhi webhook dobara bhejta hai."* (Try: `npm run pay -- <orderId> --times 2`)
4. *"History me sabse naye runs dikh hi nahi rahe. Page 1 pe purane wale aate hain."*
5. *"Tool chalane ke baad upar credits ka number change nahi hota jab tak page refresh na karo."*

For each one: find the root cause, fix it, and add a test that would have caught it
(server tests in `server/test/`, use Node's built-in `node:test`). One commit per fix.

## Part B — New feature: Referral

Marketing wants a referral program.

- Every user has a referral code: 6 characters, A–Z and 0–9, unique. **Existing users must also get one.**
- `GET /api/me` returns it as `user.referralCode`.
- `POST /api/auth/signup` accepts an optional referral code.
  - The new web app sends it as `referralCode`.
  - Our **old Android app (already on phones, cannot be updated quickly) sends it as `ref`**. Both must work.
- Valid code → new user gets **+5 credits** (on top of the normal 3) and the referrer gets **+5 credits**.
- Code that does not exist → signup fails with `400 { "error": "INVALID_REFERRAL_CODE" }` and no user is created.
- A referrer is rewarded for **at most 20** signups. After that, the new user still gets their +5, the referrer gets nothing.
- Each new user can be referred only once (and only at signup).
- Show the user's referral code on the dashboard with a "Copy" button.
- Tests for the rules above.

Think about how people might abuse this, and write what you thought of in `NOTES.md`.

## Part C — Security review

We are about to show this app to a big customer. Review the **server** code for security problems.
Write each one you find in `NOTES.md` (what it is, how someone could misuse it, how bad it is).
Fix the most serious ones. Keep the API response shapes the same so the web app keeps working.

## Part D — Read unfamiliar code

Open `part-d-code-review/QUESTIONS.md`. Answers go in `part-d-code-review/ANSWERS.md`.

## Part E — Production incident

Open `part-e-incident/INCIDENT.md`. Answer goes in `part-e-incident/ANSWER.md`.

---

## What to hand in

1. The project folder (zip it, **without** `node_modules`) or a link to your Git repo.
2. Git history — small commits with clear messages.
3. `NOTES.md` in the root with:
   - what you did, what you didn't finish, and what you would do next
   - security findings (Part C)
   - referral abuse thoughts (Part B)
4. `AI_LOG.md` in the root:
   - which AI tools you used
   - 3–5 important prompts you gave
   - **at least 2 places where the AI was wrong or incomplete and how you caught it**

## Rules

- Internet and AI tools: allowed. Asking another person for help: not allowed.
- Don't change the API response shapes the web app depends on, unless you also update the web app.
- If something in the task is unclear, write your assumption in `NOTES.md` and move on.

Good luck!
