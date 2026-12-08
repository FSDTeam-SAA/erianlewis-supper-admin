import React from "react";
import { Users, Building2, MapPin, AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

interface Summary {
  totalAccounts: number;
  totalListings: number;
  totalLocations: number;
  totalSecurityFlags: number;
  unresolvedSecurityFlags: number;
}

interface Accounts {
  total: number;
  tenants: number;
  landlords: number;
  agencies: number;
  agents: number;
}

interface Listings {
  total: number;
  active: number;
}

interface Props {
  summary?: Summary;
  accounts?: Accounts;
  listings?: Listings;
  isLoading?: boolean;
}

function CommendCenter({ summary, accounts, listings, isLoading = false }: Props) {
  const statCards = [
    {
      icon: Users,
      iconBg: "bg-blue-500",
      value: summary?.totalAccounts ?? "—",
      label: "Total Accounts",
      sub: accounts
        ? [
            plural(accounts.tenants, "renter"),
            plural(accounts.landlords, "landlord"),
            plural(accounts.agencies, "agency", "agencies"),
            plural(accounts.agents, "agent"),
          ].join(" · ")
        : null,
    },
    {
      icon: Building2,
      iconBg: "bg-emerald-500",
      value: summary?.totalListings ?? "—",
      label: "Total Listings",
      sub: listings ? `${listings.active} active` : null,
    },
    {
      icon: MapPin,
      iconBg: "bg-purple-500",
      value: summary?.totalLocations ?? "—",
      label: "Islands",
      sub: null,
    },
    {
      icon: AlertTriangle,
      iconBg: "bg-red-500",
      value: summary?.unresolvedSecurityFlags ?? "—",
      label: "Security Flags",
      sub: summary ? `unresolved of ${summary.totalSecurityFlags}` : "unresolved",
    },
  ];

  return (
    <div className="bg-gray-50">
      {/* Page Header */}
      <div className="py-6">
        <h1 className="text-xl md:text-2xl font-medium text-[#000000]">Command Center</h1>
        <p className="text-sm md:text-base text-[#9A9A9A] mt-2 md:mt-3">
          Platform overview. It updates when you or another admin make changes.
        </p>
      </div>

      {/* Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 md:gap-6">
        {isLoading
          ? Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="bg-white p-5 md:p-6">
              <Skeleton className="w-10 h-10 rounded-[4px]" />
              <Skeleton className="h-9 w-28 my-2" />
              <Skeleton className="h-4 w-24 mb-2" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))
          : statCards.map(({ icon: Icon, iconBg, value, label, sub }) => (
            <div key={label} className="bg-white p-5 md:p-6 min-w-0">
              <div className={`w-10 h-10 rounded-[4px] flex items-center justify-center ${iconBg}`}>
                <Icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-3xl font-bold text-gray-900 my-2">{String(value)}</p>
              <p className="text-sm text-gray-500 my-1">{label}</p>
              {sub && <p className="text-sm text-gray-400 break-words">{sub}</p>}
            </div>
          ))}
      </div>
    </div>
  );
}

export default CommendCenter;
