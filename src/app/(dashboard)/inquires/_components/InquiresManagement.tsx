"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle, ExternalLink, Mail, Phone, RefreshCw, Save, Search, Send } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Inquiries from the website. Since M8 they go to the Alora team only: owners are
// never notified, and replies are sent in the name of the Alora team.

type InquiryStatus = "new" | "read" | "replied" | "closed";

interface InquiryListItem {
  _id: string;
  fullName?: string;
  email?: string;
  phone?: string;
  message?: string;
  status?: InquiryStatus;
  isInternational?: boolean;
  inquirerCountry?: string;
  createdAt?: string;
  property?: { _id: string; listingType?: "rent" | "buy"; basicInformation?: { propertyTitle?: string } } | null;
  landlord?: { firstName?: string; lastName?: string; email?: string; role?: string } | null;
  replies?: Array<{ _id: string; message: string; repliedAt: string; repliedBy?: { firstName?: string; lastName?: string } | null }>;
  adminNotes?: Array<{ _id: string; note: string; addedAt?: string; addedBy?: { firstName?: string; lastName?: string } | null }>;
}

interface InquiriesResponse {
  inquiries: InquiryListItem[];
  counts?: Record<"all" | InquiryStatus, number>;
  paginationInfo?: { currentPage: number; totalPages: number; hasNextPage: boolean; hasPrevPage: boolean };
}

const STATUSES: { value: InquiryStatus; label: string; style: string }[] = [
  { value: "new", label: "New", style: "bg-green-100 text-green-700" },
  { value: "read", label: "Read", style: "bg-sky-100 text-sky-700" },
  { value: "replied", label: "Replied", style: "bg-violet-100 text-violet-700" },
  { value: "closed", label: "Closed", style: "bg-gray-100 text-gray-600" },
];
const STATUS = Object.fromEntries(STATUSES.map((s) => [s.value, s])) as Record<InquiryStatus, (typeof STATUSES)[number]>;
const ROLE_LABEL: Record<string, string> = { LANDLORD: "Landlord", AGENCY: "Agency", AGENT: "Agent" };
const API = process.env.NEXT_PUBLIC_BACKEND_API_URL;
const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || "").replace(/\/+$/, "");
const PAGE_SIZE = 25;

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

const formatDateTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const personName = (p?: { firstName?: string; lastName?: string } | null) => [p?.firstName, p?.lastName].filter(Boolean).join(" ");

function StatusBadge({ status }: { status: InquiryStatus }) {
  const s = STATUS[status] ?? STATUS.new;
  return <span className={`text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${s.style}`}>{s.label}</span>;
}

function InfoBox({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="border border-gray-100 bg-gray-50/50 rounded-xl px-4 py-3 min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-gray-400 mb-1 font-bold">{label}</p>
      <div className="text-sm font-medium text-gray-800 break-words">{value}</div>
    </div>
  );
}

// ── Detail panel (right pane on desktop, dialog on phones and tablets) ──────

