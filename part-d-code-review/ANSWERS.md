# Part D answers

## RideRules.kt

**1. What it does**
It decides if a ride offer should be accepted. The Accessibility Service reads the offer card from the ride app, finds the Accept button, turns the fare, pickup distance and drop distance text into numbers, checks them against the driver's rules (minimum fare, maximum pickup distance, minimum rate per km), and taps Accept if all rules pass.

**2. Results (rules: minFare 60, maxPickupKm 2.0, minRatePerKm 10.0)**

| # | Today | Should be | Why |
|---|---|---|---|
| a | false | true | "₹1,250" is split at the comma and becomes 1, so fare 1 is below 60. Real fare 1250, rate 31.25 |
| b | false | true | "850 m" is divided by 100, so pickup becomes 8.5 km. Should be 0.85 km, rate 15 |
| c | true | false | drop is 0.0, so 70 / 0.0 is Infinity in Kotlin (no crash), and Infinity passes the rate check. A trip of 0 km is not valid, so reject |
| d | crash (NumberFormatException) | true | "1.5 kms" does not end with "km", goes to the meters branch, and "1.5 kms" cannot be converted to a number. Real values give rate 16 |

**3. Bugs and risks**

RideRules:
- parseAmount cuts the text at the comma, so "₹1,250" becomes 1. Big fares get rejected.
- parseAmount only removes "₹". "Rs. 90" or "INR 90" becomes 0. Decimals are cut by toInt (85.50 becomes 85).
- parseKm divides meters by 100, it must be 1000.
- parseKm uses toDouble, so any unexpected text ("kms", "", "--") crashes the app.
- The unit check is only endsWith("km"), so "kms" or extra text breaks it.
- shouldAccept divides by drop with no check, so 0 gives Infinity (and 0 / 0 gives NaN). Negative values are also not checked.
- When a value is missing, parseAmount returns 0 quietly but parseKm crashes. The behaviour is not the same.
- A decimal comma ("1,2 km") on some phones fails.

AcceptService:
- rootInActiveWindow can be null, and root.findAccessibilityNodeInfosByText then throws a NullPointerException.
- onAccessibilityEvent runs for every event of every app. There is no check of event.packageName or the event type. This is bad for battery and it can act on other apps.
- The text search for "Accept" is loose. It can match "Accepted" or other text. The code taps acceptButtons[0] without checking isClickable or isEnabled.
- View ids are hardcoded (com.rideapp:id/fare). If the ride app changes them, all texts become "" and parsing fails.
- Nothing stops it from tapping the same offer many times, because every event runs the check again.
- currentRules is hardcoded and does not come from the driver's settings.
- The result of performAction is not checked.
- Nodes are not recycled on older Android versions.
- Risk: auto-tapping may be against the ride app's rules.

**4. Fixed functions**

```kotlin
fun parseAmount(text: String): Int? {
    val cleaned = text.replace(Regex("[^0-9.]"), "")
    return cleaned.toDoubleOrNull()?.toInt()
}

fun parseKm(text: String): Double? {
    val t = text.lowercase().trim()
    val number = Regex("[0-9]+(\\.[0-9]+)?").find(t)?.value?.toDoubleOrNull() ?: return null
    return if (Regex("[0-9]\\s*(km|kms)\\b").containsMatchIn(t)) number
    else if (Regex("[0-9]\\s*m\\b").containsMatchIn(t)) number / 1000
    else null
}
```

shouldAccept must also return false when a value is null, and when drop is 0 or less:

```kotlin
fun shouldAccept(offer: Offer, rules: Rules): Boolean {
    val fare = parseAmount(offer.fareText) ?: return false
    val pickup = parseKm(offer.pickupText) ?: return false
    val drop = parseKm(offer.dropText) ?: return false
    if (drop <= 0.0) return false
    return fare >= rules.minFare &&
        pickup <= rules.maxPickupKm &&
        fare / drop >= rules.minRatePerKm
}
```

## listing_screen.dart

**5. Why the list is empty**
The query uses `isEqualTo: 'Active'` with a capital A, but the data has lowercase "active". Firestore matches are case sensitive, so nothing matches. Fix: use 'active'.

**6. Why it crashes after that fix**
fromDoc casts fields directly:
- Documents older than 6 months have no `rating`, so the value is null and cannot go into a non-null double.
- Documents saved by the admin panel have `rent` like 4500.0, a double, which cannot go into an int.
- If `rating` is saved as a whole number like 4, it is an int and also fails for a double.
- Any missing title or status would also crash.

**7. Other problems**
- One bad document crashes the whole list.
- No try/catch in load(), no loading state, no empty state, no error message.
- Loads all ~4,000 documents at once, no limit or pagination.
- setState is called after await without checking mounted.
- Rating shows as null or 0 when missing. It should show "No rating".
- No Scaffold or Material wrapper, but ListTile needs a Material parent.
- Rent has no number formatting.
- No refresh and no live updates.

**8. Fixed Listing.fromDoc**

```dart
class Listing {
  final String id;
  final String title;
  final int rent;
  final String status;
  final double? rating;

  Listing({
    required this.id,
    required this.title,
    required this.rent,
    required this.status,
    this.rating,
  });

  factory Listing.fromDoc(DocumentSnapshot doc) {
    final m = (doc.data() as Map<String, dynamic>?) ?? {};
    return Listing(
      id: doc.id,
      title: (m['title'] ?? '').toString(),
      rent: (m['rent'] as num?)?.round() ?? 0,
      status: (m['status'] ?? '').toString().toLowerCase(),
      rating: (m['rating'] as num?)?.toDouble(),
    );
  }
}
```

In the UI show the rating with `items[i].rating?.toStringAsFixed(1) ?? 'No rating'`.

**9. Renaming rent to monthlyRent (app is live)**
1. Do not rename directly. Old app versions still read `rent` and would show zero or crash.
2. Release a new app version that reads `monthlyRent` first and falls back to `rent` if it is missing.
3. For some time write both fields (`rent` and `monthlyRent`) so old versions keep working.
4. Run a backfill script that sets `monthlyRent = rent` on all ~4,000 documents, in batches, tested first on a copy, with a backup.
5. Update the admin panel to write both fields too.
6. When very few users are on old versions (or after a forced update), stop writing `rent`.
7. Later, delete the `rent` field and remove the fallback from the code.
8. Watch crash rate and null values after every step, and keep a rollback plan.