# Tiltich Smart Farm online · v30

From the repository root run `npm run build` to verify the public release against `public-v30.json` and generate the worker and asset map locally. See the [root guide](../README.md#development) for the separate editable UI build. The public tree omits original private photos and live configuration. Preserve these independently before updating any deployment.

The Worker uses the Sites secrets OWNER_EMAIL, FARM_BRIDGE and PIN_PEPPER. Keep their values out of source and client bundles. The Supabase deployment lives in the parent project's supabase folder. The public auth URL and publishable key are in src/config.mjs. The original D1 binding and migrations remain for recovery. Current requests use Supabase exclusively.

The primary owner can review requests from verified Supabase identities. Five worker slots have server-checked PINs, throttling and revocable device sessions. Run the disposable phone-server fixture and tests from the parent folder.
