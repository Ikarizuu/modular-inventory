# Design rules

These rules govern every screen, component, chart, and piece of interface copy in this project. They apply to both Owner and Staff views across mobile, tablet, and desktop.

## 1. Design direction

This tool runs in sunlit counters, dim backrooms, busy kitchens, cheap Android phones, and laptops at closing time. The visual identity is a **daylight ledger**: high contrast, flat structure, aligned numbers, and zero decoration that slows down a task.

- Keep branding neutral so any business (food, cafe, retail, or custom) can adopt the open-source codebase as its own.
- Use structure to convey meaning. Borders, spacing, and background tone shifts organize data; shadows do not.
- Spend boldness in one place per screen: the headline profit number on the Owner dashboard, the active order total on POS, or the primary task button on a Staff form. Keep surrounding chrome quiet.

## 2. Color tokens (OKLCH and dark mode depth)

Define all color tokens in `oklch()` inside CSS custom properties for perceptually uniform contrast and smooth tinting. Do not introduce ad-hoc hex colors in components.

| Token | Light mode (OKLCH) | Dark mode (OKLCH) | Role |
|---|---|---|---|
| `--canvas` | `oklch(0.976 0.004 155)` | `oklch(0.165 0.008 165)` | Page background behind active panels. |
| `--surface` | `oklch(1 0 0)` | `oklch(0.21 0.01 165)` | Base panels, forms, tables, sheets, and cards. |
| `--surface-raised` | `oklch(1 0 0)` | `oklch(0.25 0.012 165)` | Modals, popovers, drawers, and active rows. |
| `--mist` | `oklch(0.953 0.006 160)` | `oklch(0.28 0.012 165)` | Zebra rows, selected items, and secondary pills. |
| `--border` | `oklch(0.24 0.015 165 / 0.12)` | `oklch(1 0 0 / 0.10)` | Alpha hairline `1px` borders and table rules. |
| `--border-strong` | `oklch(0.24 0.015 165 / 0.22)` | `oklch(1 0 0 / 0.18)` | Focused inputs, active dividers, and sticky edges. |
| `--ink` | `oklch(0.24 0.015 165)` | `oklch(0.95 0.005 160)` | Primary text, headings, and high-emphasis controls. |
| `--ink-muted` | `oklch(0.47 0.016 165)` | `oklch(0.72 0.012 160)` | Secondary text, column headers, and timestamps (`>= 4.5:1`). |
| `--accent` | `oklch(0.46 0.095 163)` | `oklch(0.68 0.11 163)` | Primary buttons, active nav, positive profit, and stock-in. |
| `--accent-soft` | `oklch(0.46 0.095 163 / 0.12)` | `oklch(0.68 0.11 163 / 0.16)` | Active nav tint and positive status badges. |
| `--warn` | `oklch(0.56 0.13 65)` | `oklch(0.76 0.12 70)` | Low stock, expiring soon, missing cost, and sync conflicts. |
| `--warn-soft` | `oklch(0.56 0.13 65 / 0.12)` | `oklch(0.76 0.12 70 / 0.16)` | Background tint for warning banners and badges. |
| `--danger` | `oklch(0.51 0.16 28)` | `oklch(0.70 0.15 28)` | Waste loss, overdue bills, negative profit, and delete actions. |
| `--danger-soft` | `oklch(0.51 0.16 28 / 0.11)` | `oklch(0.70 0.15 28 / 0.16)` | Background tint for error alerts and overdue badges. |

### Color, border, gradient, and depth rules

- **Alpha borders over solid grays.** Use transparent `--border` and `--border-strong` tokens so dividers adapt naturally over white, mist, tinted, and dark surfaces without muddy seams.
- **Dark mode depth through elevation.** Never rely on black drop shadows in dark mode. Step background lightness up from `--canvas` to `--surface` to `--surface-raised` and pair each step with a crisp low-alpha white border (`oklch(1 0 0 / 0.10)`). Keep dark mode free of pure `#000000` and neon accents.
- **OKLCH gradients.** When using a tonal gradient (primary button sheen, sync progress bar, chart area fill, or subtle header fade), interpolate in `oklch` (`linear-gradient(in oklch, ...)`) so midpoints stay clean instead of turning gray. Keep gradients subtle and functional, never loud decorative washes.
- **Multiply blending.** On light surfaces, apply `mix-blend-mode: multiply` to white-background product/receipt thumbnails, subtle tinted stamps, and overlays so white edges disappear cleanly into `--surface` or `--mist`. Disable `multiply` in dark mode (use normal alpha or `screen`).
- **Color is never the only signal.** Pair every semantic color with a plain label or icon (`Low stock`, `Overdue`, `Loss`, `Synced`).