function InquiryDetail({ inquiry, token }: { inquiry: InquiryListItem; token?: string | null }) {
  const queryClient = useQueryClient();
  const [noteText, setNoteText] = useState("");
  const [replyText, setReplyText] = useState("");
  const status = (inquiry.status || "new") as InquiryStatus;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["all-inquires"] });

  const statusMutation = useMutation({
    mutationFn: (next: InquiryStatus) => request(token, `/inquiries/admin/${inquiry._id}/status`, "PATCH", { status: next }),
    onSuccess: (_d, next) => { toast.success(`Marked as ${STATUS[next].label.toLowerCase()}`); refresh(); },
    onError: (err: Error) => toast.error(err.message),
  });
  const noteMutation = useMutation({
    mutationFn: async () => {
      if (!noteText.trim()) throw new Error("Please write a note");
      return request(token, `/inquiries/admin/${inquiry._id}/notes`, "POST", { note: noteText.trim() });
    },
    onSuccess: () => { toast.success("Internal note saved"); setNoteText(""); refresh(); },
    onError: (err: Error) => toast.error(err.message),
  });
  const replyMutation = useMutation({
    mutationFn: async () => {
      if (!replyText.trim()) throw new Error("Please write a reply message");
      return request(token, `/inquiries/${inquiry._id}/reply`, "POST", { message: replyText.trim() });
    },
    onSuccess: () => { toast.success("Reply emailed to the customer"); setReplyText(""); refresh(); },
    onError: (err: Error) => toast.error(err.message),
  });

  const property = inquiry.property;
  const propertyUrl = WEBSITE_URL && property?._id ? `${WEBSITE_URL}/${property.listingType === "buy" ? "buy" : "rentals"}/${property._id}` : null;
  const history = [
    ...(inquiry.replies ?? []).map((r) => ({ id: r._id, kind: "reply" as const, text: r.message, at: r.repliedAt, by: personName(r.repliedBy) })),
    ...(inquiry.adminNotes ?? []).map((n) => ({ id: n._id, kind: "note" as const, text: n.note, at: n.addedAt, by: personName(n.addedBy) })),
  ].sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());

  return (
    <div className="space-y-4">
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3 mb-4">
          <h3 className="text-lg font-bold text-gray-800">Lead information</h3>
          <Select value={status} disabled={statusMutation.isPending} onValueChange={(v) => v && v !== status && statusMutation.mutate(v as InquiryStatus)}>
            <SelectTrigger className="!h-9 w-full sm:w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <InfoBox label="Full name" value={inquiry.fullName || "—"} />
          <InfoBox
            label="Property"
            value={propertyUrl
              ? <a href={propertyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">{property?.basicInformation?.propertyTitle || "Listing"} <ExternalLink className="w-3 h-3" /></a>
              : property?.basicInformation?.propertyTitle || "General inquiry"}
          />
          <InfoBox label="Email" value={inquiry.email ? <a href={`mailto:${inquiry.email}`} className="hover:text-sky-700 break-all">{inquiry.email}</a> : "—"} />
          <InfoBox label="Phone" value={inquiry.phone || "—"} />
          {inquiry.landlord && (
            <InfoBox label="Listing owner (team only)" value={`${ROLE_LABEL[inquiry.landlord.role || ""] ?? "Owner"}: ${personName(inquiry.landlord)}`} />
          )}
          <InfoBox label="Received" value={`${formatDateTime(inquiry.createdAt)}${inquiry.inquirerCountry ? ` · ${inquiry.inquirerCountry}` : ""}`} />
        </div>
        <div className="mt-4 p-4 bg-orange-50 border border-orange-100 rounded-xl">
          <p className="text-[10px] font-bold text-orange-400 uppercase mb-1">Customer message</p>
          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{inquiry.message || "No message provided."}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col">
          <h3 className="font-bold text-gray-800 mb-1 flex items-center gap-2"><Send className="w-4 h-4 text-blue-500" /> Reply to customer</h3>
          <p className="text-xs text-gray-500 mb-3">Sent by email from the Alora team.</p>
          <Textarea placeholder="Type your email response here…" value={replyText} onChange={(e) => setReplyText(e.target.value)} className="flex-1 min-h-[120px] mb-3" />
          <Button onClick={() => replyMutation.mutate()} disabled={replyMutation.isPending} className="w-full">
            {replyMutation.isPending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send reply
          </Button>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col">
          <h3 className="font-bold text-gray-800 mb-1 flex items-center gap-2"><Save className="w-4 h-4 text-emerald-500" /> Internal note</h3>
          <p className="text-xs text-gray-500 mb-3">Only the Alora team sees notes.</p>
          <Textarea placeholder="Private notes for the team…" value={noteText} onChange={(e) => setNoteText(e.target.value)} className="flex-1 min-h-[120px] mb-3" />
          <Button variant="outline" onClick={() => noteMutation.mutate()} disabled={noteMutation.isPending} className="w-full">
            {noteMutation.isPending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} Save note
          </Button>
        </div>
      </div>

      {history.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 shadow-sm">
          <h3 className="font-bold text-gray-800 mb-3">History</h3>
          <ul className="space-y-3">
            {history.map((h) => (
              <li key={`${h.kind}-${h.id}`} className={`p-3 rounded-lg border ${h.kind === "reply" ? "bg-blue-50/40 border-blue-100" : "bg-emerald-50/40 border-emerald-100"}`}>
                <p className={`text-[11px] font-bold uppercase ${h.kind === "reply" ? "text-blue-600" : "text-emerald-600"}`}>
                  {h.kind === "reply" ? "Reply sent" : "Internal note"}{h.by ? ` · ${h.by}` : ""}
                </p>
                <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{h.text}</p>
                {h.at && <p className="text-[10px] text-gray-400 mt-1">{formatDateTime(h.at)}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

function InquiresManagement() {
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;

  const [status, setStatus] = useState<"all" | InquiryStatus>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["all-inquires", token, status, search, page],
    enabled: sessionStatus === "authenticated" && !!token,
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (status !== "all") params.set("status", status);
      if (search) params.set("search", search);
      return request<InquiriesResponse>(token, `/inquiries/admin/all?${params.toString()}`);
    },
  });

  const inquiries = useMemo(() => data?.inquiries ?? [], [data]);
  const counts = data?.counts;
  const pagination = data?.paginationInfo;

  // Desktop shows the first inquiry by default.
  useEffect(() => {
    if (inquiries.length && !inquiries.some((i) => i._id === selectedId)) setSelectedId(inquiries[0]._id);
  }, [inquiries, selectedId]);
  const selected = inquiries.find((i) => i._id === selectedId) ?? null;

  const open = (id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) setMobileOpen(true);
  };

  const tabs: { value: "all" | InquiryStatus; label: string }[] = [{ value: "all", label: "All" }, ...STATUSES];

  return (
    <div className="container mx-auto py-6 md:py-8 px-3 sm:px-4">
      <div className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 md:p-6 mb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold text-gray-900">Inquiries</h1>
            <p className="text-sm text-gray-500 mt-1">Questions from the website. They come to the Alora team only; owners are not notified.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} aria-label="Refresh" className="shrink-0">
            <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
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
        <div className="relative mt-4 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input placeholder="Name, email, phone or listing" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className="pl-9 h-10" aria-label="Search inquiries" />
        </div>
      </div>

      {isError && <p className="text-sm text-red-600 mb-4">{(error as Error)?.message || "Could not load inquiries"}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 lg:gap-6 items-start">
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-120px)] lg:overflow-y-auto">
          {isLoading ? (
            <div className="p-4 space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
          ) : inquiries.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">No inquiries found.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {inquiries.map((inquiry) => (
                <li key={inquiry._id}>
                  <button
                    type="button"
                    onClick={() => open(inquiry._id)}
                    className={`w-full text-left p-4 transition-colors ${selectedId === inquiry._id ? "lg:bg-blue-50/60 lg:border-r-4 lg:border-blue-500" : ""} hover:bg-gray-50`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-1.5">
                      <span className="text-sm font-bold text-gray-900 break-words min-w-0">{inquiry.fullName || "N/A"}</span>
                      <StatusBadge status={(inquiry.status || "new") as InquiryStatus} />
                    </div>
                    <p className="text-xs text-gray-600 truncate">{inquiry.property?.basicInformation?.propertyTitle || "General inquiry"}</p>
                    <div className="mt-1 text-xs text-gray-500 space-y-0.5">
                      {inquiry.email && <p className="flex items-center gap-1.5 break-all"><Mail className="w-3 h-3 shrink-0" />{inquiry.email}</p>}
                      {inquiry.phone && <p className="flex items-center gap-1.5"><Phone className="w-3 h-3 shrink-0" />{inquiry.phone}</p>}
                      <p className="text-gray-400">{formatDateTime(inquiry.createdAt)}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 border-t p-3">
              <Button variant="outline" size="sm" disabled={!pagination.hasPrevPage} onClick={() => setPage((n) => Math.max(n - 1, 1))}>Previous</Button>
              <span className="text-xs text-gray-500">Page {pagination.currentPage} of {pagination.totalPages}</span>
              <Button variant="outline" size="sm" disabled={!pagination.hasNextPage} onClick={() => setPage((n) => n + 1)}>Next</Button>
            </div>
          )}
        </div>

        <div className="hidden lg:block">
          {selected ? (
            <InquiryDetail key={selected._id} inquiry={selected} token={token} />
          ) : (
            <div className="h-64 flex items-center justify-center border-2 border-dashed border-gray-200 rounded-3xl text-gray-400 text-sm">
              Select an inquiry to view details and respond.
            </div>
          )}
        </div>
      </div>

      {selected && mobileOpen && (
        <Dialog open onOpenChange={(o) => !o && setMobileOpen(false)}>
          <DialogContent className="lg:hidden max-w-[calc(100vw-1.5rem)] sm:max-w-xl max-h-[90vh] overflow-y-auto p-3 sm:p-6 bg-gray-50">
            <DialogHeader>
              <DialogTitle>Inquiry</DialogTitle>
              <DialogDescription>{selected.fullName}</DialogDescription>
            </DialogHeader>
            <InquiryDetail key={selected._id} inquiry={selected} token={token} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default InquiresManagement;
