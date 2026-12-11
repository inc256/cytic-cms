import { Link, useRouterState } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronRight, ChevronsUpDown, LogOut } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { toast } from "sonner";
import { canAccessPath } from "@/lib/cms-access";
import { NAV } from "./nav";
import { useAuth } from "@/components/auth/auth-context";

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const normalizedPath = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const { setOpenMobile } = useSidebar();
  const { state, signOut } = useAuth();
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const role = state.status === "signed-in" ? state.role : null;
  const close = () => setOpenMobile(false);
  const visibleNav = useMemo(() => {
    if (!role) return [];
    return NAV.flatMap((group) => {
      if (group.to) return canAccessPath(role, group.to) ? [group] : [];

      const sections = (group.sections ?? [])
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              canAccessPath(role, item.to) && (!item.visibleTo || item.visibleTo.includes(role)),
          ),
        }))
        .filter((section) => section.items.length > 0);

      return sections.length > 0 ? [{ ...group, sections }] : [];
    });
  }, [role]);
  if (state.status !== "signed-in") return null;

  const { user } = state;
  const displayName =
    typeof user.user_metadata.full_name === "string"
      ? user.user_metadata.full_name
      : (user.email?.split("@")[0] ?? "CMS user");
  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-white/15">
        <div className="flex items-center gap-2.5 px-1 py-1.5">
          <img src="/Logo_512p.png" alt="CYTIC CMS" className="size-8 shrink-0 object-contain" />
          <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <div className="font-display text-sm font-semibold tracking-tight text-sidebar-foreground">
              CYTIC <span className="font-normal text-sidebar-foreground/70">CMS</span>
            </div>
            <div className="truncate text-[11px] text-sidebar-foreground/70">
              Namielus Group workspace
            </div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {visibleNav.map((g) => {
              const Icon = g.icon;
              if (g.to) {
                return (
                  <SidebarMenuItem key={g.title}>
                    <SidebarMenuButton asChild isActive={normalizedPath === g.to} tooltip={g.title}>
                      <Link to={g.to} onClick={close}>
                        <Icon />
                        <span>{g.title}</span>
                        {g.num && (
                          <span className="ml-auto text-[10px] tabular-nums text-sidebar-foreground/70">
                            {g.num}
                          </span>
                        )}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              }
              const sections = g.sections ?? [];
              const active = sections.some((s) => s.items.some((i) => i.to === normalizedPath));
              return (
                <Collapsible
                  key={g.title}
                  open={expandedGroups[g.title] ?? false}
                  onOpenChange={(open) =>
                    setExpandedGroups((current) => ({ ...current, [g.title]: open }))
                  }
                  className="group/collapsible"
                  asChild
                >
                  <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                      <SidebarMenuButton
                        tooltip={g.title}
                        className={
                          active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : ""
                        }
                      >
                        <Icon />
                        <span>{g.title}</span>
                        <span className="ml-auto text-[10px] tabular-nums text-sidebar-foreground/70">
                          {g.num}
                        </span>
                        <ChevronRight className="transition-transform group-data-[state=open]/collapsible:rotate-90" />
                      </SidebarMenuButton>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {sections.map((s, si) => (
                          <div key={si} className={si > 0 ? "mt-2" : ""}>
                            {s.label && (
                              <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/80">
                                {s.label}
                              </div>
                            )}
                            {s.items.map((i) => (
                              <SidebarMenuSubItem key={i.to}>
                                <SidebarMenuSubButton
                                  asChild
                                  isActive={normalizedPath === i.to}
                                  className="data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground"
                                >
                                  <Link to={i.to} onClick={close}>
                                    {i.title}
                                  </Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            ))}
                          </div>
                        ))}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </SidebarMenuItem>
                </Collapsible>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-white/15">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" tooltip="Account">
              <Avatar className="size-8 rounded-md">
                <AvatarFallback className="rounded-md bg-sidebar-accent text-xs font-medium text-sidebar-accent-foreground">
                  {initials || "U"}
                </AvatarFallback>
              </Avatar>
              <div className="grid text-left text-xs leading-tight">
                <span className="font-medium text-sidebar-foreground">{displayName}</span>
                <span className="text-sidebar-foreground/70">{role}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              {user.email}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                const error = await signOut();
                if (error) toast.error(`Could not sign out: ${error}`);
              }}
            >
              <LogOut className="size-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
