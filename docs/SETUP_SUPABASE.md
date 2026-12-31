# Set up Supabase

Use a fresh [Supabase project](https://supabase.com/dashboard) dedicated to one business. The database has a single business settings row. Branches, storage sites and mobile locations all share that workspace.

## 1. Configure access

1. Enable the email and password provider under **Authentication**.
2. Turn off **Allow new users to sign up** in [Auth settings](https://supabase.com/docs/guides/auth/general-configuration). Keep anonymous sign-ins off. The owner creates staff accounts from the app.
3. Keep the Data API enabled for the `public` schema. Leave the `private` helper schema out of the exposed schemas. The app uses the standard Supabase roles and [table grants and row-level security](https://supabase.com/docs/guides/api/securing-your-api).
4. For a new project, leave **Grant API access to new tables automatically** off and turn **Enable RLS on new tables automatically** on. The migrations grant the permissions used by signed-in users and server functions explicitly.

## 2. Install the database

Choose **one** installation path. Both use [the same migration files](../supabase/migrations).

### Single SQL file

From a checkout of this repository with Node.js 24 and npm available, run the following in the project root. No database credentials or dependency installation are needed to prepare this file.

```sh
npm run db:setup
```

Open `out/stockledger.sql`, copy its entire contents into the Supabase **SQL Editor** for the new project and run it as the database administrator. The command only generates the file. The SQL runs in one transaction and refuses to reinstall over an existing StockLedger workspace. It does not create accounts or sample inventory.

### SQL Editor without Node.js

Open [supabase/migrations](../supabase/migrations) and run each nonempty SQL file in ascending filename order. Begin with `0001_foundation_auth_audit.sql` and `0002_inventory_locations.sql`. The empty `0003` and `0004` files can be skipped. Continue with `0005_rls_policies.sql` and every timestamped migration. Stop at the first error and check that the preceding files ran successfully.

### Existing installations

Keep a record of the last applied filename. Back up your database and apply only newer migrations, in order, before deploying code that depends on them. SQL Editor installations do not populate Supabase CLI migration history. Keep using the same migration workflow unless you have reconciled that history.

## 3. Create the first owner

1. In **Authentication → Users**, create an email/password user for the business owner. Check the email address carefully. Confirm the email in Supabase before proceeding.
2. Copy that account’s **User UID**. Open [first_owner.sql](../supabase/setup/first_owner.sql) and paste the script into a new SQL Editor query in the same project.
3. In the editor only, replace `PASTE-AUTH-USER-UID-HERE` with the exact UID. Replace `Workspace owner` with the display name, keeping the single quotes. Write an apostrophe twice inside a SQL string, as in `'O''Connor'`.
4. Run the query as the database administrator. It reads the email from Auth, creates an active owner profile and writes an owner-only audit entry. It refuses an unknown or unconfirmed account, an existing profile or a completed workspace.

Verify the intended owner before entering business data.

```sql
select user_id, full_name, email, role, is_active
from public.profiles
where role = 'owner';
```

Expect one active owner whose UID matches Authentication. If the profile already exists, inspect it before making changes. Never grant owner privileges based on the first browser sign-in.

## 4. Configure the application

Find the project URL and [API keys](https://supabase.com/docs/guides/getting-started/api-keys) in the project's Connect dialog or settings.

| App variable | Supabase value | Where to use it |
| --- | --- | --- |
| `SUPABASE_URL` | Project URL, typically `https://PROJECT_REF.supabase.co` | Server only |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`) | Server only |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key (`sb_secret_…`) | Trusted server only, for creating staff and connecting or syncing Sheets |

The variable names also accept the corresponding legacy `anon` and `service_role` keys. A secret key has elevated database access. Never put it in a public variable, deploy URL, screenshot or client component.

Follow [Run locally](../README.md#run-locally) or [Deploy to Vercel](DEPLOY_VERCEL.md). Under **Authentication → URL Configuration**, set the Site URL to the app origin. For local development that is usually `http://localhost:3000`. For a hosted project use the production HTTPS origin.

## 5. Finish the wizard

Sign in with the owner’s email and password at `/login`. The first login opens `/setup`. Choose the currency and timezone before recording sales. Add at least one location, select a template, review the module switches and select **Finish setup**. The owner dashboard should open.

Use **Settings → Staff accounts** to provision individual accounts and assign locations. To try demo inventory first, see [sample catalogs](../README.md#try-a-sample-catalog).

## Optional Google sign-in

Google sign-in authenticates an existing account. It is independent of [Google Sheets access](SETUP_GOOGLE_SHEETS.md).

1. Follow [Supabase’s Google provider guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) to create a Google OAuth **Web application** client. Add the app origin under authorized JavaScript origins.
2. Under authorized redirect URIs, paste the **Supabase callback** shown on the Google provider screen. It normally ends in `/auth/v1/callback`.
3. Enable Google in Supabase Auth and enter that OAuth client ID and secret there. The app’s `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are for the separate Sheets integration.
4. In Supabase Auth [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), allow the **app callback** at `https://YOUR-DOMAIN/callback`. For development allow `http://localhost:3000/callback` on the development project.
5. Test from `/login` using the verified Google email belonging to the provisioned account. Supabase supports [same-email identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking). Keep email sign-in available while testing. A sign-in without an active profile cannot enter the workspace.

## Verify the installation

- In the app, sign in as the owner, create an item, receive a small quantity at one location and check the balance and audit log.
- In a separate browser session, sign in as staff assigned to that location. Confirm access to assigned stock, then visit `/dashboard` and `/settings`. Staff should return to Inventory.
- For database regression checks, use a **fresh disposable database after schema installation and before provisioning the owner**. As the database administrator run [the POS test](../tests/pos-checkout.sql) and [the Sheets scheduling test](../tests/sheets-schedule.sql) separately. Both use temporary fixtures and roll back their transactions.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| The app reports missing Supabase configuration | Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for the running environment, then restart or redeploy. |
| Correct sign-in details but access denied | Match the Auth UID to `profiles.user_id` in this project and verify `is_active`. |
| The wizard saved settings but no locations appear | Check **Settings → Locations** and add an active location. |
| Staff creation fails | Check the server key belongs to the same project. Check Authentication for an existing account with that email. |
| A table or function is missing | Check the last successful migration and the project's Data API settings. |
| Google redirects to the wrong place | Compare the app origin, Supabase Site URL, allowed app callback and Google’s Supabase redirect URI. |
