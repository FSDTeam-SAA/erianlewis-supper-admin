"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, ExternalLink, Mail, Phone, Search, StickyNote, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Viewing requests (M8). Renters ask for a viewing on the website; the Alora team
// contacts them and arranges it. Owners are never notified and cannot see these.

// ── Types ───────────────────────────────────────────────────────────────────

type ViewingStatus = "new" | "contacted" | "scheduled" | "completed" | "cancelled";
type TimeWindow = "morning" | "afternoon" | "evening";

export interface ViewingRequest {
  _id: string;
  status: ViewingStatus;
  storedStatus: string;
  property: { _id: string; title: string; listingType: "rent" | "buy" | null; status: string | null } | null;
  owner: { _id: string; name: string; email: string; phone: string; role: string; deleted: boolean } | null;
  renter: { _id: string | null; name: string; email: string; phone: string };
  date: string;
  timeWindow: TimeWindow | null;
  time: string;
  message: string;
  adminNote: string;
  source: "viewing_request" | "slot_booking";
  createdAt: string;
  updatedAt: string;
}

interface ListResponse {
  viewingRequests: ViewingRequest[];
  counts: Record<"all" | ViewingStatus, number>;
  paginationInfo: { currentPage: number; totalPages: number; totalData: number; hasNextPage: boolean; hasPrevPage: boolean };
}

const STATUSES: { value: ViewingStatus; label: string; style: string }[] = [
  { value: "new", label: "New", style: "bg-green-100 text-green-700" },
  { value: "contacted", label: "Contacted", style: "bg-sky-100 text-sky-700" },
  { value: "scheduled", label: "Scheduled", style: "bg-violet-100 text-violet-700" },
  { value: "completed", label: "Completed", style: "bg-gray-100 text-gray-700" },
  { value: "cancelled", label: "Cancelled", style: "bg-red-100 text-red-700" },
];
const STATUS = Object.fromEntries(STATUSES.map((s) => [s.value, s])) as Record<ViewingStatus, (typeof STATUSES)[number]>;

const WINDOW_LABEL: Record<TimeWindow, string> = {
  morning: "Morning (8am – 12pm)",
  afternoon: "Afternoon (12pm – 4pm)",
  evening: "Evening (4pm – 7pm)",
};
const ROLE_LABEL: Record<string, string> = { LANDLORD: "Landlord", AGENCY: "Agency", AGENT: "Agent" };
const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || "").replace(/\/+$/, "");
const API = process.env.NEXT_PUBLIC_BACKEND_API_URL;
const PAGE_SIZE = 20;

// ── Helpers ─────────────────────────────────────────────────────────────────

async function request<T>(token: string | null | undefined, path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.status) throw new Error(json?.message || "Request failed");
  return json.data as T;
}

// The preferred day is stored at 12:00 UTC, so it is shown in UTC to keep the same day everywhere.
const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const preferredTime = (v: ViewingRequest) =>
  v.timeWindow ? WINDOW_LABEL[v.timeWindow] : v.time ? `${v.time} (old booking)` : "—";

const listingUrl = (v: ViewingRequest) =>
  WEBSITE_URL && v.property ? `${WEBSITE_URL}/${v.property.listingType === "buy" ? "buy" : "rentals"}/${v.property._id}` : null;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs text-gray-500 mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function StatusPill({ status }: { status: ViewingStatus }) {
  const s = STATUS[status] ?? STATUS.new;
  return <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${s.style}`}>{s.label}</span>;
}

function StatusSelect({ value, disabled, onChange }: { value: ViewingStatus; disabled?: boolean; onChange: (s: ViewingStatus) => void }) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(s) => s && s !== value && onChange(s as ViewingStatus)}>
      <SelectTrigger className="!h-9 w-full sm:w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
      <SelectContent>
        {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function ListingCell({ v, onFilter }: { v: ViewingRequest; onFilter: (v: ViewingRequest) => void }) {
  if (!v.property) return <span className="text-sm text-gray-400">Listing removed</span>;
  const url = listingUrl(v);
  return (
    <div className="min-w-0">
      <button type="button" onClick={() => onFilter(v)} className="text-left text-sm font-medium text-gray-900 hover:text-sky-700 hover:underline break-words" title="Show requests for this listing only">
        {v.property.title || "Untitled listing"}
      </button>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
        {v.owner && <span>{ROLE_LABEL[v.owner.role] ?? v.owner.role}: {v.owner.name}{v.owner.deleted ? " (deleted)" : ""}</span>}
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">
            View <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}

function RenterCell({ v }: { v: ViewingRequest }) {
  return (
    <div className="min-w-0 text-sm">
      <p className="font-medium text-gray-900 break-words">{v.renter.name}</p>
      <a href={`mailto:${v.renter.email}`} className="flex items-center gap-1.5 text-gray-500 hover:text-sky-700 break-all"><Mail className="w-3.5 h-3.5 shrink-0" />{v.renter.email}</a>
      {v.renter.phone && (
        <a href={`tel:${v.renter.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1.5 text-gray-500 hover:text-sky-700"><Phone className="w-3.5 h-3.5 shrink-0" />{v.renter.phone}</a>
      )}
    </div>
  );
}

