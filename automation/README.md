# Tiltich backend operations

[Farm app](https://tiltich-smart-farm.nosh-6705.chatgpt.site) · [Database](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja/sql/new) · [Function secrets](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja/functions/secrets) · [Private storage](https://supabase.com/dashboard/project/bwtlgsdlayafxletkvja/storage/buckets/tiltich-receipts) · [Operations handbook](https://app.notion.com/p/43d10aa6d4428187a25ced5a28808770?pvs=204)

## Running today

Supabase refreshes the harvest ledger, cow reports and job queue every 15 minutes. It processes tea and crop reviews and requested task drafts. The existing Tiltich screens display ordinary farm records and owner approvals. The operational tables are private. Worker PINs, provider keys and job controls stay out of the phone app. No SMS, WhatsApp, ClickUp, external accounting or paid model call was activated at installation.

Use the read-only section of **operator.sql** in Supabase SQL Editor to see the seven cows, the latest crop notes, job exceptions, harvest reconciliations and schedule history. A completed job with an external reference confirms the provider accepted the request. Confirm actual delivery in the provider’s records.

### Dairy and crops

- `farm_ops.herd` compares the last two complete seven-day windows separately for AM and PM. A review is flagged after more than a 15% decline with at least four readings in each window. This is an operational screening rule. Herd kg remain separate from individual litres. Record a cow’s actual service and the follow-up result. The system never confirms pregnancy from a service alone.
- `farm_ops.care_notes` holds daily cow and crop reviews. The two existing tea blocks use their picking interval, most recent weighing and pruning date when recorded. Enter actual crop plots, crop or variety, planting and harvest dates in Tiltich before field-specific reviews can run.
- Each approved crop plan supplies milestones relative to planting, pruning or harvest. The next seven days of work appear with the review. Use local advice and soil tests for amounts, timing and eligibility. See [KALRO](https://keep.kalro.org/) and the [Kenya Meteorological Department](https://meteo.go.ke/). No automatic application of inputs is authorised.
- Crop reviews use current weather for a linked plot or block and the next two calendar days including today, in Nairobi time. The 3°C and 30°C flags are contextual prompts. Check actual field conditions before acting.
- `farm_ops.harvest_accounts` reflects the current harvest entries immediately. The ledger updates those same IDs and marks reversals. Unpriced sales stay open and household value stays separate from cash. Nothing is exported to an outside accountant.

### Expected harvest

In **Crops & plots**, enter the crop and planting date. The form, offline queue and server share the maturity table in `domain.mjs`. The suggested date is the midpoint of the range rounded to the nearest whole day after planting. A reminder flags the start of the window for a field check. Actual yield is recorded separately. Weather and growing conditions can shift the date.

- [KALRO dry beans](https://www.kalro.org/navcdp/docs/Final%20Dry-Beans-TIMPs%20for%20upload.pdf#page=115) gives 75–90 days from sowing for generic dry beans. The entries for KAT B1 and Chelalang use the cultivar ranges on pages 59 and 37. Choose French beans for fresh pods. Their first picking estimate uses the early crop range in [The Organic Farmer](https://infonet-biovision.org/sites/default/files/pdf/TOF%20February%202023%20Bimonthly.pdf#page=7).
- For kale, use the transplant date. The estimate uses [Agripack’s Sukuma Wiki reference](https://agripackseeds.co.ke/product/collards-sukuma-wiki/). Other profiles use the indicative growing periods in [FAO Table 6](https://www.fao.org/4/s2022e/s2022e07.htm). For repeated pickings, the FAO period estimates the end of the crop cycle.
- Type the crop first, then the variety. Unlisted varieties of a known crop use the displayed crop range. For an unlisted crop, enter the maturity period printed on its seed label.

### Weather by farm and plot

[Weather data by Open-Meteo](https://open-meteo.com/en/docs). Current conditions are estimates from weather models. Rainfall in the current reading covers the preceding interval, measured in seconds. Daily rainfall is a forecast total. Read `farm_ops.weather_now` in the private SQL editor. The backend provides temperature in °C, relative humidity in percent, precipitation in mm, wind and gusts in km/h, wind direction in degrees, a WMO weather code and two days of forecasts.

After the owner agrees to share each location, use the registration example in `operator.sql`. Enter latitude first, longitude second, in decimal degrees. For a linked plot or block, use its current farm record ID. A standalone farm can use a null target. Keep coordinates out of Git. The weather request sends the point and weather parameters without farm names, record IDs or other farm data.

New locations default to the [free non-commercial Open-Meteo service](https://open-meteo.com/en/pricing) without an API key. Locations stay disabled until explicitly enabled. For commercial use, select `commercial` and set the `OPEN_METEO_API_KEY` Edge Function secret. Leave the legacy `WEATHER_ENABLED` setting off for registered sites. It controls a separate daily forecast on older crop plans.

The private scheduler checks for work at minutes 02, 17, 32 and 47 of each hour. Up to 20 sites refresh per run, oldest first. A site costs about 96 requests a day at this cadence. Set `enabled=false` to stop a site. A failed refresh retains the previous reading with its timestamp and an error status. Readings older than 45 minutes are stale. Only current readings inform linked crop reviews. When a site moves, the previous reading is cleared. No browser or worker credentials have access to the location table.

## Connect one service at a time

Use the **Function secrets** link above. Enter values directly there. Keep them out of chat, source files, workflow JSON and SQL history. Use separate long, randomly generated credentials for the runner and sensors. The private Cron runner has its own Vault secret. Never give that secret or a Supabase service key to an integration.

### 1. Grok

Set `XAI_API_KEY` from the [Grok developer console](https://console.x.ai/). The default model is `grok-4.7`. Override `GROK_MODEL` for a model with the required tools. Review charges, data handling and budget limits before running. Use one non-sensitive test image first. Activate only your intended topics through n8n or the private dispatch table.

- To ingest a new document, upload an image into the **inbox** folder in the private **tiltich-receipts** bucket. Use a unique base filename containing letters, digits, underscores or hyphens and a lowercase .jpg, .jpeg, .webp or .png extension. Maximum 1,500,000 bytes. Keep originals. Do not overwrite inbox files.
- The receipt job also checks images already attached to eligible Tiltich records. When enabled, it sends the image to Grok. The request has response storage disabled. Linked images always go to comparison review to avoid a second transaction.
- Milk slips require a printed date, reference, measured per-cow litres, AM or PM, sold litres, home use, calf and discard allocation, price per litre and total KES. Tea slips require the registered block, receipt number, KTDA or Green Leaf, net kg, rate and total. Unclear slips, herd-only totals, missing fields and deductions require review. The farm server repeats the arithmetic, identity, withdrawal and duplicate checks. It never runs model-provided code against Postgres.
- Review is the default. Inspect `farm_ops.jobs.result` and the original. The SQL examples show how to approve or correct an extraction. Set `AUTO_POST_YIELDS=true` only when ready for complete validated new milk and tea records to post directly. Tea delivery values live in `farm_ops.postings` and stay separate from cash payouts. Corrected records still pass validation.
- A complete invoice with a clear supplier, enterprise and KES total becomes a pending **unpaid** expense for owner review. Approval keeps it unpaid. Confirm settlement separately. A possible duplicate or unclear supplier document remains in the review queue.
- Use the research examples in **operator.sql** for web search, X search and hosted code execution. Results and citations stay in the private job result. Only the explicit question goes to the research model. Supply anonymised numeric inputs when needed. Treat search and social results as leads for verification. A requested task proposal becomes an owner-reviewed draft. The model has no database credentials or write tools.
- [Web search](https://docs.x.ai/developers/tools/web-search) · [X search](https://docs.x.ai/developers/tools/x-search) · [Code execution](https://docs.x.ai/developers/tools/code-execution) · [Document images](https://docs.x.ai/developers/model-capabilities/images/understanding)

### 2. n8n

1. In Supabase Function secrets set `TILTICH_RUN_KEY` to a new random secret of at least 32 characters.
2. Create one n8n **Header Auth** credential with header `X-Tiltich-Runner` and that same value. This key allows running predefined work only.
3. In [n8n](https://docs.n8n.io/workflows/export-import/) import each desired JSON file in the **n8n** folder. Pick the credential on every HTTP Request node. Each file starts inactive and uses Nairobi time. Execute manually, check the last node and inspect the job table before publishing a workflow.
4. The seven workflows handle receipts and invoice review, harvest accounts, herd and crop reviews, field assignments, soil alerts, directory and evidence updates, and research. A runner returns only workflow state and counts. A disabled service leaves queued records intact. A check marked for review requires reconciliation before retry.
5. Use one schedule per topic. The built-in timer already refreshes the accounts and herd and dispatches crop and task work. For n8n ownership of the latter, turn off their dispatch flags. The queue reserves each item once. External sends with uncertain results go to review after 15 minutes. Verify provider state before retrying.

### 3. ClickUp

Create a dedicated field-operations list and give the integration account access only to the intended workspace. Set `CLICKUP_API_TOKEN`, `CLICKUP_LIST_ID` and `CLICKUP_DONE_STATUS` to the exact closed status. Match each worker pass to a verified ClickUp user ID in **operator.sql**. Use unique worker names because Tiltich tasks currently store the assignee name.

The daily field walk, irrigation check and seasonal maintenance routines start disabled. Set the first due date, worker and recurrence before enabling them. Each generates a draft for the original approval flow. Approved assigned tasks create [ClickUp tasks](https://developer.clickup.com/reference/createtask) with the due date, name, notes and internal reference. The three named routines include native checklists. The tracking job checks linked tasks hourly and syncs completion in either direction. Open checklist items, missing assignees and ambiguous sends go to review. Task data becomes visible to people with access to the configured ClickUp list.

### 4. Notion

The [private handbook](https://app.notion.com/p/43d10aa6d4428187a25ced5a28808770?pvs=204) already contains eight draft procedures, four supplier references and the compliance register. It records no invented certification, treatment or audit history. Complete the review field as evidence arrives. Only provider names, categories and record IDs were copied. Contact numbers and account details remain in Tiltich.

For unattended updates, give a private [Notion integration](https://developers.notion.com/reference/post-page) access to the supplier and evidence databases only and set `NOTION_API_KEY`. Run workflow 06. Supplier upserts use existing page IDs or exact Farm ID matches. New evidence starts Pending and must come from actual entries in `farm_ops.evidence`. A later change to a published evidence entry should be logged as a new correction with its own date and reference. Existing procedures remain under editorial control.

### 5. Soil sensors and alerts

No test or real recipient has been configured. Keep **ALERTS_ENABLED** unset until the owner approves both the recipients and budget. The trigger is disabled by default at both scheduler and sender level.

Register each sensor with its plot, calibrated lower threshold and a higher reset percentage. Set `TILTICH_SENSOR_KEY` to an independent random secret of at least 32 characters. A private gateway sends JSON to `https://bwtlgsdlayafxletkvja.supabase.co/functions/v1/tiltich-operations` with the `X-Tiltich-Sensor` header. Use action `sensor`, the registered `sensor` string, numeric `pct` from 0 to 100, and `observed` as the actual ISO 8601 time with offset. Do not send raw sensor counts.

Readings older than 30 minutes and timestamps over two minutes ahead are rejected. Duplicate or out-of-order readings do not trigger a new event. A low reading opens one alert until the sensor reaches its reset threshold. Recovered or stale events are skipped.

When approved later, use [Twilio Messaging](https://www.twilio.com/docs/messaging/api/message-resource). Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `ALERT_CHANNEL` to sms or whatsapp, and `ALERT_FROM` and `ALERT_TO` to verified international phone numbers. WhatsApp additionally needs an approved `WHATSAPP_TEMPLATE` with variables for plot, observed percentage and threshold. The sender supports one approved destination and channel per deployment. Enable the sender and workflow only after a controlled test is authorised.

## Recovery and verification

An unknown outcome is held for review. Check the provider and farm record IDs before retrying. A ClickUp task may already exist even if one checklist item failed. In that case reconcile it using the recorded external ID. For a suspected credential leak, disable that topic, rotate only the affected provider secret and review job history.

From the project root, run `node --test --test-isolation=none tests/*.test.mjs`. Tests use disposable Postgres and simulated provider responses. Build the backend bundle with `node tools/build-operations.mjs`. The private function checks its own runner or sensor secret before processing. Keep the runner fingerprint aligned with the private Vault entry on redeployment. Never deploy the bundle as a web asset.
