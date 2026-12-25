# Cash Flow Live
A read-only copy of Cash Flow that mirrors your AHA data (Firebase project aha-finance-a280d). It contains no figures of its own.

## Put it online
Upload every file in this folder to its OWN folder or repository (not the /aha/ folder), for example a new repo "cashlive",
then enable GitHub Pages. On saravananseo.github.io no Firebase change is needed for sign-in.
On a different GitHub account add that <name>.github.io under Firebase console > Authentication > Settings > Authorised domains.

## Sign in
Open the app > Sync > Sign in with Google. With the same account you use in AHA, your data appears straight away.

## Second Google account
1. Sign in with your AHA account, open Sync, tap "Copy my ID", then Sign out.
2. Sign in with the second account, paste the ID under "Use a second Google account", Save.
3. In Firebase console > Firestore Database > Rules add, inside match /databases/{database}/documents, keeping existing rules:

    match /users/OWNER_ID/{document=**} {
      allow read: if request.auth != null
        && request.auth.token.email_verified
        && request.auth.token.email == 'second-account@gmail.com';
    }

4. Publish, then tap Refresh in the app. Remove the block to take access away.

## What is mirrored
Daily entries, monthly portfolio balances, fixed deposits (including month ticks), gold loans and gold, for 2020 to next year.
Stocks, Land properties, retirement plan, family goals and the gold rate are kept on this device only.
