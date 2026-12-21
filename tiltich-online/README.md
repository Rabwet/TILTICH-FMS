# Tiltich Smart Farm online

This directory is the Sites deployment checkout. The React application lives in the parent Tiltich workspace. Run `node build-cloud.mjs` there to generate the static asset map, copy shared validation and bundle `src/cloud.mjs` as `worker/index.js`. The package scripts stage and validate the self-contained worker.

The Worker uses the Sites secrets OWNER_EMAIL, FARM_BRIDGE and PIN_PEPPER. Keep their values out of source and client bundles. The Supabase deployment lives in the parent project's supabase folder. The public auth URL and publishable key are in src/config.mjs. The original D1 binding and migrations remain for recovery. Current requests use Supabase exclusively.

The original Sites owner can review requests from verified Supabase identities. Five worker slots have server-checked PINs, throttling and revocable device sessions. Run the disposable phone-server fixture and tests from the parent folder.
