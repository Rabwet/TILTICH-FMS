# Tiltich account and phone setup

[Open Tiltich Smart Farm](https://tiltich-smart-farm.nosh-6705.chatgpt.site/)

## Give a worker a pass

1. Use **Owner sign-in with ChatGPT**. From the menu, open **Settings → Worker access**.
2. Pick one of the five slots, enter the worker’s name and set a private four-digit PIN. Give them the number and PIN privately. Use different PINs and avoid predictable combinations.
3. The worker opens Tiltich online, chooses **Worker PIN** under **Sign-in method**, selects their number and enters the PIN. Select **Open field log** and wait until the app is ready for offline use. Keep the phone locked when unattended.
4. Reconnect to upload. Reopen the app if the phone suspends background work. Check that nothing is pending before clearing any local data or revoking access.

After five incorrect attempts, wait 15 minutes. **Reset PIN** ends active online sessions while keeping that person's identity for pending records. **Revoke** frees the slot and ends access. A reassigned pass creates a new identity. Previously downloaded data may remain on disconnected phones.

## Grant account access

Google, email and SMS are for farm accounts. First confirmation requests access. The original owner uses **Owner sign-in with ChatGPT → Settings → Farm accounts** to check the verified email or phone number and approve or dismiss the request. Once approved, sign in again. Approval gives full access to records, finances, contacts and worker passes. Only the original owner can grant and revoke farm account access. Use worker passes for field staff.

## Finish provider setup

Use the existing [TILTICH-FMS project](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja). Keep all provider secrets in the provider dashboards. Avoid putting them into messages, spreadsheets or app files.

- **Email** is enabled with confirmation links. Open the link in the same browser where you requested it. For recipients outside the Supabase project team, connect a verified sender in [SMTP Settings](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja/auth/smtp). Supply the sender address, name, SMTP host, port, username and password from your email provider. [Supabase email delivery guide](https://supabase.com/docs/guides/auth/auth-smtp).
- **Google** needs a Google OAuth web client. Register `https://tiltich-smart-farm.nosh-6705.chatgpt.site` as a web origin and `https://bwtlgsdlayafxletkvja.supabase.co/auth/v1/callback` as the authorized redirect URI. Configure your audience and consent page. In [Sign In / Providers](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja/auth/providers), enable Google with the client ID and secret. [Supabase Google guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
- **SMS** needs an SMS provider that supports delivery to the numbers you use, including Kenya. In [Sign In / Providers](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja/auth/providers), open Phone, select your provider, supply its credentials and keep number verification enabled. Configure rate limits and spending controls before enabling paid delivery. [Supabase phone guide](https://supabase.com/docs/guides/auth/phone-login).

Reopen Tiltich after saving. **Google** and **Phone (SMS)** become available under **Sign-in method** when their providers are enabled. Test each with an account you control and confirm it receives no farm data before approval. For Google, complete Google’s own sign-in. Email uses a one-time link. SMS uses a verification code separate from the worker PIN.

## Where the data lives

The active database is Supabase Postgres. Receipt images use the private **tiltich-receipts** bucket. The app reads and writes through the Sites server and the authenticated **tiltich-farm** Edge Function. The browser has only the publishable project key. The previous D1 snapshot and local Windows archive do not receive later changes. Retain separate backups of Postgres and Storage.

The Sites secrets are **OWNER_EMAIL**, **FARM_BRIDGE** and **PIN_PEPPER**. The Edge Function checks a SHA-256 fingerprint of the bridge token. Rotate the fingerprint and Sites token together. Changing the PIN secret requires resetting active PINs. Never expose these values or Supabase service credentials to the browser.