// ── Details / note dialog ───────────────────────────────────────────────────

function DetailsDialog({
  v, saving, onClose, onSave,
}: {
  v: ViewingRequest;
  saving: boolean;
  onClose: () => void;
  onSave: (body: { status?: ViewingStatus; adminNote?: string }) => void;
}) {
  const [status, setStatus] = useState<ViewingStatus>(v.status);
  const [note, setNote] = useState(v.adminNote);
  const changed = status !== v.status || note.trim() !== v.adminNote;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Viewing request</DialogTitle>
          <DialogDescription>{v.property?.title || "Listing removed"}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg bg-gray-50 p-3">
              <p className="text-xs text-gray-500 mb-1">Preferred</p>
              <p className="font-medium text-gray-900">{formatDay(v.date)}</p>
              <p className="text-gray-700">{preferredTime(v)}</p>
            </div>
            <div className="rounded-lg bg-gray-50 p-3">
              <p className="text-xs text-gray-500 mb-1">Renter</p>
              <RenterCell v={v} />
            </div>
          </div>
          {v.owner && (
            <div className="rounded-lg bg-gray-50 p-3">
              <p className="text-xs text-gray-500 mb-1">Listing owner (for the team only)</p>
              <p className="font-medium text-gray-900">{ROLE_LABEL[v.owner.role] ?? v.owner.role}: {v.owner.name}</p>
              <p className="text-gray-600 break-all">{[v.owner.email, v.owner.phone].filter(Boolean).join(" · ")}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-gray-500 mb-1">Message from the renter</p>
            <p className="rounded-lg border border-orange-100 bg-orange-50 p-3 text-gray-700 whitespace-pre-wrap break-words">{v.message || "No message."}</p>
          </div>
          <Field label="Status">
            <StatusSelect value={status} onChange={setStatus} />
          </Field>
          <Field label="Internal note (only the Alora team sees this)">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={4} placeholder="e.g. Called the renter, viewing on Friday 10am with the owner." />
          </Field>
          <p className="text-xs text-gray-400">
            Requested {formatDateTime(v.createdAt)}{v.source === "slot_booking" ? " · booked with the old time-slot form" : ""}. Changes are recorded in the activity log.
          </p>
        </div>

        <DialogFooter className="pt-2 gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          <Button
            type="button"
            disabled={!changed || saving}
            onClick={() => onSave({
              ...(status !== v.status ? { status } : {}),
              ...(note.trim() !== v.adminNote ? { adminNote: note.trim() } : {}),
            })}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function ViewingRequestsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;
  const ready = sessionStatus === "authenticated" && !!token;
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<"all" | ViewingStatus>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [listing, setListing] = useState<{ _id: string; title: string } | null>(null);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  // Search waits for a short pause in typing.
  useEffect(() => {
    const id = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["viewing-requests", token, status, search, from, to, listing?._id, page],
    enabled: ready,
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (status !== "all") params.set("status", status);
      if (search) params.set("search", search);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (listing) params.set("propertyId", listing._id);
      return request<ListResponse>(token, `/appointments/admin?${params.toString()}`);
    },
  });

  const mutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { status?: ViewingStatus; adminNote?: string } }) =>
      request<ViewingRequest>(token, `/appointments/admin/${id}`, "PATCH", body),
    onSuccess: (updated, { body }) => {
      toast.success(body.status ? `Marked as ${STATUS[updated.status].label.toLowerCase()}` : "Note saved");
      queryClient.invalidateQueries({ queryKey: ["viewing-requests"] });
      setOpenId(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const rows = data?.viewingRequests ?? [];
  const counts = data?.counts;
  const pagination = data?.paginationInfo;
  const opened = rows.find((r) => r._id === openId) ?? null;
  const isFiltered = !!search || !!from || !!to || !!listing;
  const changeStatus = (v: ViewingRequest, next: ViewingStatus) => mutation.mutate({ id: v._id, body: { status: next } });
  const filterListing = (v: ViewingRequest) => {
    if (!v.property) return;
    setListing({ _id: v.property._id, title: v.property.title });
    setPage(1);
  };
  const clearFilters = () => { setSearchInput(""); setSearch(""); setFrom(""); setTo(""); setListing(null); setPage(1); };

  const tabs: { value: "all" | ViewingStatus; label: string }[] = [{ value: "all", label: "All" }, ...STATUSES];

  return (
    <div className="container mx-auto py-6 md:py-8 px-3 sm:px-4">
      <div className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 md:p-6 mb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold text-gray-900">Viewing requests</h1>
          <p className="text-sm text-gray-500 mt-1">
            Renters ask for a viewing on the website. Contact them, arrange it with the owner and keep the status up to date. Owners are not notified.
          </p>
        </div>

        <div role="tablist" aria-label="Status" className="mt-5 -mx-1 overflow-x-auto">
          <div className="inline-flex gap-1 rounded-lg bg-gray-100 p-1 mx-1">
            {tabs.map((t) => (
              <button
                key={t.value}
                role="tab"
                type="button"
                aria-selected={status === t.value}
                onClick={() => { setStatus(t.value); setPage(1); }}
                className={`h-9 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors ${status === t.value ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
              >
                {t.label}
                {counts && <span className="ml-1.5 text-xs text-gray-500">{counts[t.value] ?? 0}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_170px_170px_auto] gap-3 mt-4 items-end">
          <Field label="Search">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input placeholder="Renter, email, phone or listing" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="pl-9 h-10" />
            </div>
          </Field>
          <Field label="Preferred date from">
            <Input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="h-10" />
          </Field>
          <Field label="Preferred date to">
            <Input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="h-10" />
          </Field>
          {isFiltered && (
            <Button variant="outline" className="h-10" onClick={clearFilters}>Clear filters</Button>
          )}
        </div>
        {listing && (
          <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-sky-50 px-3 py-1.5 text-sm text-sky-800">
            <span className="truncate">Listing: {listing.title || "Untitled"}</span>
            <button type="button" aria-label="Show all listings" onClick={() => { setListing(null); setPage(1); }} className="shrink-0 rounded-full p-0.5 hover:bg-sky-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {isError && <p className="text-sm text-red-600 mb-4">{(error as Error)?.message || "Could not load viewing requests"}</p>}

      {/* Mobile: cards */}
      <div className="md:hidden space-y-3">
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48 w-full rounded-xl" />)
          : rows.length === 0
            ? <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-200 p-4">No viewing requests found.</p>
            : rows.map((v) => (
              <div key={v._id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <ListingCell v={v} onFilter={filterListing} />
                  <StatusPill status={v.status} />
                </div>
                <div className="flex items-start gap-2 text-sm text-gray-700">
                  <CalendarDays className="w-4 h-4 mt-0.5 shrink-0 text-gray-400" />
                  <span>{formatDay(v.date)} · {preferredTime(v)}</span>
                </div>
                <RenterCell v={v} />
                {v.adminNote && (
                  <p className="flex items-start gap-2 text-xs text-gray-600 bg-gray-50 rounded-lg p-2 break-words">
                    <StickyNote className="w-3.5 h-3.5 mt-0.5 shrink-0" />{v.adminNote}
                  </p>
                )}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <StatusSelect value={v.status} disabled={mutation.isPending} onChange={(s) => changeStatus(v, s)} />
                  <Button variant="outline" className="h-9" onClick={() => setOpenId(v._id)}>Details &amp; note</Button>
                </div>
                <p className="text-xs text-gray-400">Requested {formatDateTime(v.createdAt)}</p>
              </div>
            ))}
      </div>

      {/* Tablet / desktop: table */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full min-w-[920px]">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left text-sm font-semibold text-[#8B8B8B]">
              <th className="px-4 py-3">REQUESTED</th>
              <th className="px-4 py-3">LISTING</th>
              <th className="px-4 py-3">RENTER</th>
              <th className="px-4 py-3">PREFERRED</th>
              <th className="px-4 py-3">STATUS</th>
              <th className="px-4 py-3">ACTIONS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}><td colSpan={6} className="px-4 py-4"><Skeleton className="h-8 w-full" /></td></tr>
              ))
              : rows.length === 0
                ? <tr><td colSpan={6} className="px-4 py-6 text-sm text-gray-500">No viewing requests found.</td></tr>
                : rows.map((v) => (
                  <tr key={v._id} className="hover:bg-gray-50 align-top">
                    <td className="px-4 py-4 text-sm text-gray-600 whitespace-nowrap">{formatDateTime(v.createdAt)}</td>
                    <td className="px-4 py-4 max-w-[240px]"><ListingCell v={v} onFilter={filterListing} /></td>
                    <td className="px-4 py-4 max-w-[220px]"><RenterCell v={v} /></td>
                    <td className="px-4 py-4 text-sm text-gray-700">
                      <p className="font-medium whitespace-nowrap">{formatDay(v.date)}</p>
                      <p className="text-gray-500">{preferredTime(v)}</p>
                    </td>
                    <td className="px-4 py-4">
                      <StatusSelect value={v.status} disabled={mutation.isPending} onChange={(s) => changeStatus(v, s)} />
                      {v.adminNote && <p className="mt-1 flex items-center gap-1 text-xs text-gray-500"><StickyNote className="w-3 h-3" />Has a note</p>}
                    </td>
                    <td className="px-4 py-4">
                      <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => setOpenId(v._id)}>Details &amp; note</Button>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-end gap-2 mt-4">
          <span className="text-sm text-gray-500 mr-2">Page {pagination.currentPage} of {pagination.totalPages}</span>
          <Button variant="outline" size="sm" disabled={!pagination.hasPrevPage} onClick={() => setPage((n) => Math.max(n - 1, 1))}>Previous</Button>
          <Button variant="outline" size="sm" disabled={!pagination.hasNextPage} onClick={() => setPage((n) => n + 1)}>Next</Button>
        </div>
      )}

      {opened && (
        <DetailsDialog
          key={opened._id}
          v={opened}
          saving={mutation.isPending}
          onClose={() => setOpenId(null)}
          onSave={(body) => mutation.mutate({ id: opened._id, body })}
        />
      )}
    </div>
  );
}
