"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Activity,
  Map,
  Users,
  Building2,
  Star,
  Mail,
  FileText,
  MessageSquare,
  ShieldCheck,
  Briefcase,
  CalendarCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isSuperAdmin } from "@/lib/roles";

type NavItem = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href: string;
  superAdminOnly?: boolean;
};

const navItems: NavItem[] = [
  { label: "Command Center", icon: Activity, href: "/" },
  { label: "Island", icon: Map, href: "/island" },
  { label: "Accounts", icon: Users, href: "/accounts" },
  { label: "Owner Profiles", icon: Briefcase, href: "/owner-profiles" },
  { label: "Category", icon: Map, href: "/category" },
  { label: "Listing", icon: Building2, href: "/listing" },
  { label: "Reviews", icon: Star, href: "/reviews" },
  { label: "Inquiries", icon: Mail, href: "/inquires" },
  { label: "Viewing Requests", icon: CalendarCheck, href: "/viewing-requests" },
  { label: "Admins", icon: ShieldCheck, href: "/admins", superAdminOnly: true },
  { label: "Activity Log", icon: FileText, href: "/activity-log", superAdminOnly: true },
  { label: "Communication Log", icon: MessageSquare, href: "/communication-log" },
  { label: "Security", icon: MessageSquare, href: "/security" },
  { label: "Data Export", icon: MessageSquare, href: "/data-export" },
  { label: "Legal Documents", icon: MessageSquare, href: "/legal-documents" },
  { label: "Onboarding", icon: MessageSquare, href: "/onboarding" },
];

function Navigation() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const { data: session } = useSession();
  const superAdmin = isSuperAdmin(session?.user?.role);
  const visibleItems = navItems.filter((item) => !item.superAdminOnly || superAdmin);

  return (
    <nav className="sticky top-0 z-50 bg-white">
      <div className="bg-white border-b-2 border-t border-[#E5E7EB]">
        <div className="container mx-auto px-2 flex items-center">
          <div
            ref={scrollRef}
            className="flex items-end gap-3 overflow-x-auto flex-1 scroll-smooth no-scrollbar"
          >
            {visibleItems.map(({ label, icon: Icon, href }) => {
              const isActive =
                pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

              return (
                <Link
                  key={label}
                  href={href}
                  className={cn(
                    "flex items-center gap-3 px-4 h-[88px] text-base font-medium whitespace-nowrap border-b-2 transition-all duration-150",
                    isActive
                      ? "border-sky-700 text-sky-700 bg-sky-50"
                      : "border-transparent text-gray-500"
                  )}
                >
                  <Icon
                    className={cn(
                      "w-5 h-5",
                      isActive ? "text-sky-700" : "text-gray-400"
                    )}
                  />
                  {label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </nav>
  );
}

export default Navigation;