# StockList

StockList tracks inventory, sales and profit for one business across multiple locations. Run it with Next.js and Supabase. Start with stock counts and turn on recipes, expenses, checkout or Google Sheets when you need them.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FIkarizuu%2Fmodular-inventory&env=SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY&envDescription=Enter%20the%20Supabase%20project%20URL%20and%20publishable%20key%20only.&envLink=https%3A%2F%2Fgithub.com%2FIkarizuu%2Fmodular-inventory%2Fblob%2Fmain%2Fdocs%2FSETUP_SUPABASE.md)

**Set up Supabase first.** The button starts a Vercel deployment from this repository. It needs the project URL and publishable key. The database, first owner and optional integrations are separate setup steps.

## Start here

1. **Prepare a fresh database.** Follow the [Supabase setup guide](docs/SETUP_SUPABASE.md) to disable public signups, apply the schema and provision the first owner. Use a separate Supabase project for each business.
2. **Choose where to run the app.** Follow [Deploy to Vercel](docs/DEPLOY_VERCEL.md) or [run locally](#run-locally). For a business deployment, check [Vercel’s terms](https://vercel.com/legal/terms) before choosing a plan.
3. **Sign in at `/login`** using the owner’s email and password. At `/setup`, choose the business name, currency, timezone, at least one location and a template. Review the modules and select **Finish setup**.
4. **Enter inventory.** Create an item and record **Stock in** at a location, or [load a demo catalog](#try-a-sample-catalog) in a disposable workspace. Check the balance in Inventory and the movement in the audit log.
5. **Add staff** under **Settings → Staff accounts** once you have configured the server key. Give each person a separate account and assign their locations.

## Run locally

Use Git, Node.js 24 and npm. If you already downloaded the project for database setup, start with `npm ci` in the repository root.

```sh
git clone https://github.com/Ikarizuu/modular-inventory.git
cd modular-inventory
npm ci
```

Copy [`.env.example`](.env.example) to `.env.local`. On PowerShell use `Copy-Item .env.example .env.local`. On macOS or Linux use `cp .env.example .env.local`. Preserve any existing local settings.

| Variable | When to set it | Value |
| --- | --- | --- |
| `SUPABASE_URL` | Before building or starting | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Before building or starting | Publishable key or legacy anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Staff creation and Sheets | Server-only secret key or legacy service role key |
| `NEXT_PUBLIC_APP_URL` | Sheets | App origin, such as `http://localhost:3000` |
| `GOOGLE_*` | Sheets | See [Google Sheets setup](docs/SETUP_GOOGLE_SHEETS.md) for all six settings |
| `CRON_SECRET` | Daily Sheets updates | Separate random server secret |

Keep all keys out of Git and `NEXT_PUBLIC_*` variables. If upgrading, replace `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` with `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` and rebuild. Restart the development server after changing settings.

```sh
npm run dev
```

Open [localhost:3000/login](http://localhost:3000/login). The app uses the Supabase project configured in `.env.local`, so local edits can affect real inventory. Use a development project for testing.

## Try a sample catalog

The wizard selects module defaults and leaves the catalog empty. To try a workflow, finish setup in a **disposable project**, leave Sheets disconnected, then run **one** of these SQL files in the Supabase SQL Editor.

| Template | File | What to try |
| --- | --- | --- |
| Stock only | [General inventory](supabase/seed/seed_neutral_sample.sql) | Find 30 label sheets and three rolls of packing tape. Check the low-stock warning for tape. |
| Simple retail | [Stationery](supabase/seed/template_simple_retail.sql) | Filter by SKU, inspect the Shelf field and sell a notebook. |
| Food and beverage | [Juice and cups](supabase/seed/template_food_beverage.sql) | Keep recipes, unit conversions and expiration dates on. Sell one apple juice cup to use 250 mL of juice and one cup. |

The scripts choose the first active branch, falling back to another active location. The result lists the location and opening balances. They skip workspaces that already have items. They create no users, credentials or sales and leave business settings untouched. Sample quantities are real ledger entries in that project. Use a separate empty project when going live.

## Customize StockList

Owners can open **Settings → Business logo** and choose initials, a symbol or a PNG, JPEG or WebP file up to 8 MB. Drag or use the arrow keys to position the image, then zoom and save. Only the cropped square is stored. To recover parts outside a saved crop, upload the original again. Existing installations need [the branding migration](supabase/migrations/20270101010000_business_branding.sql).

When you have access to one active location, stock and sales forms use it automatically. Historical reports can still include archived locations.

In setup or **Settings → Modules**, choose **Stock only**, **Simple retail**, **Food and beverage** or **Counter POS**. Adjust individual switches before saving. Presets leave Google Sheets as you configured it. Turning off a module keeps its saved data.

On desktop, select **Edit sidebar** above Appearance. Drag links or use the arrows and choose **Save order**. The order is saved per account in this browser. **Restore default** and **Save order** return to the original layout. On smaller screens, use the menu at the top for links outside the bottom bar.

## Daily work

| Task | Where to go |
| --- | --- |
| Receive stock, count, transfer or log waste | Inventory and its movement screens |
| Configure recipes, prep batches and selling prices | Recipes and Inventory → Cost and margin |
| Record individual orders and calculate cash change | [Point of sale](docs/SETUP_POS.md) |
| Record other sales once per location and day | Sales log. Exclude orders already entered in POS. |
| Track bills, trends and missing costs | Expenses and the owner dashboard |
| Review item edits and export inventory reports | [Settings → Google Sheets](docs/SETUP_GOOGLE_SHEETS.md) |
| Change modules, locations, categories and custom fields | Settings |

Owners manage the workspace and see financial history. Staff record operations at assigned locations and see operational audit entries. When POS is enabled, staff also see register prices and the current order. Costs, profit, the dashboard and sync credentials remain restricted.

## Development and verification

The app uses Next.js App Router, React, TypeScript, Tailwind CSS and PostgreSQL with Supabase Auth and row-level security. The application lives in [src](src), schema changes in [supabase/migrations](supabase/migrations) and checks in [tests](tests). See the [project plan](PROJECT_PLAN.md) and [design rules](docs/DESIGN_RULES.md).

```sh
npm run lint
npm run typecheck
npm run test:pos
npm run test:customization
npm run test:logo
npm run test:sheets
npm run build
npm start
```

The build needs network access for IBM Plex Sans. The test commands exercise calculations, preferences and validation offline. For database checks, follow [the fresh database test instructions](docs/SETUP_SUPABASE.md#verify-the-installation).

## License

No open-source license has been selected for this repository. See [GitHub’s licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository) before redistributing it.
