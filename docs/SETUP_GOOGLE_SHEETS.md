# Link Google Sheets

An owner can connect one existing Google spreadsheet per business. Linking checks the file type, title and edit permission. It leaves spreadsheet rows and inventory unchanged. The Google account you choose can differ from the one used to sign in to the app.

## Configure Google Cloud

1. Use a dedicated [Google Cloud project](https://console.cloud.google.com/) for Sheets. Keep it separate from the project used for Supabase sign-in so you can revoke the Sheets grant independently. Copy the numeric project number.
2. In the [API library](https://console.cloud.google.com/apis/library), enable Google Picker API, Google Drive API and Google Sheets API.
3. Configure the app name, contact information and audience in [Google Auth Platform](https://console.cloud.google.com/auth/overview). For an external app in testing, add the owner's Google account as a test user. Add `https://www.googleapis.com/auth/drive.file` under Data Access. This [file-specific scope](https://developers.google.com/workspace/sheets/api/scopes) works with files selected through the picker.
4. Create an OAuth client of type **Web application**. Register your app origin, such as `http://localhost:3000`, and the exact redirect URI `http://localhost:3000/api/sync/google/callback`. For a deployed app use its HTTPS origin and the same callback path. This callback belongs to the app and is separate from Supabase Auth.
5. In [Credentials](https://console.cloud.google.com/apis/credentials), create a browser API key for [Google Picker](https://developers.google.com/workspace/drive/picker/guides/sample). Restrict it to the Google Picker API and to your [website origins](https://docs.cloud.google.com/docs/authentication/api-keys), such as `http://localhost:3000/*` and `https://inventory.example.com/*`. The picker key and project number are visible in the browser.

## Configure the app

Apply `supabase/migrations/20261230174034_google_sheets_connection.sql` after the Phase 3 migrations. It adds the connection record, an owner-only metadata policy and a service-only link operation with audit logging.

Set these variables in `.env.local` or your deployment settings. Keep real values out of `.env.example` and Git.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | The exact origin used to open the app |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service role key for this project |
| `GOOGLE_CLIENT_ID` | Web application OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Server-only OAuth secret |
| `GOOGLE_REDIRECT_URI` | Registered app origin plus `/api/sync/google/callback` |
| `GOOGLE_CLOUD_PROJECT_NUMBER` | Numeric project number from the same Google Cloud project |
| `GOOGLE_PICKER_API_KEY` | Restricted browser key |
| `GOOGLE_SHEETS_TOKEN_KEY` | Server-only encryption key, 64 hexadecimal characters |

Generate the encryption key once in a private terminal.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use the same encryption key across deployments sharing the database. Keep a secure backup. Disconnect before replacing it. If the key has already been lost, remove the grant in [Google account connections](https://myaccount.google.com/connections), clear the local link and reconnect.

Restart the development server or redeploy after changing environment variables.

## Verify the connection

1. Sign in as an owner. Enable **Google Sheets two-way sync** under **Settings → Modules** and save.
2. Open **Settings → Google Sheets → Connect Google**. Approve the requested access and choose **Choose spreadsheet** within ten minutes. Select a spreadsheet you can edit. The picker receives a temporary access token. The server stores the refresh token encrypted.
3. Confirm the spreadsheet title and open the link. Check the owner audit log and dashboard. A staff account should see neither the link nor its audit event.
4. To change files, use **Disconnect or change spreadsheet**. The app removes the local credential and requests revocation with Google. If that request fails, use [Google account connections](https://myaccount.google.com/connections) to finish removal. Disabling the module hides the connection and preserves the saved link.

If the consent screen reports a redirect mismatch, compare the scheme, hostname, port and callback path exactly. If the picker is empty or fails to open, check the signed-in Google account, enabled APIs, key restrictions and project number. External apps in testing have a [seven-day refresh token lifetime](https://developers.google.com/identity/protocols/oauth2#expiration) with this scope. Reconnect when the grant expires.
