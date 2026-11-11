import { forwardRef } from "react";
import { LayoutDashboard, PlusCircle, History, Info } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/components/ui/sidebar-context";

interface NavigationItem {
  title: string;
  url: string;
  icon: React.ElementType;
}

const navigationItems: NavigationItem[] = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "New Case", url: "/new-case", icon: PlusCircle },
  { title: "Review Saved Cases", url: "/case-history", icon: History },
  { title: "About", url: "/about", icon: Info },
];

const ToothLogo = forwardRef<SVGSVGElement>((_props, ref) => {
  return (
    <svg
      ref={ref}
      viewBox="0 0 32 32"
      className="h-8 w-8 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 5c-3 0-5 2.5-5 5.5 0 4 2 6.5 3 10.5.7 2.8 1.2 6 3 6 1.6 0 1.6-3.4 2.4-6.4.6-2.2 1.5-3.6 3.6-3.6s3 1.4 3.6 3.6c.8 3 .8 6.4 2.4 6.4 1.8 0 2.3-3.2 3-6 1-4 3-6.5 3-10.5C28 7.5 26 5 23 5c-3.5 0-4.5 1.6-7 1.6S12.5 5 9 5Z"
        stroke="hsl(var(--accent))"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M16 10v8M13 12l3 2 3-2"
        stroke="hsl(var(--sidebar-primary))"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
});
ToothLogo.displayName = "ToothLogo";

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { pathname } = useLocation();

  const isActive = (path: string) => pathname === path;

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="px-4 pb-6 pt-6">
        <div className="flex items-center gap-3 overflow-hidden">
          <ToothLogo />
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-base font-semibold tracking-tight text-sidebar-foreground">
                Periodontal<span className="text-accent">IQ</span>
              </p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {navigationItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={isActive(item.url)}>
                    <NavLink
                      to={item.url}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                        "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                        isActive(item.url) &&
                          "bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-inner",
                      )}
                    >
                      <item.icon className="h-[18px] w-[18px] shrink-0" />
                      {!collapsed && <span>{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>

      <SidebarFooter className="mt-auto px-4 py-5">
        {!collapsed && (
          <div className="space-y-3">
            <img
              src="/LOGO_sidebar.png"
              alt="PeriodontalIQ logo"
              className="block h-auto w-[160px] max-w-full !ml-0 !mr-0 !mb-1 -translate-x-5 translate-y-6"
            />
            
            <p className="text-xs leading-relaxed text-sidebar-foreground/60">
              AI-assisted insights.
              <br />
              Better periodontal care.
            </p>
            <p className="text-[10px] tracking-wide text-sidebar-foreground/40">
              Research | Education | Clinical Support
            </p>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}

