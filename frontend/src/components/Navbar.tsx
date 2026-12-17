"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  getCustomerMe,
  getOwnerMe,
  logoutCustomer,
  ownerLogout,
} from "@/lib/api";
import type { CustomerProfile, OwnerProfile } from "@/types";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const headerRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  const [isWide, setIsWide] = useState(true);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [owner, setOwner] = useState<OwnerProfile | null>(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getCustomerMe(), getOwnerMe()]).then(
      ([custRes, ownerRes]) => {
        if (!active) return;
        setCustomer(
          custRes.status === "fulfilled" ? custRes.value.data.customer : null
        );
        setOwner(
          ownerRes.status === "fulfilled" ? ownerRes.value.data.owner : null
        );
      }
    );
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    if (!header || !inner || !menu) return;

    let lastNarrowWidth = 0;

    const syncLayout = () => {
      const currentlyWide = header.classList.contains("is-wide");
      if (!currentlyWide && header.clientWidth <= lastNarrowWidth) {
        return;
      }

      const wasOpen =
        menu.hasAttribute("popover") && menu.matches(":popover-open");
      header.classList.add("is-measuring", "is-wide");
      menu.removeAttribute("popover");

      const fitsInline = inner.scrollWidth <= inner.clientWidth + 2;

      if (fitsInline) {
        setIsWide(true);
        header.classList.add("is-wide");
        menu.removeAttribute("popover");
      } else {
        setIsWide(false);
        lastNarrowWidth = header.clientWidth;
        header.classList.remove("is-wide");
        menu.setAttribute("popover", "auto");
        if (wasOpen && typeof menu.showPopover === "function") {
          try {
            menu.showPopover();
          } catch {
            // ignore
          }
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove("is-measuring");
      });
    };

    const observer = new ResizeObserver(syncLayout);
    observer.observe(header);
    observer.observe(menu);
    syncLayout();

    return () => observer.disconnect();
  }, [customer, owner]);

  const closePopoverIfNarrow = () => {
    const menu = menuRef.current;
    if (menu && !isWide && typeof menu.hidePopover === "function") {
      try {
        menu.hidePopover();
      } catch {
        // ignore
      }
    }
  };

  const handleCustomerLogout = async () => {
    closePopoverIfNarrow();
    await logoutCustomer().catch(() => {});
    setCustomer(null);
    router.push("/");
  };

  const handleOwnerLogout = async () => {
    closePopoverIfNarrow();
    await ownerLogout().catch(() => {});
    setOwner(null);
    router.push("/owner/login");
  };

  const linkClass = (href: string, exact = false) => {
    const active = exact ? pathname === href : pathname.startsWith(href);
    return `flex sm:inline-flex min-h-11 items-center rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
      active
        ? "bg-blue-50 text-blue-900 font-semibold border-l-4 sm:border-l-0 sm:border-b-2 border-blue-800"
        : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"
    }`;
  };

  return (
    <header
      ref={headerRef}
      className="site-header is-wide sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur"
    >
      <div
        ref={innerRef}
        className="header-inner mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3"
      >
        <Link
          href="/"
          className="flex items-center gap-2.5 text-slate-900 hover:opacity-90 whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-900 text-sm font-bold text-white"
          >
            JSK
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight">
              Jan Seva Kendra
            </span>
            <span className="text-[11px] font-medium text-slate-500">
              Citizen Services Portal
            </span>
          </span>
        </Link>

        <nav className="site-nav" aria-label="Primary">
          <button
            className="menu-button inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            type="button"
            {...({
              popovertarget: "site-menu",
              popovertargetaction: "toggle",
            } as Record<string, string>)}
            aria-controls="site-menu"
          >
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
            <span>Menu</span>
          </button>

          <ul
            ref={menuRef}
            id="site-menu"
            className="site-menu space-y-1 sm:space-y-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl"
          >
            <li>
              <Link
                href="/"
                aria-current={pathname === "/" ? "page" : undefined}
                onClick={closePopoverIfNarrow}
                className={linkClass("/", true)}
              >
                All Services
              </Link>
            </li>

            <li>
              <Link
                href="/dashboard"
                aria-current={
                  pathname === "/dashboard" || pathname.startsWith("/requests/")
                    ? "page"
                    : undefined
                }
                onClick={closePopoverIfNarrow}
                className={linkClass("/dashboard")}
              >
                My Applications
              </Link>
            </li>

            <li>
              <Link
                href="/whatsapp-bot"
                aria-current={pathname === "/whatsapp-bot" ? "page" : undefined}
                onClick={closePopoverIfNarrow}
                className={linkClass("/whatsapp-bot", true)}
              >
                WhatsApp Bot
              </Link>
            </li>

            {customer ? (
              <li className="flex flex-wrap items-center gap-2 py-1 sm:py-0 sm:pl-1">
                <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 border border-emerald-200 whitespace-nowrap">
                  ✓ {customer.fullName}
                </span>
                <button
                  type="button"
                  onClick={handleCustomerLogout}
                  className="min-h-10 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  Logout
                </button>
              </li>
            ) : (
              <li>
                <Link
                  href="/login"
                  aria-current={pathname === "/login" ? "page" : undefined}
                  onClick={closePopoverIfNarrow}
                  className="flex sm:inline-flex min-h-11 items-center rounded-xl bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-950 whitespace-nowrap"
                >
                  Phone Login (OTP)
                </Link>
              </li>
            )}

            <li className="border-t pt-2 sm:border-t-0 sm:border-l sm:pt-0 border-slate-200 sm:pl-2">
              {owner ? (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <Link
                    href="/owner/dashboard"
                    aria-current={
                      pathname === "/owner/dashboard" ||
                      pathname.startsWith("/owner/requests/")
                        ? "page"
                        : undefined
                    }
                    onClick={closePopoverIfNarrow}
                    className={linkClass("/owner/dashboard")}
                  >
                    Cafe Queue
                  </Link>
                  <Link
                    href="/owner/walk-in"
                    aria-current={
                      pathname === "/owner/walk-in" ? "page" : undefined
                    }
                    onClick={closePopoverIfNarrow}
                    className={linkClass("/owner/walk-in", true)}
                  >
                    Walk-In
                  </Link>
                  <Link
                    href="/owner/services"
                    aria-current={
                      pathname.startsWith("/owner/services")
                        ? "page"
                        : undefined
                    }
                    onClick={closePopoverIfNarrow}
                    className={linkClass("/owner/services")}
                  >
                    Manage Services
                  </Link>
                  <button
                    type="button"
                    onClick={handleOwnerLogout}
                    className="min-h-10 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    Operator Out
                  </button>
                </div>
              ) : (
                <Link
                  href="/owner/login"
                  aria-current={pathname === "/owner/login" ? "page" : undefined}
                  onClick={closePopoverIfNarrow}
                  className="flex sm:inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                >
                  Operator Login
                </Link>
              )}
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
