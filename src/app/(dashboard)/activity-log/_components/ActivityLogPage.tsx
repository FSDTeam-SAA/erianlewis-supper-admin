"use client";

import React, { Fragment, useMemo, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// ── Types ───────────────────────────────────────────────────────────────────

type ChangeMap = Record<string, unknown>;

interface ActivityLogItem {
  _id: string;
  action: string;
  actor?: {
    userId?: { _id?: string; firstName?: string; lastName?: string; email?: string } | string | null;
    email?: string;
    name?: string;
    role?: string;
  };
  entity?: { type?: string; id?: string | null; label?: string };
  summary?: string;
  changedFields?: string[];
  before?: ChangeMap;
  after?: ChangeMap;
  details?: ChangeMap;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

interface ActivityLogResponse {
  logs: ActivityLogItem[];
  paginationInfo: {
    currentPage: number;
    totalPages: number;
    totalData: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

interface ActorOption {
  _id: string;
  name: string;
  email: string;
  role: string;
  deleted: boolean;
}

interface FiltersResponse {
  actors: ActorOption[];
  actions: string[];
  entityTypes: string[];
}

// ── Labels ──────────────────────────────────────────────────────────────────

const ACTION_LABELS: Record<string, string> = {
  create: "Created",
  update: "Updated",
  delete: "Deleted",
};

const ACTION_STYLES: Record<string, string> = {
  create: "bg-green-100 text-green-700",
  update: "bg-blue-100 text-blue-700",
  delete: "bg-red-100 text-red-600",
};

const ENTITY_LABELS: Record<string, string> = {
  user: "Renter / buyer",
  landlord: "Landlord",
  agency: "Agency",
  agent: "Agent",
  admin: "Admin account",
  property: "Listing",
  platform_config: "Settings",
  security_flag: "Security flag",
  legal_documents: "Legal documents",
  plan: "Plan",
  island: "Island",
  category: "Category",
  review: "Review",
  inquiry: "Inquiry",
  viewing_request: "Viewing request",
};

const PAGE_SIZE_OPTIONS = ["10", "25", "50", "100"];

const humanize = (value: string) => value.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
const actionLabel = (action: string) => ACTION_LABELS[action] ?? humanize(action);
const actionStyle = (action: string) =>
  ACTION_STYLES[action] ??
  (action.endsWith("deleted") ? "bg-red-100 text-red-600" : "bg-gray-100 text-gray-700");
const entityLabel = (type?: string) => (type ? ENTITY_LABELS[type] ?? humanize(type) : "—");

function formatTimestamp(isoDate?: string) {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") {
    // ISO dates → readable
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return formatTimestamp(value);
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function actorName(log: ActivityLogItem) {
  const populated = typeof log.actor?.userId === "object" ? log.actor?.userId : null;
  const fromUser = populated ? [populated.firstName, populated.lastName].filter(Boolean).join(" ") : "";
  return log.actor?.name || fromUser || log.actor?.email || "System";
}

// Local calendar day → ISO bounds, so "today" means the admin's today, not UTC.
const startOfLocalDay = (day: string) => new Date(`${day}T00:00:00`).toISOString();
const endOfLocalDay = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

// ── Changes panel ───────────────────────────────────────────────────────────

function ChangesPanel({ log }: { log: ActivityLogItem }) {
  const rows: { field: string; before?: unknown; after?: unknown }[] = [];

  if (log.action === "update" && log.changedFields?.length) {
    for (const field of log.changedFields) {
      rows.push({ field, before: log.before?.[field], after: log.after?.[field] });
    }
  } else if (log.action === "create" && log.after) {
    for (const [field, value] of Object.entries(log.after)) rows.push({ field, after: value });
  } else if (log.action === "delete" && log.before) {
    for (const [field, value] of Object.entries(log.before)) rows.push({ field, before: value });
  }

  const hasDetails = log.details && Object.keys(log.details).length > 0;

  return (
    <div className="rounded-lg bg-[#F9FAFB] border border-gray-200 p-4 space-y-3">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500">
        {log.summary && <span className="text-gray-700 font-medium">{log.summary}</span>}
        {log.entity?.id && <span>ID: {log.entity.id}</span>}
        {log.ip && <span>IP: {log.ip}</span>}
        {log.actor?.email && <span>By: {log.actor.email}{log.actor.role ? ` (${log.actor.role})` : ""}</span>}
      </div>

      {rows.length > 0 && (
        <ul className="sm:hidden divide-y divide-gray-200">
          {rows.map((row) => (
            <li key={row.field} className="py-2 space-y-1">
              <div className="font-mono text-xs text-gray-600 break-all">{row.field}</div>
              {log.action !== "create" && (
                <div className="text-sm text-red-700 break-words">
                  <span className="text-xs text-gray-400">Before: </span>{formatValue(row.before)}
                </div>
              )}
              {log.action !== "delete" && (
                <div className="text-sm text-green-700 break-words">
                  <span className="text-xs text-gray-400">After: </span>{formatValue(row.after)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="py-1.5 pr-4 font-semibold">FIELD</th>
                {log.action !== "create" && <th className="py-1.5 pr-4 font-semibold">BEFORE</th>}
                {log.action !== "delete" && <th className="py-1.5 font-semibold">AFTER</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {rows.map((row) => (
                <tr key={row.field} className="align-top">
                  <td className="py-1.5 pr-4 font-mono text-xs text-gray-600 whitespace-nowrap">{row.field}</td>
                  {log.action !== "create" && (
                    <td className="py-1.5 pr-4 text-red-700 break-words max-w-[320px]">{formatValue(row.before)}</td>
                  )}
                  {log.action !== "delete" && (
                    <td className="py-1.5 text-green-700 break-words max-w-[320px]">{formatValue(row.after)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length === 0 && hasDetails && (
        <pre className="text-xs text-[#475467] whitespace-pre-wrap break-words">
          {JSON.stringify(log.details, null, 2)}
        </pre>
      )}

      {rows.length === 0 && !hasDetails && (
        <p className="text-sm text-gray-400">No field-level details recorded for this entry.</p>
      )}
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

function ActivityLogPage() {
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;
  const apiUrl = process.env.NEXT_PUBLIC_BACKEND_API_URL;

  const [actorId, setActorId] = useState("all");
  const [action, setAction] = useState("all");
  const [entityType, setEntityType] = useState("all");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [perPage, setPerPage] = useState("25");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const resetPage = () => {
    setPage(1);
    setExpandedId(null);
  };

  const { data: filterOptions } = useQuery({
    queryKey: ["activity-log-filters", token],
    enabled: sessionStatus === "authenticated" && !!token,
    queryFn: async () => {
      const res = await fetch(`${apiUrl}/audit-logs/filters`, {
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json?.status) throw new Error(json?.message || "Failed to load filters");
      return json.data as FiltersResponse;
    },
  });

  const dateError = fromDay && toDay && fromDay > toDay ? "“From” must be on or before “To”." : "";

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["activity-log", token, page, perPage, actorId, action, entityType, fromDay, toDay, search],
    enabled: sessionStatus === "authenticated" && !!token && !dateError,
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: perPage });
      if (actorId !== "all") params.set("actorId", actorId);
      if (action !== "all") params.set("action", action);
      if (entityType !== "all") params.set("entityType", entityType);
      if (fromDay) params.set("from", startOfLocalDay(fromDay));
      if (toDay) params.set("to", endOfLocalDay(toDay));
      if (search) params.set("search", search);

      const res = await fetch(`${apiUrl}/audit-logs?${params.toString()}`, {
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json?.status) throw new Error(json?.message || "Failed to load the activity log");
      return json.data as ActivityLogResponse;
    },
  });

  const logs = useMemo(() => data?.logs ?? [], [data?.logs]);
  const totalData = data?.paginationInfo?.totalData ?? 0;
  const totalPages = Math.max(data?.paginationInfo?.totalPages ?? 1, 1);
  const currentPage = data?.paginationInfo?.currentPage ?? page;

  const hasFilters =
    actorId !== "all" || action !== "all" || entityType !== "all" || !!fromDay || !!toDay || !!search;

  const clearFilters = () => {
    setActorId("all");
    setAction("all");
    setEntityType("all");
    setFromDay("");
    setToDay("");
    setSearchInput("");
    setSearch("");
    resetPage();
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    resetPage();
  };

  return (
    <div className="container mx-auto py-8 px-4">
      {/* ── Filter card ── */}
      <div className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 sm:p-6 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Activity Log</h1>
            <p className="text-sm text-gray-400 mt-1">
              Every create, update and delete made by an admin. {totalData} entries • Page {currentPage} of {totalPages}
            </p>
          </div>
          {hasFilters && (
            <Button variant="outline" size="sm" onClick={clearFilters} className="!h-9 text-sm border-gray-200">
              Clear filters
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mt-5">
          {/* Admin */}
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Admin</label>
            <Select value={actorId} onValueChange={(v) => { setActorId(v); resetPage(); }}>
              <SelectTrigger className="!h-11 w-full text-sm border-gray-200">
                <SelectValue placeholder="All admins" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All admins</SelectItem>
                {(filterOptions?.actors ?? []).map((a) => (
                  <SelectItem key={a._id} value={a._id}>
                    {a.name}{a.deleted ? " (deleted)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Action */}
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Action</label>
            <Select value={action} onValueChange={(v) => { setAction(v); resetPage(); }}>
              <SelectTrigger className="!h-11 w-full text-sm border-gray-200">
                <SelectValue placeholder="All actions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All actions</SelectItem>
                {(filterOptions?.actions ?? ["create", "update", "delete"]).map((a) => (
                  <SelectItem key={a} value={a}>{actionLabel(a)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Entity type */}
          <div>
            <label className="text-xs text-gray-500 mb-1 block">Entity</label>
            <Select value={entityType} onValueChange={(v) => { setEntityType(v); resetPage(); }}>
              <SelectTrigger className="!h-11 w-full text-sm border-gray-200">
                <SelectValue placeholder="All entities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All entities</SelectItem>
                {(filterOptions?.entityTypes ?? Object.keys(ENTITY_LABELS)).map((t) => (
                  <SelectItem key={t} value={t}>{entityLabel(t)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* From / To */}
          <div>
            <label htmlFor="activity-from" className="text-xs text-gray-500 mb-1 block">From</label>
            <Input
              id="activity-from"
              type="date"
              value={fromDay}
              max={toDay || undefined}
              onChange={(e) => { setFromDay(e.target.value); resetPage(); }}
              className="!h-11 text-sm border-gray-200"
            />
          </div>
          <div>
            <label htmlFor="activity-to" className="text-xs text-gray-500 mb-1 block">To</label>
            <Input
              id="activity-to"
              type="date"
              value={toDay}
              min={fromDay || undefined}
              onChange={(e) => { setToDay(e.target.value); resetPage(); }}
              className="!h-11 text-sm border-gray-200"
            />
          </div>

          {/* Search */}
          <form onSubmit={submitSearch}>
            <label htmlFor="activity-search" className="text-xs text-gray-500 mb-1 block">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                id="activity-search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onBlur={() => { if (searchInput.trim() !== search) { setSearch(searchInput.trim()); resetPage(); } }}
                placeholder="Name, email, title…"
                className="!h-11 pl-9 text-sm border-gray-200"
              />
            </div>
          </form>
        </div>

        {dateError && <p className="text-sm text-red-600 mt-3">{dateError}</p>}

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
          <p className="text-sm text-gray-400">Newest first</p>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-sm text-gray-500 hidden sm:inline">Per page</span>
            <Select value={perPage} onValueChange={(v) => { setPerPage(v); resetPage(); }}>
              <SelectTrigger className="!h-9 w-20 text-sm border-gray-200" aria-label="Entries per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((o) => (
                  <SelectItem key={o} value={o}>{o}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1 || isLoading}
              onClick={() => { setPage((p) => Math.max(p - 1, 1)); setExpandedId(null); }}
              className="!h-9 px-4 text-sm text-gray-500 border-gray-200 hover:bg-gray-50"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages || isLoading}
              onClick={() => { setPage((p) => p + 1); setExpandedId(null); }}
              className="!h-9 px-4 text-sm text-gray-500 border-gray-200 hover:bg-gray-50"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* ── Mobile: one card per entry ── */}
      <div className="md:hidden space-y-3">
        {isLoading &&
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}

        {!isLoading && isError && (
          <div className="bg-white rounded-xl border border-gray-200 p-6 text-center text-sm text-red-600">
            {(error as Error)?.message || "Failed to load the activity log"}
          </div>
        )}

        {!isLoading && !isError && logs.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 p-6 text-center text-sm text-gray-400">
            {dateError ? "Fix the date range to see entries." : "No activity found for these filters."}
          </div>
        )}

        {!isLoading &&
          logs.map((log) => {
            const expanded = expandedId === log._id;
            return (
              <div key={log._id} className="bg-white rounded-xl border border-gray-200 shadow-sm">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : log._id)}
                  className="w-full text-left p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium ${actionStyle(log.action)}`}>
                      {actionLabel(log.action)}
                    </span>
                    <span className="text-xs text-gray-500">{formatTimestamp(log.createdAt)}</span>
                  </div>
                  <div className="text-sm text-gray-800">
                    <span className="text-xs text-gray-400">{entityLabel(log.entity?.type)} · </span>
                    <span className="break-all">{log.entity?.label || "—"}</span>
                  </div>
                  {log.summary && <p className="text-sm text-gray-600">{log.summary}</p>}
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>By {actorName(log)}{log.actor?.role ? ` · ${log.actor.role}` : ""}</span>
                    <ChevronRight className={`w-4 h-4 transition-transform ${expanded ? "rotate-90" : ""}`} />
                  </div>
                </button>
                {expanded && (
                  <div className="px-3 pb-3">
                    <ChangesPanel log={log} />
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {/* ── Desktop / tablet: table ── */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                {["", "TIME", "ADMIN", "ACTION", "ENTITY", "SUMMARY"].map((col, i) => (
                  <th
                    key={col || i}
                    className="px-4 py-3 text-left text-xs font-semibold text-[#8B8B8B] tracking-wide"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {isLoading &&
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index}>
                    <td className="px-4 py-3.5"><Skeleton className="h-4 w-4" /></td>
                    <td className="px-4 py-3.5"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-4 py-3.5"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-4 py-3.5"><Skeleton className="h-6 w-20 rounded-md" /></td>
                    <td className="px-4 py-3.5"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-4 py-3.5"><Skeleton className="h-4 w-48" /></td>
                  </tr>
                ))}

              {!isLoading &&
                logs.map((log) => {
                  const expanded = expandedId === log._id;
                  return (
                    <Fragment key={log._id}>
                      <tr
                        className="hover:bg-gray-50 transition-colors cursor-pointer align-top"
                        onClick={() => setExpandedId(expanded ? null : log._id)}
                      >
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-label={expanded ? "Hide changes" : "Show changes"}
                            className="text-gray-400 hover:text-gray-700"
                          >
                            <ChevronRight className={`w-4 h-4 transition-transform ${expanded ? "rotate-90" : ""}`} />
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-sm text-gray-600 whitespace-nowrap">
                          {formatTimestamp(log.createdAt)}
                        </td>
                        <td className="px-4 py-3.5 text-sm text-gray-800">
                          <div className="font-medium">{actorName(log)}</div>
                          {log.actor?.role && <div className="text-xs text-gray-400">{log.actor.role}</div>}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${actionStyle(log.action)}`}>
                            {actionLabel(log.action)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-sm text-gray-700">
                          <div className="text-xs text-gray-400">{entityLabel(log.entity?.type)}</div>
                          <div className="break-all">{log.entity?.label || "—"}</div>
                        </td>
                        <td className="px-4 py-3.5 text-sm text-gray-600">{log.summary || "—"}</td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={6} className="px-4 pb-4">
                            <ChangesPanel log={log} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}

              {!isLoading && isError && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-red-600">
                    {(error as Error)?.message || "Failed to load the activity log"}
                  </td>
                </tr>
              )}

              {!isLoading && !isError && logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-gray-400">
                    {dateError ? "Fix the date range to see entries." : "No activity found for these filters."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default ActivityLogPage;
