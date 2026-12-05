AI wrong/incomplete #1: I told the AI that jobs were not sorted. After reading the code, sorting was already there and only the offset was wrong. Caught it when the AI showed line 138 already had the sort.

AI wrong/incomplete #2: I told the AI to add --times to pay.mjs if missing. It already existed. Caught it because the AI checked the file first and no change was needed.

AI incomplete #3: AI added 3 negative webhook tests but no separate test for a correctly signed webhook. Caught it by reading the test list; the older webhook tests cover it because they send valid signatures.

AI wrong/incomplete #4: my own earlier token test (flip last character) was wrong. It only failed when referral tests were added. The last base64url character of a 32-byte signature has unused bits, so flipping it can give the same bytes. Fixed the test to flip the first character.
