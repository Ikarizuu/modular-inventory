"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { googleSignIn, signIn } from "@/app/(auth)/login/actions";

interface LoginFormProps {
  configured: boolean;
  initialError?: string;
  nextPath?: string;
}

const ERROR_MESSAGES: Record<string, string> = {
  not_configured:
    "Sign-in is unavailable. Ask the administrator to check the Supabase project URL and publishable key.",
  missing_code:
    "Sign-in could not finish because no verification code was returned. Try signing in again.",
  invalid_credentials: "Incorrect email or password. Check your details and try again.",
  auth_failed:
    "Sign-in failed. Check your email, password, or Google account and try again.",
  not_authorized:
    "This account does not have access yet. Ask the business owner to create your staff account, or finish owner setup first.",
  deactivated:
    "This account is deactivated. Contact the business owner if you still need access.",
};

export function LoginForm({
  configured,
  initialError,
  nextPath,
}: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ? (ERROR_MESSAGES[initialError] ?? ERROR_MESSAGES.auth_failed ?? null) : null,
  );

  const busy = submitting || googlePending;

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || busy) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await signIn(trimmedEmail, password, nextPath);
      if ("error" in result) {
        setErrorMessage(ERROR_MESSAGES[result.error] ?? "Sign-in failed.");
        return;
      }
      router.replace(result.destination);
      router.refresh();
    } catch {
      setErrorMessage(
        "Could not reach the sign-in service. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    if (!configured || busy) return;

    setGooglePending(true);
    setErrorMessage(null);

    try {
      const url = await googleSignIn(nextPath);
      if (url) {
        window.location.assign(url);
      } else {
        setErrorMessage(
          "Google sign-in could not start. Confirm Google OAuth is enabled in Supabase.",
        );
        setGooglePending(false);
      }
    } catch {
      setErrorMessage(
        "Could not start Google sign-in. Check your connection and try again.",
      );
      setGooglePending(false);
    }
  }

  return (
    <div className="space-y-5">
      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-danger/25 bg-danger-soft px-3.5 py-3 text-[13px] font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-[13px] font-medium text-ink"
          >
            Email
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            disabled={!configured || busy}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@business.com"
            className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface px-3 text-[14px] text-ink placeholder:text-ink-muted/75 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] disabled:cursor-not-allowed disabled:bg-mist disabled:text-ink-muted"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="block text-[13px] font-medium text-ink"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              disabled={!configured || busy}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter password"
              className="min-h-[44px] w-full rounded-[6px] border border-border-strong bg-surface pl-3 pr-12 text-[14px] text-ink placeholder:text-ink-muted/75 transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] disabled:cursor-not-allowed disabled:bg-mist disabled:text-ink-muted"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={!configured || busy}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-0 flex w-[44px] items-center justify-center rounded-r-[6px] text-ink-muted transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showPassword ? (
                <EyeOff key="eye-off" className="icon-swap-enter h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Eye key="eye" className="icon-swap-enter h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={!configured || busy}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] bg-accent px-4 text-[14px] font-medium text-accent-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] enabled:hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-55"
        >
          {submitting ? (
            <>
              <LoaderCircle key="loading" className="icon-swap-enter h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
              <span>Signing in</span>
            </>
          ) : (
            <span>Sign in</span>
          )}
        </button>
      </form>

      <div className="flex items-center gap-3 text-[12px] font-medium text-ink-muted">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <span>or</span>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={!configured || busy}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-border-strong bg-surface px-4 text-[14px] font-medium text-ink transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-mist disabled:cursor-not-allowed disabled:opacity-55"
      >
        {googlePending ? (
          <>
            <LoaderCircle className="icon-swap-enter h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            <span>Opening Google</span>
          </>
        ) : (
          <span>Continue with Google</span>
        )}
      </button>

      <p className="text-[12px] font-medium text-ink-muted">
        Access is invite-only. Accounts are created by the business owner.
      </p>
    </div>
  );
}