## 3. Typography

Use one deliberate typeface: **IBM Plex Sans** (loaded once via `next/font/google`, weights `400`, `500`, `600`, `700`). Do not mix a second display font or use monospace for small data labels.

- Apply `font-variant-numeric: tabular-nums` to all money values, quantities, percentages, dates in tables, KPI numbers, **clocks, and live timers** so digits keep a fixed width and never shift as time or counts update.
- Keep prose line length under 75 characters.
- Use **sentence case** for headings, navigation labels, table headers, buttons, and badges. Avoid ALL-CAPS labels.
- Use **type scale** consistently (never use thin/light font weights `100`–`300`, and never render text smaller than `12px`):
  - Page title: `24px` (`1.5rem`), weight `600`, tight tracking (`-0.02em`)
  - Section heading: `16px` (`1rem`), weight `600`
  - KPI headline figure: `28px` to `32px`, weight `600`, tabular nums
  - Body text and table cells: `14px` (`0.875rem`), weight `400`, line-height `1.5`
  - Dense metadata, labels, and table headers: `12px` to `13px`, weight `500`, color `--ink-muted` (`>= 4.5:1` contrast)
- Keep small text clearly legible on sunlit phones and dim backrooms: pair small sizes (`12px`–`13px`) with medium weight (`500`), never `400` faint gray or thin strokes.
- Never highlight a single word inside a headline with a different color or italic weight.

## 4. Layout, spacing, and hierarchy

Use a `4px` spacing grid (`4, 8, 12, 16, 24, 32, 48px`).

- **Flat structure over floating cards.** Group sections with `--surface` bounded by `1px solid var(--border)` or separated directly on `--canvas` with hairline dividers. Do not drop identical soft shadows under every block.
- **Concentric radius.** Nested rounded elements must share the same center of curvature: `innerRadius = max(0, outerRadius - padding)`. Example: a panel with `12px` radius and `4px` padding holds inner buttons/tabs with `8px` radius; a modal with `16px` radius and `8px` padding holds inner inputs with `8px` radius. Status pills stay `9999px`.
- **Alignment:** Left-align text, labels, and names. Right-align numbers, quantities, costs, and percentages in tables and summaries.
- **Numbered markers** (`1, 2, 3`) appear only in real sequences such as the First-Run Setup Wizard. Do not number unrelated sections.
- **Dynamic viewports.** Use `dvh` (`min-h-dvh`, `h-dvh`) instead of `100vh` so mobile browser chrome never cuts off sticky footers, POS order bars, or modals. Add `env(safe-area-inset-bottom)` and `env(safe-area-inset-top)` padding to fixed bars for notched phones and standalone PWAs.
- **Masked edges.** Apply subtle `mask-image: linear-gradient(...)` fades on horizontally scrolling chip bars, date filter strips, and overflowing tables so scrollable overflow is visibly signaled without harsh clipped text.

### Responsive breakpoints

- **Mobile (`< 768px`, primary target for Staff and carts):**
  - Sticky bottom navigation bar with at most 5 items tailored to role and enabled modules.
  - Single-column forms and full-width primary action buttons at the thumb zone.
  - Convert wide tables into stacked compact rows showing item name, location, primary quantity, and status badge.
  - Minimum tap target is `44px x 44px` on all buttons, row actions, inputs, and switches.
- **Tablet (`768px - 1023px`):** Two-column dashboard grid and spacious POS button grid.
- **Desktop (`>= 1024px`, primary target for Owner review):** Fixed left sidebar (`232px` wide) plus a single sticky context bar holding date range and location filters.

## 5. Role-aware views

