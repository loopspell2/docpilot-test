# Part E — Production incident (write-up only, no code to run)

Write your answer in `part-e-incident/ANSWER.md`.

## What happened

It is **Friday, 7:40 PM**. You are the only developer.

At **7:05 PM** a teammate deployed new Firestore security rules so the new admin panel can
see all bookings. They deployed straight to the live project with `firebase deploy --only firestore:rules`.

From **7:10 PM** WhatsApp support starts getting messages:

> "Meri booking dikh nahi rahi"
> "App me 'Something went wrong' aa raha hai, payment ho gaya tha"
> "My bookings page is blank"

The admin panel works fine. 14 complaints in 30 minutes and more coming.

App log from a user's phone:

```
W/Firestore: Listen for Query(bookings where userId==Xk29...) failed:
  Status{code=PERMISSION_DENIED, description=Missing or insufficient permissions.}
```

## The rules change that was deployed

```diff
   function isAdmin() {
     return request.auth != null && request.auth.token.admin == true;
   }

   match /bookings/{bookingId} {
-    allow read: if request.auth != null
-                && resource.data.userId == request.auth.uid;
+    allow read: if isAdmin();
     allow create: if request.auth != null
                   && request.resource.data.userId == request.auth.uid;
     allow update, delete: if isAdmin();
   }
```

## Answer these

1. What exactly is the cause?
2. What do you do in the **first 15 minutes**? Write the steps in order.
3. Write the correct rule.
4. How do you confirm the fix worked?
5. What message do you send to the support team / customers?
6. What will you change so this never happens again? (process + tools)
