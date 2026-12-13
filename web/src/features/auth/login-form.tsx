"use client";

import { useActionState, useState } from "react";
import type { AuthFormState } from "./actions";
import { authenticate } from "./actions";

const emptyAuthState: AuthFormState = { error: null, info: null };

export function LoginForm() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [state, action, pending] = useActionState(authenticate, emptyAuthState);

  return (
    <form action={action} className="form-stack">
      <input type="hidden" name="mode" value={mode} />
      <div className="form-grid">
        <label className="field wide">
          <span>Email</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
          />
        </label>
        <label className="field wide">
          <span>Password</span>
          <input
            type="password"
            name="password"
            autoComplete={
              mode === "signin" ? "current-password" : "new-password"
            }
            required
            minLength={6}
            placeholder={
              mode === "signin" ? "Your password" : "At least 6 characters"
            }
          />
        </label>
      </div>
      <p className="error" role="alert">
        {state?.error ?? ""}
      </p>
      {state?.info && <output className="note">{state.info}</output>}
      <div className="form-actions">
        <button
          type="button"
          className="btn quiet"
          disabled={pending}
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? "Create an account" : "Back to sign in"}
        </button>
        <button type="submit" className="btn primary right" disabled={pending}>
          {pending ? "Working…" : mode === "signin" ? "Sign in" : "Sign up"}
        </button>
      </div>
      <p className="note">
        Local development signs you in immediately; hosted projects may require
        email confirmation after sign-up. Use a disposable address for testing.
      </p>
    </form>
  );
}