- **Staff shell:** Shows only operational routes (`Inventory`, `Counts`, `Transfers`, `Waste`, `Sales Log` or `POS`, and operational `Audit Log`). Hide every cost, margin, revenue, expense, settings, and sync control. Staff must never see locked or grayed-out owner links.
- **Owner shell:** Adds `Dashboard`, `Recipes`, `Expenses`, full `Audit Log`, and `Settings`.
- **Modular visibility:** Every navigation link, dashboard panel, and table column checks the active module flags in `business_settings`. Turned-off modules disappear cleanly instead of showing dead empty screens.

## 6. Screen-specific standards

### Owner Profit and Sales Dashboard

1. Sticky filter bar at top: date range (`Today`, `7 days`, `30 days`, `Custom`) and location selector (`All locations` or a specific branch).
2. Top KPI strip on a single bordered band divided by vertical hairline rules: Sales, Orders and AOV (if POS is on), COGS, Waste cost (if on), Expenses (if on), Gross profit, Net profit (if Expenses is on), and Margin %. Each KPI shows a plain comparison delta vs. the previous period.
3. Revenue vs. Profit trend chart directly below the KPI strip.
4. Conditional bands rendered only when their module has data or is enabled:
   - **Location comparison** (when more than one location exists)
   - **POS insights** (peak hours and payment split when POS is on)
   - **Utilities and operating expenses** (Electricity, Water, Gas/LPG, Fuel, Internet, Rent, Wages, Others; month-over-month spike flag, % of sales, per-location vs. shared split, and due-date status)
   - **Item and menu performance** (top sellers, highest profit, lowest margin, and an amber banner listing any sold item missing a cost or recipe)
   - **Stock health** (low stock, expiring soon, top waste sources, total inventory value)
   - **Activity and sync snapshot** (latest counts/actions and last Google Sheets sync result)

### Optional POS screen

- Maximize tap speed and minimize reading. Hide the main sidebar during active ordering so the screen stays focused.
- Display large menu tiles (`min-height: 88px`) with name and price only.
- Keep the active order ticket and running total permanently visible (side column on tablet/desktop, sticky expandable footer bar on mobile).
- Provide a one-tap payment selector and automatic cash change calculator.

### Audit log (dual-tier)

- **Staff view:** Compact timeline rows with actor name, action, item/quantity, location, time, and note. Zero currency amounts, before/after settings diffs, or owner configuration entries.
- **Owner view:** Filterable table (user, location, action type, module, date range) with expandable before/after diffs, money impact column, action source tag (`POS`, `Manual log`, `Sheets sync`, `System`), and export button.

### Google Sheets sync

- Never hide or silently overwrite conflicts. Display pulled changes in a clear diff table (`Field`, `App value`, `Sheet value`, `Action`) with row-level validation errors before the user clicks `Apply changes`.
- Visually distinguish editable two-way tabs from read-only stock and ledger tabs.

## 7. Charts and data display

- Keep charts simple: line or bar for trends, horizontal bars for category comparisons (utilities, waste, top items). Avoid 3D charts, decorative donut shadows, and cluttered dual axes.
- Limit any single chart to 5 series. Direct-label small bar charts when values fit cleanly.
- Format all currency with the business's configured currency code and locale via `src/lib/utils/currency.ts`.
- Format quantities with unit labels (`1.5 kg`, `200 mL`, `4 pcs`) and respect precision rules (no trailing `.000000`).
- Show an explicit amber notice whenever profit calculations exclude items with missing costs or recipes.

## 8. Interface copy and terminology

- Use plain business words, not database or developer jargon. Say `Stock count`, not `Inventory reconciliation ledger`. Say `Google Sheets sync`, not `OAuth webhook pipeline`.
- Use one consistent verb across a whole flow:
  - Button: `Log waste` -> Toast: `Waste logged` -> Audit log: `Waste logged`
  - Button: `Save count` -> Toast: `Count saved` -> Audit log: `Count saved`
  - Button: `Sync now` -> Toast: `Sync complete` -> Audit log: `Sheets synced`
- Avoid arrows (`->`) inside button labels, middle dots (`A · B · C`) in metadata strings, and decorative emojis in UI chrome.
- Write helpful empty states that name the next action (`No expenses logged this month. Add electricity, rent, or fuel to calculate net profit.`).
- Write direct error messages that explain what happened and how to fix it. Never apologize vaguely.

