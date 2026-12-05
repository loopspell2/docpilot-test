# Part D — Read code in a stack you may not use every day

You do **not** need to run these files. Read them (AI help is allowed) and write your answers
in `part-d-code-review/ANSWERS.md`. Short, clear points are better than long paragraphs.

## RideRules.kt (Kotlin / Android)

1. In plain words, what does this code do?
2. For each input below, what does `shouldAccept` return today, and what **should** it return?
   Rules: `minFare = 60, maxPickupKm = 2.0, minRatePerKm = 10.0`

   | # | fare | pickup | drop |
   |---|---|---|---|
   | a | `"₹1,250"` | `"1.2 km"` | `"40 km"` |
   | b | `"₹90"` | `"850 m"` | `"6 km"` |
   | c | `"₹70"` | `"1 km"` | `"0 km"` |
   | d | `"₹80"` | `"1.5 kms"` | `"5 km"` |

3. List every bug or risk you can find in `RideRules` and `AcceptService`
   (crashes, wrong results, performance, things that may break on a real phone).
4. Write the fixed version of `parseAmount` and `parseKm`.

## listing_screen.dart (Flutter / Firestore)

5. A user says: "Hostel list is empty, but hostels are there." Why?
6. After fixing #5, some users say the app crashes when they open the list. Why? Which documents cause it?
7. List the other problems in this screen.
8. Write the fixed `Listing.fromDoc`.
9. The team wants to rename the Firestore field `rent` to `monthlyRent`.
   The app is live and old versions are still in use. Write the steps you would follow.
