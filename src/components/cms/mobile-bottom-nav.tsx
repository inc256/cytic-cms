import { Link, useRouterState } from "@tanstack/react-router";

import { useAuth } from "@/components/auth/auth-context";
import { mobileNavForRole } from "./nav";

export function MobileBottomNav() {
  const path = useRouterState({ select: (router) => router.location.pathname });
  const { state } = useAuth();

  if (state.status !== "signed-in") return null;

  const items = mobileNavForRole(state.role);
  const normalizedPath = path.length > 1 ? path.replace(/\/+$/, "") : path;

  return (
    <nav
      aria-label="Mobile navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[420px] px-4 md:hidden"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)" }}
    >
      <div
        className="pointer-events-auto relative isolate grid h-[4.5rem] overflow-hidden rounded-full border border-white/70 bg-white/40 p-2 text-slate-800 shadow-[0_10px_34px_rgba(0,20,40,0.12),inset_0_1px_1.5px_rgba(255,255,255,0.9),inset_0_-1px_3px_rgba(0,0,0,0.02)] backdrop-blur-[28px] backdrop-saturate-[190%] before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:z-0 before:h-1/2 before:rounded-t-full before:bg-gradient-to-b before:from-white/55 before:to-transparent after:pointer-events-none after:absolute after:bottom-0 after:left-[10%] after:right-[10%] after:z-20 after:h-px after:bg-gradient-to-r after:from-transparent after:via-black/[0.02] after:to-transparent dark:border-white/10 dark:bg-[#1c1e28]/55 dark:text-slate-100 dark:shadow-[0_12px_40px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.12),inset_0_-1px_2px_rgba(0,0,0,0.35)] dark:before:from-white/[0.09] dark:after:via-white/[0.08]"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            normalizedPath === item.to ||
            (item.to !== "/" && normalizedPath.startsWith(`${item.to}/`));

          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              className={`relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-full px-1 text-[10px] font-medium tracking-[0.15px] transition-[color,background,box-shadow,transform] duration-[400ms] active:scale-[0.94] dark:active:bg-white/[0.06] ${
                active
                  ? "bg-white/70 text-blue-600 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95),inset_0_-1px_2px_rgba(0,0,0,0.03),0_3px_10px_rgba(10,88,255,0.12)] dark:bg-[rgba(90,130,255,0.16)] dark:font-semibold dark:text-[#4d9bff] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.1),inset_0_-1px_2px_rgba(0,0,0,0.15),0_3px_14px_rgba(70,120,255,0.22)]"
                  : "text-slate-700 hover:bg-white/35 hover:text-slate-900 dark:text-[#9aa4b8] dark:hover:bg-white/[0.05] dark:hover:text-[#c0c9db]"
              }`}
            >
              <Icon
                className={`size-5 shrink-0 transition-[filter,transform] ${
                  active
                    ? "dark:-translate-y-[0.5px] dark:drop-shadow-[0_1.5px_4px_rgba(77,155,255,0.4)]"
                    : ""
                }`}
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="max-w-[62px] truncate leading-[1.2]">{item.title}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