## 9. Icons, motion, loading, and perceived performance

### Icons
- **Matched icon weight.** Stick to one icon family (such as `lucide-react`) and match stroke width to the adjacent font weight: `1.5` beside `400` regular text, `1.75` beside `500` medium, and `2` beside `600` semibold. Size icons proportionally to line height (`16px` inline with `14px` text, `20px` in nav buttons).
- **Blurred icon swaps.** When an icon changes state in response to a tap (copy -> check, sync -> done, password eye toggle, expand chevron), animate opacity, subtle scale (`0.85 -> 1`), and `filter: blur(2px) -> blur(0px)` over `150ms` to `180ms` instead of hard-swapping. Disable blur/scale under `prefers-reduced-motion: reduce`.

### Loading and stability
- **Skeleton loaders.** For initial data fetches (dashboard KPIs, inventory lists, audit logs, expense tables), render shape-matched skeleton placeholders matching the exact height and column widths of the final content rather than a centered page spinner. Respect `prefers-reduced-motion` by keeping skeletons static instead of pulsing.
- **Layout stability (CLS < 0.1).** Reserve explicit dimensions (`aspect-ratio`, `min-height`, or fixed column widths) for charts, thumbnails, badges, and async banners. Use `scrollbar-gutter: stable` on primary scroll containers and `tabular-nums` on live totals, clocks, and timers so numbers, buttons, and rows never jump or shift width mid-tap.
- **Labor illusion (scoped strictly to real multi-step jobs).** For heavyweight operations (`Sync now` with Google Sheets, bulk import validation, recipe cost recalculation, or initial setup workspace creation), display explicit sequential progress steps (*"Reading sheet rows"*, *"Checking conflicts"*, *"Applying changes"*) with a brief readable beat (`~400ms` minimum per step when a call finishes instantly) so owners trust the check actually completed. Never add artificial delay to fast everyday actions such as POS ordering, counting, or logging waste.

### Accessibility and motion
- Maintain WCAG AA contrast (`>= 4.5:1` for text, `>= 3:1` for icons, focus rings, and chart elements) in both light and dark modes.
- Render visible keyboard focus indicators (`2px solid var(--accent)` with `2px` offset) on every interactive element.
- Associate every form input with a visible `<label>` and inline error text.
- Respect `prefers-reduced-motion: reduce` across all transitions, blurred icon swaps, and skeletons.
- Keep animations smooth and stutter-free: animate only GPU-composited properties (`transform`, `opacity`, and brief `filter` blur on icon swaps) with crisp easing (`cubic-bezier(0.22, 1, 0.36, 1)`). Do not animate layout properties (`width`, `height`, `top`, `left`, `margin`).
- Use motion only to confirm user actions (opening drawers, expanding diffs, toggling switches, toast notifications) at `150ms` to `220ms`. Do not stagger fade-in animations on page load or lift every card on hover.

## 10. Pre-ship checklist

- Every screen works at `375px` mobile width with zero horizontal page overflow and uses `dvh` plus safe-area insets on sticky bars.
- All interactive controls on mobile meet the `44px x 44px` tap target floor.
- Colors, alpha borders, and gradients use OKLCH tokens; dark mode uses surface lightness elevation instead of drop shadows.
- Nested rounded elements follow concentric radius math (`inner = max(0, outer - padding)`).
- Scrollable chip bars and overflowing tables apply masked edge fades.
- Light-mode white-background thumbnails/overlays use `mix-blend-mode: multiply` (disabled in dark mode).
- Icons use matched stroke weights and blurred stateful swaps.
- Async screens use shape-matched skeleton loaders with zero layout shift (`CLS < 0.1`), and multi-step jobs show clear step progress.
- Staff accounts cannot see any cost, revenue, profit, expense, or owner-only UI element.
- Turning a module off cleanly removes its nav links, dashboard sections, and related buttons.
- No thin or tiny text: minimum `12px`, no font weights below `400`, and `12px`–`13px` labels use weight `500` with `>= 4.5:1` contrast.
- Animations are smooth (composited `transform`/`opacity` only, no layout thrashing) and honor `prefers-reduced-motion`.
- All currency and quantity columns use `tabular-nums` and align right.
- Missing-cost items show a clear warning instead of silently displaying inflated profit.
