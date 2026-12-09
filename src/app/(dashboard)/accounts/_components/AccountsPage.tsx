"use client";

import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AccoutntModal } from "@/app/modal/AccoutntModal";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

interface Account {
  _id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  island: string;
  role: string;
  status: "active" | "pending_payment" | "suspended";
  listings: number;
  loginEnabled: boolean;
}

interface ApiAccount {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  accountStatus: "active" | "suspended" | "pending_payment";
  loginEnabled?: boolean;
  listingCount?: number;
  individual?: {
    operatingLocations?: Array<{ _id: string; name: string }>;
  } | null;
  business?: {
    operatingLocations?: Array<{ _id: string; name: string }>;
  } | null;
}

interface AccountsResponse {
  accounts: ApiAccount[];
  paginationInfo: {
    currentPage: number;
    totalPages: number;
    totalData: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

interface IslandOption {
  _id: string;
  name: string;
}

const ROLE_LABELS: Record<string, string> = {
  USER: "Renter / buyer",
  LANDLORD: "Landlord",
  AGENCY: "Agency",
  AGENT: "Agent",
};

// ── Status Badge ──────────────────────────────────────────────────────────────
function StatusBadge({ status, small = false }: { status: Account["status"]; small?: boolean }) {
  const styles = {
    active: "bg-green-100 text-green-700",
    pending_payment: "bg-yellow-100 text-yellow-700",
    suspended: "bg-red-100 text-red-600",
  };
  const labels = { active: "Active", pending_payment: "Pending payment", suspended: "Suspended" };
  return (
    <span
      className={`rounded-full font-medium whitespace-nowrap ${small ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-base"} ${styles[status]}`}
    >
      {labels[status] ?? status}
    </span>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
function AccountsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;

  const [search, setSearch] = useState("");
  const [island, setIsland] = useState("all");
  const [status, setStatus] = useState("all");
  const [role, setRole] = useState("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState("50");
  const [selected, setSelected] = useState<string[]>([]);

  const handleClearFilters = () => {
    setSearch("");
    setIsland("all");
    setStatus("all");
    setRole("all");
    setPage(1);
  };

  const isFiltered =
    search || island !== "all" || status !== "all" || role !== "all";

  const { data: islandsData } = useQuery({
    queryKey: ["island-options", token],
    enabled: sessionStatus === "authenticated" && !!token,
    queryFn: async () => {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_BACKEND_API_URL}/islands`,
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        },
      );
      const json = await res.json();
      if (!res.ok || !json?.status) {
        throw new Error(json?.message || "Failed to fetch islands");
      }
      return (json?.data?.islands || []) as IslandOption[];
    },
  });

  const { data: accountData, isLoading } = useQuery({
    queryKey: ["account", token, page, perPage, search, role, status, island],
    enabled: sessionStatus === "authenticated" && !!token,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", perPage);
      if (search.trim()) params.set("search", search.trim());
      if (role !== "all") params.set("role", role);
      if (status !== "all") params.set("status", status);
      if (island !== "all") params.set("island", island);

      const res = await fetch(
        `${process.env.NEXT_PUBLIC_BACKEND_API_URL}/user/all-accounts?${params.toString()}`,
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        },
      );
      const json = await res.json();
      if (!res.ok || !json?.status) {
        throw new Error(json?.message || "Failed to fetch accounts");
      }
      return json.data as AccountsResponse;
    },
  });

  const tableData: Account[] = useMemo(() => {
    const accounts = accountData?.accounts || [];

    const mappedAccounts = accounts.map((item) => {
      const fullName =
        `${item.firstName || ""} ${item.lastName || ""}`.trim() || "N/A";

      const islandName =
        item?.individual?.operatingLocations?.[0]?.name ||
        item?.business?.operatingLocations?.[0]?.name ||
        "N/A";

      const mappedStatus: Account["status"] =
        item.accountStatus === "pending_payment"
          ? "pending_payment"
          : item.accountStatus === "suspended"
            ? "suspended"
            : "active";

      return {
        _id: item._id,
        firstName: item.firstName,
        lastName: item.lastName,
        name: fullName,
        email: item.email || "N/A",
        island: islandName,
        role: item.role || "N/A",
        status: mappedStatus,
        listings: item.listingCount ?? 0,
        // Landlords, agencies and agents never sign in (client decision, Dec 8).
        loginEnabled: item.loginEnabled !== false && !["LANDLORD", "AGENCY", "AGENT"].includes(item.role),
      };
    });

    // ✅ FIX START HERE
    const searchValue = search.trim().toLowerCase();

    if (!searchValue) return mappedAccounts;

    return mappedAccounts.filter((account) => {
      const email = account.email?.toLowerCase() || "";
      const firstName = account.firstName?.toLowerCase() || "";
      const lastName = account.lastName?.toLowerCase() || "";
      const fullName = `${firstName} ${lastName}`.trim();

      return (
        email.includes(searchValue) ||
        firstName.includes(searchValue) ||
        lastName.includes(searchValue) ||
        fullName.includes(searchValue)
      );
    });
  }, [accountData?.accounts, search]);
  const allSelected =
    tableData.length > 0 && tableData.every((a) => selected.includes(a._id));

  const toggleAll = () => {
    if (allSelected) setSelected([]);
    else setSelected(tableData.map((a) => a._id));
  };

  const toggleOne = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const paginationInfo = accountData?.paginationInfo;
  const totalData = paginationInfo?.totalData ?? 0;
  const currentPage = paginationInfo?.currentPage ?? page;
  const totalPages = paginationInfo?.totalPages ?? 1;

  return (
    <div className="container mx-auto py-6 md:py-8 px-3 sm:px-4">
      {/* ── Filter Card ── */}
      <div className="bg-white !rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 md:p-6 mb-4">
        {/* Title */}
        <h1 className="text-2xl font-semibold text-gray-900">Accounts</h1>
        <p className="text-sm text-gray-400 mt-1 mb-5">
          {totalData} total &nbsp;•&nbsp; Page {currentPage} of {totalPages}
        </p>

        {/* Search + Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-end gap-3 mb-5">
          {/* Search */}
          <div className="sm:col-span-2 lg:flex-1">
            <label className="text-xs text-gray-500 mb-1 block">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Email,FirstName,LastName..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9 h-11 text-sm border-gray-200 focus-visible:ring-1 focus-visible:ring-gray-300"
              />
            </div>
          </div>

          {/* Island */}
          <div className="lg:w-48">
            <label className="text-xs text-gray-500 mb-1 block">Island</label>
            <Select
              value={island}
              onValueChange={(value) => {
                setIsland(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="!h-11 w-full text-sm border-gray-200">
                <SelectValue placeholder="All Islands" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Islands</SelectItem>
                {(islandsData || [])
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((item) => (
                    <SelectItem key={item._id} value={item._id}>
                      {item.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {/* Status */}
          <div className="lg:w-48">
            <label className="text-xs text-gray-500 mb-1 block">Status</label>
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="!h-11 w-full text-sm border-gray-200">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="pending_payment">Pending payment</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Role */}
          <div className="lg:w-48">
            <label className="text-xs text-gray-500 mb-1 block">Role</label>
            <Select
              value={role}
              onValueChange={(value) => {
                setRole(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="!h-11 w-full text-sm border-gray-200">
                <SelectValue placeholder="All Roles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="USER">Renter / buyer</SelectItem>
                <SelectItem value="LANDLORD">Landlord</SelectItem>
                <SelectItem value="AGENCY">Agency</SelectItem>
                <SelectItem value="AGENT">Agent</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* ✅ Clear Filters Button */}
          {isFiltered && (
            <div className="flex items-end">
              <Button
                variant="outline"
                onClick={handleClearFilters}
                className="h-11 px-4 text-sm border-gray-200"
              >
                Clear Filters
              </Button>
            </div>
          )}
        </div>

        {/* Pagination row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-400">
            Showing up to {perPage} per page
          </p>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="text-sm text-gray-500">Per page</span>
            <Select
              value={perPage}
              onValueChange={(value) => {
                setPerPage(value);
                setPage(1);
              }}
            >
              <SelectTrigger className="!h-9 w-20 text-sm border-gray-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={!paginationInfo?.hasPrevPage}
              onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
              className="!h-9 px-4 text-sm text-gray-500 border-gray-200 hover:bg-gray-50"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!paginationInfo?.hasNextPage}
              onClick={() => setPage((prev) => prev + 1)}
              className="!h-9 px-4 text-sm text-gray-500 border-gray-200 hover:bg-gray-50"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* ── Mobile: cards ── */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-36 w-full rounded-xl" />
          ))
        ) : tableData.length === 0 ? (
          <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-200 p-4">
            No accounts found.
          </p>
        ) : (
          tableData.map((account) => (
            <div key={account._id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
              <div className="min-w-0">
                <p className="text-base font-semibold text-[#1C1C1C] break-words">{account.name}</p>
                <p className="text-sm text-[#7A7A7A] break-all">{account.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-700 whitespace-nowrap">
                  {ROLE_LABELS[account.role] ?? account.role}
                </span>
                <StatusBadge status={account.status} small />
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-gray-500">Island</dt>
                  <dd className="text-[#1C1C1C] break-words">{account.island}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Listings</dt>
                  <dd className="text-[#1C1C1C]">{account.listings}</dd>
                </div>
              </dl>
              {!account.loginEnabled && (
                <p className="text-xs text-gray-500">No login (managed by the Alora team)</p>
              )}
              <AccoutntModal id={account?._id} />
            </div>
          ))
        )}
      </div>

      {/* ── Tablet / desktop: table ── */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full min-w-[880px]">
          {/* Head */}
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="w-10 px-4 py-3">
                <Checkbox checked={allSelected} onCheckedChange={toggleAll} />
              </th>
              {[
                "ACCOUNT",
                "ISLAND",
                "ROLE",
                "STATUS",
                "LISTINGS",
                "ACTIONS",
              ].map((col) => (
                <th
                  key={col}
                  className="px-4 py-3 text-left text-base font-semibold text-[#8B8B8B] leading-[120%]"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>

          {/* Body */}
          <tbody className="divide-y divide-gray-100">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, index) => (
                <tr key={index}>
                  <td className="px-4 py-4">
                    <Skeleton className="h-5 w-5 rounded-sm" />
                  </td>
                  <td className="px-4 py-4">
                    <Skeleton className="h-5 w-40 mb-2" />
                    <Skeleton className="h-4 w-56" />
                  </td>
                  <td className="px-4 py-4">
                    <Skeleton className="h-5 w-20" />
                  </td>
                  <td className="px-4 py-4">
                    <Skeleton className="h-5 w-24" />
                  </td>
                  <td className="px-4 py-4">
                    <Skeleton className="h-8 w-24 rounded-full" />
                  </td>
                  <td className="px-4 py-4">
                    <Skeleton className="h-5 w-8" />
                  </td>
                  <td className="px-4 py-4">
                    <Skeleton className="h-9 w-20" />
                  </td>
                </tr>
              ))
            ) : tableData.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-sm text-gray-500" colSpan={7}>
                  No accounts found.
                </td>
              </tr>
            ) : (
              tableData.map((account) => (
                <tr
                  key={account._id}
                  className="hover:bg-gray-50 transition-colors"
                >
                  {/* Checkbox */}
                  <td className="px-4 py-4">
                    <Checkbox
                      className="w-[20px] h-[20px]"
                      checked={selected.includes(account._id)}
                      onCheckedChange={() => toggleOne(account._id)}
                    />
                  </td>

                  {/* Account */}
                  <td className="px-4 py-4">
                    <p className="text-[20px] leading-[120%] font-semibold text-[#1C1C1C]">
                      {account.name}
                    </p>
                    <p className="text-base leading-[150%] text-[#7A7A7A] mt-0.5">
                      {account.email}
                    </p>
                  </td>

                  {/* Island */}
                  <td className="px-4 py-4 text-[18px] leading-[120%] font-medium text-[#1C1C1C]">
                    {account.island}
                  </td>

                  {/* Role */}
                  <td className="px-4 py-4 text-[17px] leading-[120%] font-medium text-[#1C1C1C]">
                    {ROLE_LABELS[account.role] ?? account.role}
                    {!account.loginEnabled && (
                      <p className="text-xs font-normal text-gray-500 mt-1">No login</p>
                    )}
                  </td>

                  {/* Status */}
                  <td className="px-4 py-4">
                    <StatusBadge status={account.status} />
                  </td>

                  {/* Listings */}
                  <td className="px-4 py-4 text-[18px] leading-[120%] font-medium text-[#1C1C1C]">
                    {account.listings}
                  </td>

                  {/* Actions */}
                  <td className="px-4 py-4">
                    <AccoutntModal id={account?._id} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default AccountsPage;
