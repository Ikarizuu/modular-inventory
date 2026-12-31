# Link Google Sheets

An owner can connect one existing Google spreadsheet per business. Linking checks the file type, title and edit permission. It leaves spreadsheet rows and inventory unchanged. The Google account you choose can differ from the one used to sign in to the app.

## Configure Google Cloud

1. Use a dedicated [Google Cloud project](https://console.cloud.google.com/) for Sheets. Keep it separate from the project used for Supabase sign-in so you can revoke the Sheets grant independently. Copy the numeric project number.
2. In the [API library](https://console.cloud.google.com/apis/library), enable Google Picker API, Google Drive API and Google Sheets API.
3. Configure the app name, contact information and audience in [Google Auth Platform](https://console.cloud.google.com/auth/overview). For an external app in testing, add the owner's Google account as a test user. Add `https://www.googleapis.com/auth/drive.file` under Data Access. This [file-specific scope](https://developers.google.com/workspace/sheets/api/scopes) works with files selected through the picker.
4. Create an OAuth client of type **Web application**. Register your app origin, such as `http://localhost:3000`, and the exact redirect URI `http://localhost:3000/api/sync/google/callback`. For a deployed app use its HTTPS origin and the same callback path. This callback belongs to the app and is separate from Supabase Auth.
5. In [Credentials](https://console.cloud.google.com/apis/credentials), create a browser API key for [Google Picker](https://developers.google.com/workspace/drive/picker/guides/sample). Restrict it to the Google Picker API and to your [website origins](https://docs.cloud.google.com/docs/authentication/api-keys), such as `http://localhost:3000/*` and `https://inventory.example.com/*`. The picker key and project number are visible in the browser.

## Configure the app

Apply `supabase/migrations/20261230174034_google_sheets_connection.sql` after the Phase 3 migrations, then `supabase/migrations/20261230175032_sheets_item_sync.sql`. The second migration adds the last successful item snapshot, concurrency checks and owner-only sync events.

Apply `supabase/migrations/20261230233048_scheduled_sheets_sync.sql` for run history and scheduling, even if you plan to sync manually. To test on a fresh local database, run `tests/sheets-schedule.sql` as the database administrator after the migrations. It rolls back the test data.

Set these variables in `.env.local` or your deployment settings. Keep real values out of `.env.example` and Git.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | The exact origin used to open the app |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase secret key or legacy service role key for this project |
| `GOOGLE_CLIENT_ID` | Web application OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Server-only OAuth secret |
| `GOOGLE_REDIRECT_URI` | Registered app origin plus `/api/sync/google/callback` |
| `GOOGLE_CLOUD_PROJECT_NUMBER` | Numeric project number from the same Google Cloud project |
| `GOOGLE_PICKER_API_KEY` | Restricted browser key |
| `GOOGLE_SHEETS_TOKEN_KEY` | Server-only encryption key, 64 hexadecimal characters |
| `CRON_SECRET` | Optional server-only secret for the daily job. Use a separate random value of at least 16 printable characters without spaces. |

Generate the encryption key once in a private terminal.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use the same encryption key across deployments sharing the database. Keep a secure backup. Disconnect before replacing it. If the key has already been lost, remove the grant in [Google account connections](https://myaccount.google.com/connections), clear the local link and reconnect.

Restart the development server or redeploy after changing environment variables.

## Publish and review inventory tabs

Check the file's sharing settings before publishing. Spreadsheet viewers can see unit costs, supplier details, transaction notes and record IDs, even if their inventory app account is restricted. Use a dedicated spreadsheet with trusted collaborators.

After linking, select **Review inventory tabs** in **Settings → Google Sheets**. Check the counts, then select **Create and fill tabs**. If the file already contains a tab with one of the reserved names, rename that tab first. The app leaves unrelated tabs alone.

| Tab | Direction | Contents |
| --- | --- | --- |
| Items | Both ways | Existing item names, categories, units, conversion factors, manual unit costs, low-stock thresholds, suppliers, active status and active custom fields |
| Stock on hand | App to Sheets | Current balances by item and location with movement history |
| Transaction ledger | App to Sheets | All recorded movements, including sales deductions, counts, transfers, waste and prep |

Use plain values in **Items**. Enter dates as plain text in `YYYY-MM-DD` format, booleans as `TRUE` or `FALSE`, and category names as they appear in Settings. Leave unknown costs blank. A zero cost means the cost is known. Change recipe costs in the app. Avoid changing a base unit after stock movements exist.

Create new items in Inventory. To archive an item, clear its remaining stock through the app and set Active to `FALSE`. Keep the header, hidden ID column and protections intact. Sort entire rows including IDs. Keep formulas, extra columns and personal reports on separate tabs. Google file owners and the connecting account may still be able to edit protected areas. The app never imports changes from the two reports.

## Review changes and resolve conflicts

After the first publish, **Sync now** checks both copies and applies clean changes immediately, including edits made by spreadsheet collaborators. Any conflict or invalid row stops the entire update and opens the review. Use **Review inventory tabs** whenever you want to inspect changes first.

Select **Review inventory tabs** to compare both copies with the last successful update. Expand **Changes without conflicts** to check which fields will update inventory and which will update the sheet. Edits to different fields on the same item can sync together.

When both copies changed the same field differently, compare **App value**, **Sheet value** and **Last sync**. Choose **Keep app** to replace the sheet value or **Keep sheet** to update inventory. Each conflict needs its own choice. Check the updated counts and make sure the purchase unit and conversion factor work together.

Fix flagged values on the indicated rows of the Items tab, then select **Review again**. For a conversion error, you can also revise your choices. A new review clears previous choices. **Cancel** discards the review without saving. **Apply changes** becomes available once every issue and conflict is resolved. If either copy changed since review, start a fresh review. Avoid editing during an update.

If an update is interrupted, check Inventory and the owner audit log before retrying. The app saves reviewed item edits in a database transaction before sending the [Google Sheets batch](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate). A failed export can leave those item edits saved. An interrupted update lock expires after three minutes. Review again before applying. If a first publish created tabs without confirming the saved snapshot, preserve them under different names before retrying. Disconnecting or disabling the module leaves exported data in the file.

## Optional daily sync

1. Review who can edit the spreadsheet. Their valid edits to item details, including costs, can be applied automatically. Stock and ledger tabs remain export-only.
2. Generate a separate random secret with the command above. Set `CRON_SECRET` in the Vercel project's production environment and redeploy. Keep the secret out of the browser, URLs and Git. The [Vercel Cron configuration](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) sends the secret in the authorization header. The endpoint rejects requests without a matching secret.
3. Publish the inventory tabs manually once. In **Settings → Google Sheets**, select **Turn on daily sync**. The schedule in `vercel.json` requests `GET /api/cron/sheets-sync` daily at 02:00 UTC (10:00 AM in Manila). Actual delivery may vary. Only one daily attempt per linked file connection and UTC date can start. Manual retries are available the same day.
4. Check **Recent syncs** for the five most recent attempts in the business time zone. If the dashboard says **Review needed**, select **Review inventory tabs** to compare the latest values. Resolve conflicts and correct flagged rows. For an unconfirmed update, check both copies and the audit log before retrying.

The job skips a disabled module, an unlinked file, an inactive or demoted scheduling owner, and an update already in progress. A new connection starts with daily sync off. To stop automatic updates while keeping the connection, select **Turn off daily sync**. Disabling the module alone preserves the opt-in for when the module is enabled again.

## Verify the connection

1. Sign in as an owner. Enable **Google Sheets two-way sync** under **Settings → Modules** and save.
2. Open **Settings → Google Sheets → Connect Google**. Approve the requested access and choose **Choose spreadsheet** within ten minutes. Select a spreadsheet you can edit. The picker receives a temporary access token. The server stores the refresh token encrypted.
3. Confirm the spreadsheet title and open the link. Check the owner audit log and dashboard. A staff account should see neither the link nor its audit event.
4. To change files, use **Disconnect or change spreadsheet**. The app removes the local credential and requests revocation with Google. If that request fails, use [Google account connections](https://myaccount.google.com/connections) to finish removal. Disabling the module hides the connection and preserves the saved link.

If the consent screen reports a redirect mismatch, compare the scheme, hostname, port and callback path exactly. If the picker is empty or fails to open, check the signed-in Google account, enabled APIs, key restrictions and project number. External apps in testing have a [seven-day refresh token lifetime](https://developers.google.com/identity/protocols/oauth2#expiration) with this scope. Reconnect when the grant expires.
