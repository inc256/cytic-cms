import {
  LayoutDashboard,
  LineChart,
  Globe,
  Users,
  BookOpen,
  Clock3,
  ContactRound,
  CalendarDays,
  Bell,
  Settings,
  FileText,
  type LucideIcon,
} from "lucide-react";
import { canAccessPath, type CmsRole } from "@/lib/cms-access";

export type NavItem = { title: string; to: string; visibleTo?: CmsRole[] };
export type NavGroup = {
  title: string;
  icon: LucideIcon;
  to?: string;
  num?: string;
  sections?: { label?: string; items: NavItem[] }[];
};
export type MobileNavItem = { title: string; icon: LucideIcon; to: string };

export const NAV: NavGroup[] = [
  { title: "Overview", icon: LayoutDashboard, to: "/" },
  {
    title: "Business Analytics",
    num: "01",
    icon: LineChart,
    sections: [
      {
        items: [
          { title: "Business Performance", to: "/analytics/performance" },
          { title: "Projects", to: "/analytics/projects" },
          { title: "Income & Expenditure", to: "/analytics/finance" },
          { title: "Invoices", to: "/analytics/invoices" },
          { title: "Quotations", to: "/website/proposals" },
          {
            title: "Landing Page Quotes",
            to: "/website/inquiries",
            visibleTo: ["CEO", "FINANCE", "PARTNER", "SECRETARY"],
          },
          { title: "Goals & Reports", to: "/analytics/goals" },
        ],
      },
    ],
  },
  {
    title: "Website",
    num: "02",
    icon: Globe,
    sections: [
      {
        label: "Content",
        items: [
          { title: "Services", to: "/website/services" },
          { title: "Portfolio", to: "/website/portfolio" },
          { title: "Blog & Articles", to: "/website/blog" },
        ],
      },
      {
        label: "Client acquisition",
        items: [
          { title: "Self-Quote & Pricing", to: "/website/quote" },
          {
            title: "Inquiries & Leads",
            to: "/website/inquiries",
            visibleTo: ["CONTENT EDITOR"],
          },
        ],
      },
      { label: "Configuration", items: [{ title: "Website Settings", to: "/website/settings" }] },
    ],
  },
  {
    title: "Designer Workspace",
    num: "03",
    icon: BookOpen,
    sections: [
      {
        items: [
          { title: "Designer Overview", to: "/designer-workspace" },
          { title: "Rules & Policies", to: "/designer-workspace/policies" },
          { title: "Resources & Templates", to: "/designer-workspace/resources" },
          { title: "Design Review & Approval", to: "/designer-workspace/reviews" },
        ],
      },
    ],
  },
  { title: "Timetable", icon: CalendarDays, to: "/timetable" },
  { title: "Attendance", icon: Clock3, to: "/attendance" },
  { title: "Users & Permissions", num: "04", icon: Users, to: "/users" },
  { title: "Team", num: "05", icon: ContactRound, to: "/team" },
  { title: "General Settings", icon: Settings, to: "/settings" },
  { title: "Notifications", icon: Bell, to: "/notifications" },
];

export function mobileNavForRole(role: CmsRole): MobileNavItem[] {
  const timetable = { title: "Timetable", to: "/timetable", icon: CalendarDays };
  const attendance = { title: "Attendance", to: "/attendance", icon: Clock3 };
  const notifications = { title: "Notifications", to: "/notifications", icon: Bell };
  const overview = { title: "Overview", to: "/", icon: LayoutDashboard };

  switch (role) {
    case "CEO":
      return [overview, timetable, attendance, notifications];
    case "DESIGNER":
      return [
        { title: "Overview", to: "/designer-workspace", icon: BookOpen },
        timetable,
        attendance,
        notifications,
      ];
    case "CONTENT EDITOR":
      return [
        { title: "Services", to: "/website/services", icon: Globe },
        timetable,
        attendance,
        { title: "Reviews", to: "/designer-workspace/reviews", icon: BookOpen },
        notifications,
      ];
    case "FINANCE":
      return [
        overview,
        { title: "Invoices", to: "/analytics/invoices", icon: FileText },
        timetable,
        attendance,
        notifications,
      ];
    case "SECRETARY":
      return [
        overview,
        { title: "Reports", to: "/analytics/goals", icon: LineChart },
        timetable,
        attendance,
        notifications,
      ];
    case "INVESTOR":
    case "PARTNER":
      return [overview, timetable, attendance, notifications];
  }
}

export function findCrumbs(path: string): string[] {
  const normalizedPath = path.length > 1 ? path.replace(/\/+$/, "") : path;
  for (const g of NAV) {
    if (g.to === normalizedPath) return [g.title];
    for (const s of g.sections ?? [])
      for (const i of s.items) if (i.to === normalizedPath) return [g.title, i.title];
  }
  return [];
}

export function firstAccessiblePathForRole(role: CmsRole): string {
  for (const group of NAV) {
    if (group.to && canAccessPath(role, group.to)) return group.to;
    for (const section of group.sections ?? []) {
      for (const item of section.items) {
        if (canAccessPath(role, item.to) && (!item.visibleTo || item.visibleTo.includes(role))) {
          return item.to;
        }
      }
    }
  }
  throw new Error(`No navigation route is available for the ${role} role.`);
}
