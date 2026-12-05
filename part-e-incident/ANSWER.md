# Part E answer

## 1. Cause
The 7:05 PM deploy replaced the user read rule on `bookings` with only `isAdmin()`. Normal users now get PERMISSION_DENIED, admins still work. This matches the log and the 7:10 PM start of complaints. Bookings and payments are safe, because `create` was not changed. Users just cannot read them.

## 2. First 15 minutes
1. Tell support: "known issue, bookings are safe, fix in progress".
2. Check the rules history in the Firebase console and confirm the 7:05 PM deploy.
3. Roll back: publish the previous rules version (or deploy from the last good commit). It applies in about a minute.
4. Check as a normal user (step 4 below).
5. Tell support it is fixed, and ask customers to reopen the app.
6. Fix the rule properly later and test it in the emulator first.

I roll back first because it is a known good state, safer than a new untested change on a Friday night.

## 3. Correct rule
```
match /bookings/{bookingId} {
  allow read: if request.auth != null
              && (isAdmin() || resource.data.userId == request.auth.uid);
  allow create: if request.auth != null
                && request.resource.data.userId == request.auth.uid;
  allow update, delete: if isAdmin();
}
```

## 4. How I confirm the fix
- Normal test user opens My bookings: bookings show, no PERMISSION_DENIED in the log.
- The same user cannot read another user's booking.
- Admin panel still sees all bookings.
- Ask 2 or 3 complaining customers to reopen the app, and watch for new complaints for 30 minutes.

## 5. Messages
Support team:
> Cause was a rules change at 7:05 PM. All bookings and payments are safe. We are rolling back now, fixed in a few minutes. Ask customers to close and reopen the app. If it still fails, send phone model and app version.

Customers:
> Sorry for the trouble. Your booking and payment are safe. It is fixed now, please close and reopen the app. If you still cannot see your booking, reply here and we will help right away.

## 6. Prevention
- Test rules in the Firebase Emulator (owner reads own, user cannot read others, admin reads all). CI blocks the deploy if tests fail.
- Use a staging project, and get a second person to review every rules change.
- Deploy through a pull request and CI, not from a laptop, and not on a Friday evening.
- Alert on a rise of PERMISSION_DENIED errors, and run a smoke test after every deploy.
- Keep rules in Git so a previous version is always there.