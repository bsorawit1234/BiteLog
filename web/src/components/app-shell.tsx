"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { isValidDateKey } from "@/lib/diary/date";
import { Icon } from "./icon";

/**
 * Responsive app shell: sticky sidebar rail on desktop, glass bottom dock on
 * mobile (safe-area aware), exactly as in the approved prototype. Login and
 * proof-of-concept routes render bare.
 */

const TABS: Array<{
  href: string;
  label: string;
  icon: string;
  match: string;
  carryDate: boolean;
}> = [
  { href: "/", label: "Today", icon: "today", match: "/", carryDate: false },
  {
    href: "/diary",
    label: "Diary",
    icon: "diary",
    match: "/diary",
    carryDate: true,
  },
  {
    href: "/foods",
    label: "Foods",
    icon: "foods",
    match: "/foods",
    carryDate: true,
  },
  {
    href: "/settings",
    label: "Settings",
    icon: "settings",
    match: "/settings",
    carryDate: false,
  },
];

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link className="brand" href="/">
      <span
        className="mark"
        style={
          compact ? { width: 30, height: 30, borderRadius: 10 } : undefined
        }
      >
        <Icon name="mark" />
      </span>
      BiteLog
    </Link>
  );
}

function NavLinks() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const date = searchParams.get("date");
  const carry =
    typeof date === "string" && isValidDateKey(date) ? `?date=${date}` : "";

  return (
    <>
      {TABS.map((tab) => {
        const active = pathname === tab.match;
        const href = tab.carryDate ? `${tab.href}${carry}` : tab.href;
        return (
          <Link
            key={tab.href}
            className="nav-link"
            href={href}
            aria-current={active ? "page" : undefined}
          >
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const bare = pathname === "/login" || pathname.startsWith("/proof");

  if (bare) {
    return <>{children}</>;
  }

  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="shell">
        <aside className="rail">
          <Brand />
          <nav aria-label="Main navigation">
            <Suspense fallback={null}>
              <NavLinks />
            </Suspense>
          </nav>
        </aside>
        <main className="main" id="content" tabIndex={-1}>
          <div className="mobile-brand">
            <Brand compact />
          </div>
          {children}
        </main>
      </div>
      <nav className="dock glass" aria-label="Mobile navigation">
        <Suspense fallback={null}>
          <NavLinks />
        </Suspense>
      </nav>
    </>
  );
}
