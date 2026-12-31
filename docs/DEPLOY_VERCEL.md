# Deploy StockLedger to Vercel

Start with the [Supabase setup guide](SETUP_SUPABASE.md). Have the project URL, publishable key and a provisioned owner ready. The deploy button creates the web project. It does not run SQL, create users or connect Google.

Check [Vercel’s terms](https://vercel.com/legal/terms) before selecting a plan. Hobby is intended for personal or non-commercial use. Choose a plan that permits your use if you run the app for a business.

## Deploy from GitHub

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FIkarizuu%2Fmodular-inventory&env=SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY&envDescription=Enter%20the%20Supabase%20project%20URL%20and%20publishable%20key%20only.&envLink=https%3A%2F%2Fgithub.com%2FIkarizuu%2Fmodular-inventory%2Fblob%2Fmain%2Fdocs%2FSETUP_SUPABASE.md)

1. Open the button and choose the Git account and Vercel project that should own the copy. Check the source repository and code before providing credentials.
2. Use the repository root and the Next.js preset. Keep the default install, build and output settings. The project includes `package-lock.json` and uses `npm run build`.
3. Enter **only the two server settings** when prompted. Set `SUPABASE_URL` to the project URL and `SUPABASE_PUBLISHABLE_KEY` to the publishable key. Mark the key [Sensitive](https://vercel.com/docs/environment-variables/sensitive-environment-variables) in Project Settings. For private testing, use a protected preview deployment and verify access from a signed-out browser before sharing data.
4. Deploy and open the production URL. Copy the HTTPS origin, such as `https://inventory.example.com`, without a path or trailing slash.
5. In Supabase **Authentication → URL Configuration**, set the Site URL to that origin. For [Google sign-in](SETUP_SUPABASE.md#optional-google-sign-in), also allow the exact app callback, such as `https://inventory.example.com/callback`.
6. Sign in at `/login` with the first owner. Finish the setup wizard, then verify that the dashboard and Inventory load.

If you already own a fork, or the source repository is private, use **Add New → Project** in Vercel and import the repository you have access to. Apply the same settings. The [deploy button source](https://vercel.com/docs/deploy-button/source) points to the default branch of `Ikarizuu/modular-inventory`. Maintainers of a fork should update both the repository URL and the [environment help link](https://vercel.com/docs/deploy-button/environment-variables) in the buttons in this guide and the README.

## Server settings

Add these under **Project Settings → Environment Variables** in the intended deployment environment. [Redeploy after changing variables](https://vercel.com/docs/environment-variables/managing-environment-variables). Use a separate development database and keys for previews. Keep production secrets out of untrusted preview builds.

| Feature | Settings |
| --- | --- |
| Staff creation | Put the server-only Supabase secret key in `SUPABASE_SERVICE_ROLE_KEY`. Test by creating a staff account and assigning one location. |
| Google sign-in | Set up the provider inside Supabase Auth. The app uses the signed-in browser’s origin for `/callback`. |
| Google Sheets | Set `SUPABASE_SERVICE_ROLE_KEY`, the production `NEXT_PUBLIC_APP_URL` and the six Google settings in the [Sheets guide](SETUP_GOOGLE_SHEETS.md). Use the production origin plus `/api/sync/google/callback` for `GOOGLE_REDIRECT_URI`. |
| Daily sync | Set a separate random `CRON_SECRET` following [optional daily sync](SETUP_GOOGLE_SHEETS.md#optional-daily-sync). Publish the inventory tabs once, then turn on daily sync in Settings. |

The schedule in [vercel.json](../vercel.json) targets `/api/cron/sheets-sync` at 02:00 UTC. With no valid secret the route returns 401. With a valid secret but no eligible daily connection it skips the sync. If you never use scheduled sync, you can remove the cron entry in your own copy. See [Vercel Cron management](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).

## Verify and maintain

- Open `/api/health` and look for `"ok": true`. This checks the web route only. Sign in and load inventory to test Auth and database access.
- Test a staff session separately. Confirm the account sees its assigned location and cannot access owner settings.
- If the build reports missing Supabase values, check the two server variables in the deployment environment and redeploy.
- If sign-in works locally but fails after deployment, compare the production project URL, API key, Site URL and allowlisted callbacks. Preview hosts have different origins.
- Before upgrading an existing project, back up the database and apply only [pending migrations](SETUP_SUPABASE.md#existing-installations). Reverting the web deployment does not undo database changes.
