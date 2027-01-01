"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Boxes,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  CookingPot,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  ShoppingBag,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { signOut } from "@/app/(auth)/login/actions";
import { BusinessMark } from "./business-mark";
import type { BusinessLogo } from "@/lib/business-logo";
import { SidebarEditor } from "./sidebar-editor";
import { orderedLinks, readOrder } from "@/lib/sidebar-order";
import styles from "./sidebar.module.css";
import { Appearance } from "./appearance";
import { isAvailable } from "@/modules/registry";
import type { UserRole } from "@/types/database";
import type { ModuleFlags } from "@/types/modules";

interface AppShellProps {
  initiallyMinimized: boolean;
  businessName: string;
  logo: BusinessLogo;
  canTransfer: boolean;
  userId: string;
  userName: string;
  role: UserRole;
  modules: ModuleFlags;
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof Boxes;
  show: boolean;
}

export function AppShell({
  initiallyMinimized,
  businessName,
  logo,
  canTransfer,
  userId,
  userName,
  role,
  modules,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const orderKey = "stocklist.sidebar." + userId;
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    try {
      setOrder(readOrder(localStorage.getItem(orderKey)));
    } catch {
      setOrder([]);
    }
  }, [orderKey]);

  const [minimized, setMinimized] = useState(initiallyMinimized);
  const [hovered, setHovered] = useState(false);
  const toggleLabel = minimized ? "Pin sidebar open" : "Minimize sidebar";

  function toggleSidebar() {
    setMinimized(!minimized);
    setHovered(false);
    document.cookie = `stocklist-sidebar=${minimized ? "open" : "mini"}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }

  const isOwner = role === "owner";

  if (pathname === "/pos" && modules.pos) {
    return (
      <main className="safe-top min-h-dvh bg-canvas text-ink">
        <header className="flex items-center justify-between gap-4 border-b border-border bg-surface px-4 py-1">
          <Link prefetch={false} href="/inventory" className="inline-flex min-h-11 shrink-0 items-center font-medium text-accent">
            <ArrowLeft size={18} className="mr-2" aria-hidden /> Exit POS
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <BusinessMark logo={logo} businessName={businessName} size={28} />
            <p className="truncate text-sm text-ink-muted">{businessName} <span className="mx-2 text-border-strong" aria-hidden>/</span> {userName}</p>
          </div>
        </header>
        {children}
      </main>
    );
  }

  const navItems: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      shortLabel: "Home",
      icon: LayoutDashboard,
      show: isOwner,
    },
    {
      href: "/pos",
      label: "POS",
      shortLabel: "POS",
      icon: ShoppingBag,
      show: modules.pos && isAvailable("pos"),
    },
    {
      href: "/inventory",
      label: "Inventory",
      shortLabel: "Stock",
      icon: Boxes,
      show: true,
    },
    {
      href: "/inventory/counts",
      label: "Stock counts",
      shortLabel: "Counts",
      icon: ClipboardCheck,
      show: true,
    },
    {
      href: "/inventory/transfers",
      label: "Transfers",
      shortLabel: "Move",
      icon: ArrowLeftRight,
      show: modules.transfers && canTransfer,
    },
    {
      href: "/inventory/waste",
      label: "Waste",
      shortLabel: "Waste",
      icon: Trash2,
      show: modules.waste,
    },
    {
      href: "/inventory/expiring",
      label: "Expiration",
      shortLabel: "Expiry",
      icon: CalendarClock,
      show: modules.expiration,
    },
    {
      href: "/recipes",
      label: "Recipes",
      shortLabel: "Recipes",
      icon: BookOpen,
      show: isOwner && modules.recipes && isAvailable("recipes"),
    },
    {
      href: "/recipes/prep-batches",
      label: "Prep batches",
      shortLabel: "Prep",
      icon: CookingPot,
      show: modules.recipes && modules.prep_batches && isAvailable("prep_batches"),
    },
    {
      href: "/inventory/costing",
      label: "Cost and margin",
      shortLabel: "Costs",
      icon: Calculator,
      show: isOwner && modules.cost_margin && isAvailable("cost_margin"),
    },
    {
      href: "/sales/eod-log",
      label: "Sales log",
      shortLabel: "Sales",
      icon: TrendingUp,
      show: modules.eod_sales_log && isAvailable("eod_sales_log"),
    },
    {
      href: "/expenses",
      label: "Expenses",
      shortLabel: "Bills",
      icon: Receipt,
      show: isOwner && modules.expenses && isAvailable("expenses"),
    },
    {
      href: "/audit-logs",
      label: "Audit log",
      shortLabel: "Logs",
      icon: ClipboardList,
      show: true,
    },
    {
      href: "/settings",
      label: "Settings",
      shortLabel: "Settings",
      icon: Settings,
      show: isOwner,
    },
  ].filter((item) => item.show);

  const sidebarItems = orderedLinks(navItems, order);

  // Mobile sticky bottom bar caps at 5 thumb-reachable primary destinations.
  // Counts, expiration, recipes and pricing are linked from Inventory on mobile.
  const mobileNavItems = navItems.filter((item) =>
    !(modules.pos && item.href === "/sales/eod-log") &&
    item.href !== "/inventory/expiring" && item.href !== "/inventory/counts" && item.href !== "/inventory/costing" &&
    !item.href.startsWith("/recipes") && item.href !== "/settings"
  ).slice(0, 5);
  const mobileActions = navItems.filter(item => !mobileNavItems.includes(item));

  function isActive(href: string): boolean {
    if (href === "/recipes") return pathname === href;
    if (href === "/inventory") {
      return (
        pathname === "/inventory" ||
        (pathname.startsWith("/inventory/") &&
          !pathname.startsWith("/inventory/transfers") &&
          !pathname.startsWith("/inventory/expiring") &&
          !pathname.startsWith("/inventory/counts") &&
          !pathname.startsWith("/inventory/costing") &&
          !pathname.startsWith("/inventory/waste"))
      );
    }
    if (href === "/settings") {
      return pathname.startsWith("/settings");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-dvh bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className={styles.sidebar} data-minimized={minimized}>
        <div
          className={styles.panel}
          data-hovered={hovered}
          onPointerEnter={(event) => { if (minimized && event.pointerType === "mouse") setHovered(true); }}
          onPointerLeave={() => setHovered(false)}
        >
          <div className="flex items-center gap-2 border-b border-border p-3">
            <span className="grid size-11 shrink-0 place-items-center">
              <BusinessMark logo={logo} businessName={businessName} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[15px] font-semibold leading-tight text-ink [overflow-wrap:anywhere]" title={businessName}>{businessName}</p>
              <p className="mt-0.5 text-[12px] font-medium text-ink-muted">{isOwner ? "Owner" : "Staff"} account</p>
            </div>
            <button
              type="button"
              title={toggleLabel}
              aria-label={toggleLabel}
              onClick={toggleSidebar}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-[6px] text-ink-muted hover:bg-mist hover:text-ink"
            >
              {minimized ? <PanelLeftOpen size={19} aria-hidden /> : <PanelLeftClose size={19} aria-hidden />}
            </button>
          </div>

          <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto p-3">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  prefetch={false}
                  key={item.href}
                  aria-current={active ? "page" : undefined}
                  href={item.href}
                  className={`flex min-h-[40px] items-center gap-2.5 rounded-[6px] px-3 text-[14px] font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active
                      ? "bg-accent-soft text-accent"
                      : "text-ink-muted hover:bg-mist hover:text-ink"
                  }`}
                >
                  <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={active ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-border p-3">
            <div className="mb-2 px-2">
              <p className="truncate text-[13px] font-medium text-ink">{userName}</p>
            </div>
            <SidebarEditor items={sidebarItems} defaults={navItems} orderKey={orderKey}
              order={order} onSave={setOrder} />
            <Appearance />
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[6px] px-3 text-[14px] font-medium text-ink-muted transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist hover:text-ink disabled:opacity-50"
            >
              <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{signingOut ? "Signing out" : "Sign out"}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="safe-top sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface px-4 py-2.5 lg:hidden">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-ink">{businessName}</p>
            <p className="truncate text-[12px] font-medium text-ink-muted">
              {userName} ({isOwner ? "Owner" : "Staff"})
            </p>
          </div>
          <div className="ml-auto mr-2 flex shrink-0">
            <Appearance compact />
            {mobileActions.length > 0 && <>
              <button type="button" aria-label="More navigation" popoverTarget="more-links"
                className="grid size-11 place-items-center rounded-md hover:bg-mist">
                <Menu size={20} aria-hidden />
              </button>
              <nav id="more-links" popover="auto" aria-label="More navigation"
                className="fixed inset-auto right-4 top-[calc(4rem+env(safe-area-inset-top))] m-0 max-h-[70dvh] w-56 overflow-y-auto rounded-xl border border-border-strong bg-surface-raised p-2 text-ink">
                {mobileActions.map(({ href, label, icon: Icon }) => (
                  <Link prefetch={false} key={href} href={href} aria-current={isActive(href) ? "page" : undefined}
                    onClick={event => event.currentTarget.closest("nav")?.hidePopover()}
                    className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-mist aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent">
                    <Icon size={18} aria-hidden />{label}
                  </Link>
                ))}
              </nav>
            </>}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            aria-label="Sign out"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-border text-ink-muted transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist hover:text-ink disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>

        <main className="flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">
          <div className="workspace mx-auto max-w-6xl">{children}</div>
        </main>

        {/* Mobile sticky bottom navigation (max 5 items, 44px+ targets) */}
        <nav
          aria-label="Mobile navigation"
          className="safe-bottom fixed inset-x-0 bottom-0 z-20 flex items-stretch border-t border-border bg-surface lg:hidden"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href) ||
              (item.href === "/inventory" && (pathname.startsWith("/recipes") ||
                ["/inventory/expiring", "/inventory/counts", "/inventory/costing"].includes(pathname)));
            return (
              <Link
                prefetch={false}
                key={item.href}
                aria-current={active ? "page" : undefined}
                href={item.href}
                className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[12px] font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  active ? "text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                <Icon
                  className="h-5 w-5 shrink-0"
                  strokeWidth={active ? 2 : 1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{item.shortLabel}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
