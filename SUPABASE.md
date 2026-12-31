# Tiltich v30 account and phone setup

[Open Tiltich Smart Farm](https://tiltich-smart-farm.nosh-6705.chatgpt.site/)

## Give a worker a pass

1. Use **Continue with Google** with the approved owner account. From the menu, open **Settings → Worker access**.
2. Pick one of the five slots, enter the worker’s name and set a private four-digit PIN. Give them the number and PIN privately. Use different PINs and avoid predictable combinations.
3. The worker opens Tiltich online, chooses **Worker PIN** under **Sign-in method**, selects their number and enters the PIN. Select **Open field log** and wait until the app is ready for offline use. Keep the phone locked when unattended.
4. Reconnect to upload. Reopen the app if the phone suspends background work. Check that nothing is pending before clearing any local data or revoking access.

After five incorrect attempts, wait 15 minutes. **Reset PIN** ends active online sessions while keeping that person's identity for pending records. **Revoke** frees the slot and ends access. A reassigned pass creates a new identity. Previously downloaded data may remain on disconnected phones.

## Grant account access

Choose **Continue with Google**. A new account must be approved by the primary owner in Settings before it can access the shared farm. Check the verified email before approval. Grant a worker pass to staff who need field access only. Email links and SMS codes are absent from the v30 sign-in screen. Preserve the existing owner recovery settings on Sites.

## Where the data lives

The active database is Supabase Postgres. Receipt images use the private **tiltich-receipts** bucket. The app reads and writes through the Sites server and the authenticated **tiltich-farm** Edge Function. The browser has only the publishable project key. The previous D1 snapshot and local Windows archive do not receive later changes. Retain separate backups of Postgres and Storage.

The Sites secrets are **OWNER_EMAIL**, **FARM_BRIDGE** and **PIN_PEPPER**. The Edge Function checks a SHA-256 fingerprint of the bridge token. Rotate the fingerprint and Sites token together. Changing the PIN secret requires resetting active PINs. Never expose these values or Supabase service credentials to the browser.

## Migration history

The schema files dated 20261229203045, 20261230085809 and 20261230092535 cover the farm update, approval notifications and private push subscriptions. They correspond to existing migration history. Keep delivery credentials, push signing material, scheduler secrets and database backups private. A Git checkout does not back up Postgres, Auth or private Storage objects.
