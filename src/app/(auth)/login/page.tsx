import type { Metadata } from "next";
import { Layers } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { Appearance } from "@/components/layout/appearance";
import { defaultHomeForRole, getCurrentAccessContext } from "@/lib/auth/roles";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sign in",
};

interface LoginPageProps {
  searchParams: Promise<{
    error?: string;
    next?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const configured = isSupabaseServerConfigured();
  const params = await searchParams;

  if (configured) {
    const context = await getCurrentAccessContext();
    if (context) {
      redirect(defaultHomeForRole(context.role, context.setupCompleted));
    }
  }

  return (
    <main className="login-page flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-8 safe-top safe-bottom">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-ink-muted">
            <Link href="/" className="inline-flex items-center gap-2 font-semibold text-accent hover:underline">
              <Layers size={21} aria-hidden />
              StockList
            </Link>
            <Appearance />
          </div>
          <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            Sign in
          </h1>
          <p className="text-[14px] text-ink-muted">
            Use the account provided by your business owner.
          </p>
        </div>

        <section
          aria-label="Sign in form"
          className="rounded-[12px] border border-border bg-surface-raised p-5 sm:p-6"
        >
          <LoginForm
            configured={configured}
            initialError={params.error ?? (!configured ? "not_configured" : undefined)}
            nextPath={params.next}
          />
        </section>
      </div>
    </main>
  );
}
