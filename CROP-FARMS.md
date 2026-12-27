# Crop farms in TILTICH FMS

## Workflow

1. Open Crops and choose a farm, or register one. Record the locality, Kenyan growing region and area. Use a separate farm record for each independently managed field. Start with a planting or register unplanted land. Existing plots retain their IDs and first crop. No import is needed.
2. Start another season for each new planting, including an intercrop. Enter the planted area for per-acre results. Enter planting or field transplant date as appropriate. For an unlisted crop, supply label days to maturity. Use the optional weed and fertilizer dates to override the initial checks.
3. Log expenses, wages, used stock, work and pickings against the selected season. Split shared costs into the amounts attributable to each crop. Use Between seasons for upkeep that belongs to the land. Assign an older crop expense by opening it. An unassigned record stays outside individual farm reports.
4. A work log records actual activity, including time, hours, weather notes and product usage. Pay for it separately once. Plan work adds future tasks. The calendar marks completed checks from activity records and retains additional passes in history. A worker expense needs owner approval.
5. Log each picking once in kilograms. Split it between sold, retained at home and stored. Confirm missing prices from the individual harvest. Record later sales against a stored batch. Close only after the last picking, or record a loss or termination. Closing preserves the ledger. Later payments and sales can still be recorded.
6. Under Soil & rotation, add a dated post-harvest soil test. Use Farm history for previous seasons, fallow costs, all dated activities and CSV or print comparison.

## How to read the results

- Production cost includes approved direct expenses, wages (days times wage) and stock issued at its unit cost. It includes recorded unpaid costs. The monthly cash report instead uses payment dates. For purchases managed in stock, use Inventory purchase as the cash expense category and log actual use separately. Never also book the same wages or stock as a direct cost.
- Yield in kg is the original harvest split. Selling stored produce increases cash receipts and reduces the remaining store balance without increasing yield. Home valuation is separate.
- Cost per kg divides total cost by harvested kg. Profit subtracts all recorded production costs from priced sales. Margin divides this profit by sales and multiplies by 100. Unpriced sales or unvalued inputs prevent a final figure. Zero sales or zero kg leave the corresponding ratio blank. Interim profit can change until costs and sales are complete. A failed crop can show a loss with no calculable margin.
- Farm totals include between-season expenditure. No arbitrary share is spread across planting margins. A whole-farm cost per kg blends different produce, so compare a specific crop for pricing decisions.

## Guidance boundaries

Scouting dates are planning defaults. An emergence entry refines the early checks. Crop groups share prompts where a variety-specific guide is unavailable. Check the local crop stage, soil test, product label and extension advice for decisions on rates, safe application windows and harvest intervals.

The weather input is the existing owner-only forecast matched by exact plot ID. Readings older than 45 minutes, offline data and unmatched locations give no live recommendation. On current data the next three calendar days are screened for a dry window and a 10 mm daily rain flag. That flag is a conservative planning choice. Rainfall forecasts cannot establish soil moisture or replace a field check. The app keeps the biological maturity window separate. When no matching location is available, check conditions in the field.

Rotation is a shortlist for six Kenyan growing regions. It uses the selected region, the most recent picking or closure, previous crop families, pH, fertility and drainage. It requires a matching soil test within the past year. These are screening choices, including a precautionary three-year potato break after nightshades. The program does not infer soil nutrients from the last crop, geocode locality names or certify a variety for a particular field. Verify altitude, seasonal water availability, soil texture and local disease pressure before planting.

## Reference material

- [Kenya KCEP-CRAL farmers’ extension handbook](https://statistics.kilimo.go.ke/files/bookpage/KENYA_Farmers-Extension-Handbook.pdf) covers cereal and pulse weed checks, pH and rotation.
- [Kenya maize extension manual](https://statistics.kilimo.go.ke/files/bookpage/KENYA_Maize-Extension-Manual.pdf) covers growth stages and crop-family breaks.
- [Kenya agricultural strategy, section 2.4](https://fsd.kilimo.go.ke/pdfs/agricultural-sector-transformation-and-growth-strategy.pdf) and [Nakuru County spatial plan](https://nakuru.go.ke/wp-content/uploads/2025/06/Nakuru-CSP-Final-Draf.pdf) describe regional crops.
- [AFA garden peas guide](https://www.afa.go.ke/wp-content/uploads/2025/05/Garden-Peas-Growers-Manual-.pdf), [Kenya SHEP training materials](https://www.jica.go.jp/activities/issues/agricul/shep/materials/__icsFiles/afieldfile/2025/07/09/KAMISHIBAI-Kenya_9.pdf), [APNI potato guide](https://www.apni.net/wp-content/uploads/2021/08/Kenya-Potato-Guide-0821-.pdf) and [Infonet sorghum](https://infonet-biovision.org/crops-fruits-vegetables/sorghum-revised) cover crop-specific conditions and husbandry.
- [KALRO green gram guide](https://kalroerepository.kalro.org/bitstreams/6438e8fb-a70b-42eb-ad11-15d1855f737d/download) and [Ministry training manual](https://kilimo.go.ke/wp-content/uploads/2025/07/Training-Manual.pdf) cover maturity, regions and pH. The original maturity sources remain documented in the automation README.

## Preparing the existing Site

The shared farm has its own source repository. A GitHub push updates the FMS source and public client files. Publishing the shared Site requires a separate save and deployment from its own checkout. Use the existing Site with its current audience and keep version 11 available for rollback.

The release helper uses the existing Node 24 and esbuild dependency. It makes no network requests. Do not regenerate the public bundle from a checkout missing the private herd manifest before running the helper.

1. Open the existing Site source with the normal publishing workflow in an environment with access to the Site's Git service. Keep the checkout private and separate from GitHub. Check that the current source still matches version 11. Preserve and reconcile any later changes first.
2. From the FMS repository, run `node tools/prepare-registry.mjs <private-site-checkout>` to check the client, validation rules and protected routes. It checks the Site identity, original files, sign-in code and photo cache version. It builds a temporary Worker inside the private checkout and removes it after verification.
3. Run the same command with `--apply` to prepare the private checkout. Review only the changed filenames and public code. Expect `src/assets.json`, `src/domain.mjs` and `worker/index.js`. The asset map and compiled Worker contain protected material and must stay out of GitHub.
4. Build the existing Site, validate it with its artifact validator, save a new version and publish it on the same Site. Keep existing authentication, owner recovery, file access and database bindings. No SQL migration or import is required.
5. Verify the public client has refreshed and signed-out requests still receive no farm records or protected images. In the signed-in app check **Crops** and **Dairy herd** without creating test entries on the live farm. The herd list shows breed under each name. Record ID and tag appear inside the individual animal details.

Before updating a phone, sync pending entries. If the app flags an older offline cost with no farm, use **Sync status** and **Correct entry** to select its farm and season. Previously saved unassigned expenses remain available for manual allocation without creating duplicate charges.
