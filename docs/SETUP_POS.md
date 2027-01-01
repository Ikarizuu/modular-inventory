# Point of sale

## Set up the register

1. Apply `supabase/migrations/20261230234354_pos_checkout.sql` after the earlier migrations. In **Settings → Modules**, choose **Counter POS** and review the switches, or enable **Lightweight POS** individually. Select **Save modules**. The end-of-day sales log can stay off.
2. Create an active location and assign the staff who work there. Owners can choose any active location. Staff can use the selling prices on the register and see the current order. Costs, margins, sales history and the dashboard remain owner-only.
3. Set selling prices in **Inventory → Cost and margin**. Enable that module in Settings if needed. Each active item with a selling price appears on the menu, including items priced at zero. Leave the selling price blank for ingredients you don’t sell.
4. Stock the location. If recipes are enabled, configure a product’s yield and ingredients before selling it. Prepared ingredients use prepared stock. Items without an enabled product recipe draw directly from their own stock.

## Take an order

Open **POS**. If you have multiple active locations, select one. Otherwise the register shows your location automatically. Tap a tile to add one base unit, or enter an exact SKU in the search field and press Enter. Both use the selected category. Use the quantity controls for whole units. Remove the lines before switching locations.

- **Sizes** use separate priced items in the same category. For example, name two items `Tea / Small` and `Tea / Large` with spaces around the slash. Set each price and recipe separately. Tap either tile, then use **Edit** on the order line to switch sizes.
- **Add-ons** are other priced items. Two drinks with a topping charge and deduct two toppings. To customize only one drink, customize it first and then tap the drink tile again to add a plain serving.
- **Preparation notes** apply to the whole line. They do not change the price or recipe. Use a separate priced item for a different recipe.

On a phone, tap **View order** to expand the ticket. Select the payment method. For cash, enter the amount received or tap **Exact**. For other methods, confirm payment separately. The register records a payment tag and does not process payments.

Select **Record sale** once payment is confirmed. The database checks current prices, currency and stock before recording the sale. A shortage rolls back the order. If a response is interrupted, keep the ticket open and select **Retry same order**. The same receipt ID prevents duplicate deductions. If the page was closed, check the location’s audit log before entering the order again.

Choose **New order** for the next customer. Each successful POS sale already counts toward dashboard totals and stock deductions. Enter only additional sales in the end-of-day log.

## Dashboard insights

With **Lightweight POS** enabled, owners can open **Dashboard** and select a location and date range.

- **Total sales** includes both POS orders and manual closes. **POS orders** counts each register receipt once. **Average POS order** divides POS sales by that count. A free order counts toward the average. Both figures compare with the preceding period of the same length.
- **Orders by hour** groups receipts by the hour they were recorded in the business timezone. Drag across the bars or use the arrow keys to check individual hours.
- **Payment methods** shows each method’s share of the order count and the value of those sales. A mixed payment counts as one order under Mixed.
- **Today’s POS orders** shows the latest eight receipts for the selected location, including when the report covers earlier dates. The short receipt ID matches the register confirmation. While the dashboard is visible, it checks every 20 seconds and refreshes when the order count or business day changes.

This dashboard uses the existing sales ledger and owner permissions. It needs no additional database migration or Realtime configuration.

## Local checks

Run `npm run test:pos` for ticket calculations, customization, dashboard comparisons, hourly totals, payment shares and feed ordering. Run `tests/pos-checkout.sql` as the database administrator against a fresh local database with all migrations applied. The SQL test exercises assigned staff, owner history, disabled POS, stale prices, duplicate retries, recipe deductions and rollback on shortages. It rolls back its test data.
