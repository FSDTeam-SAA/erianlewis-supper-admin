"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Power, PowerOff, Search, Trash2, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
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
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { OwnerPicker, OwnerOption, OwnerRolePill } from "@/components/shared/OwnerPicker";
import { ViewListingModal } from "./ViewListingModal";

type ListingStatus = "active" | "disabled" | "draft";

interface ApiProperty {
  _id: string;
  basicInformation?: { propertyTitle?: string; details?: string; monthlyRent?: number; preferredCurrency?: string };
  address?: { cityTown?: string; island?: { _id: string; name: string } | null };
  createdBy?: { email?: string } | null;
  owner?: { _id: string; name: string; role: OwnerOption["role"] } | null;
  listingType?: "rent" | "buy";
  status?: ListingStatus;
  views?: number;
  photos?: { url: string }[];
}

interface ListingsResponse {
  properties: ApiProperty[];
  paginationInfo: { currentPage: number; totalPages: number; totalData: number; hasNextPage: boolean; hasPrevPage: boolean };
}

interface Listing {
  id: string;
  title: string;
  details: string;
  island: string;
  owner: ApiProperty["owner"];
  ownerEmail: string;
  type: string;
  price: string;
  status: ListingStatus;
  views: number;
  thumbnail?: string;
}

type Confirm =
  | { kind: "delete"; ids: string[]; label: string }
  | { kind: "status"; ids: string[]; label: string; action: "enable" | "disable" }
  | { kind: "owner"; listing: Listing }
  | null;

const STATUS_LABEL: Record<ListingStatus, string> = { active: "Published", disabled: "Suspended", draft: "Draft" };
const STATUS_STYLE: Record<ListingStatus, string> = {
  active: "bg-green-100 text-green-700",
  disabled: "bg-gray-200 text-gray-600",
  draft: "bg-yellow-100 text-yellow-700",
};

function StatusBadge({ status }: { status: ListingStatus }) {
  return <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

const formatPrice = (amount?: number, currency?: string, rent?: boolean) => {
  if (amount === undefined || amount === null) return "—";
  const value = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(amount);
  return `${currency || "USD"} ${value}${rent ? " / mo" : ""}`;
};

export default function ListingPage() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;
  const ready = sessionStatus === "authenticated" && !!token;
  const queryClient = useQueryClient();
  const API = process.env.NEXT_PUBLIC_BACKEND_API_URL;

  const [search, setSearch] = useState("");
  const [island, setIsland] = useState("all");
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState<OwnerOption | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState("25");
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [newOwner, setNewOwner] = useState<OwnerOption | null>(null);

  const resetPage = () => { setPage(1); setSelected([]); };

  const { data: islands = [] } = useQuery({
    queryKey: ["island-options", token],
    enabled: ready,
    queryFn: async () => {
      const res = await fetch(`${API}/islands`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json().catch(() => null);
      return ((json?.data?.islands || []) as { _id: string; name: string }[]).slice().sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["listing-data", token, page, perPage, search, island, status, type, ownerFilter?._id],
    enabled: ready,
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: perPage });
      if (search.trim()) params.set("search", search.trim());
      if (island !== "all") params.set("island", island);
      if (status !== "all") params.set("status", status);
      if (type !== "all") params.set("listingType", type);
      if (ownerFilter) params.set("owner", ownerFilter._id);
      const res = await fetch(`${API}/rental-properties/admin/all?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.status) throw new Error(json?.message || "Could not load listings");
      return json.data as ListingsResponse;
    },
  });

  const call = async (path: string, method: string, body?: unknown) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.status) throw new Error(json?.message || "Something went wrong");
    return json;
  };

  const action = useMutation({
    mutationFn: async (c: NonNullable<Confirm>) => {
      if (c.kind === "owner") {
        if (!newOwner) throw new Error("Choose the new owner.");
        return call(`/rental-properties/admin/${c.listing.id}/owner`, "PUT", { ownerId: newOwner._id });
      }
      const verb = c.kind === "delete" ? "delete" : c.action;
      if (c.ids.length === 1) {
        return c.kind === "delete"
          ? call(`/rental-properties/admin/${c.ids[0]}`, "DELETE")
          : call(`/rental-properties/admin/${c.ids[0]}/${verb}`, "PUT");
      }
      return call(`/rental-properties/admin/bulk/${verb}`, c.kind === "delete" ? "DELETE" : "PUT", { ids: c.ids });
    },
    onSuccess: (_d, c) => {
      const messages = {
        delete: "Deleted",
        status: c.kind === "status" && c.action === "enable" ? "Published" : "Suspended",
        owner: "Owner changed",
      } as const;
      toast.success(messages[c.kind]);
      setConfirm(null);
      setNewOwner(null);
      setSelected([]);
      queryClient.invalidateQueries({ queryKey: ["listing-data"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const listings: Listing[] = useMemo(() => (data?.properties || []).map((item) => ({
    id: item._id,
    title: item.basicInformation?.propertyTitle || "Untitled",
    details: item.basicInformation?.details || "",
    island: item.address?.island?.name || "—",
    owner: item.owner,
    ownerEmail: item.createdBy?.email || "",
    type: item.listingType === "buy" ? "Sale" : "Rental",
    price: formatPrice(item.basicInformation?.monthlyRent, item.basicInformation?.preferredCurrency, item.listingType !== "buy"),
    status: (item.status === "disabled" || item.status === "draft" ? item.status : "active") as ListingStatus,
    views: item.views ?? 0,
    thumbnail: item.photos?.[0]?.url,
  })), [data?.properties]);

  const pagination = data?.paginationInfo;
  const allSelected = listings.length > 0 && listings.every((l) => selected.includes(l.id));
  const toggleAll = () => setSelected(allSelected ? [] : listings.map((l) => l.id));
  const toggleOne = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const isFiltered = !!search || island !== "all" || status !== "all" || type !== "all" || !!ownerFilter;

  const OwnerCell = ({ l }: { l: Listing }) => (
    l.owner ? (
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#1C1C1C] break-words">{l.owner.name}</p>
        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          <OwnerRolePill role={l.owner.role} />
          {l.ownerEmail && <span className="text-xs text-gray-500 break-all">{l.ownerEmail}</span>}
        </div>
      </div>
    ) : <span className="text-sm text-gray-400">No owner</span>
  );

  const Actions = ({ l }: { l: Listing }) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <ViewListingModal id={l.id} />
      <button onClick={() => router.push(`/listing/edit-listing/${l.id}`)} className="text-sky-700 font-semibold text-sm hover:underline">Edit</button>
      <button onClick={() => { setNewOwner(null); setConfirm({ kind: "owner", listing: l }); }} className="text-gray-700 font-semibold text-sm hover:underline">Change owner</button>
      <button
        onClick={() => setConfirm({ kind: "status", ids: [l.id], label: l.title, action: l.status === "disabled" ? "enable" : "disable" })}
        className={`font-semibold text-sm hover:underline ${l.status === "disabled" ? "text-green-700" : "text-orange-600"}`}
      >
        {l.status === "disabled" ? "Unsuspend" : "Suspend"}
      </button>
      <button onClick={() => setConfirm({ kind: "delete", ids: [l.id], label: l.title })} className="text-red-600 font-semibold text-sm hover:underline">Delete</button>
    </div>
  );

  const Thumb = ({ l }: { l: Listing }) => (
    l.thumbnail
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={l.thumbnail} alt="" className="w-14 h-14 rounded-lg object-cover border border-gray-200 shrink-0 bg-gray-100" />
      : <div className="w-14 h-14 rounded-lg bg-gray-100 border border-gray-200 shrink-0" />
  );

  return (
    <div className="container mx-auto py-6 md:py-8 px-3 sm:px-4">
      <div className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 md:p-6 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold text-gray-900">Listings</h1>
            <p className="text-sm text-gray-400 mt-1">
              {pagination?.totalData ?? 0} total &nbsp;•&nbsp; Page {pagination?.currentPage ?? 1} of {Math.max(pagination?.totalPages ?? 1, 1)}
            </p>
          </div>
          <Button asChild className="h-10 self-start">
            <Link href="/listing/create"><Plus className="w-4 h-4" /> Add listing</Link>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 mt-5 items-end">
          <div className="sm:col-span-2 lg:col-span-2">
            <label className="block">
              <span className="text-xs text-gray-500 mb-1 block">Search</span>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input placeholder="Title, details or island" value={search} onChange={(e) => { setSearch(e.target.value); resetPage(); }} className="pl-9 h-10" />
              </div>
            </label>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <OwnerPicker value={ownerFilter} onChange={(o) => { setOwnerFilter(o); resetPage(); }} label="Owner" placeholder="Any owner" />
          </div>
          <label className="block">
            <span className="text-xs text-gray-500 mb-1 block">Island</span>
            <Select value={island} onValueChange={(v) => { setIsland(v); resetPage(); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All islands</SelectItem>
                {islands.map((i) => <SelectItem key={i._id} value={i._id}>{i.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-500 mb-1 block">Status</span>
            <Select value={status} onValueChange={(v) => { setStatus(v); resetPage(); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Published</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="disabled">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-500 mb-1 block">Type</span>
            <Select value={type} onValueChange={(v) => { setType(v); resetPage(); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="rent">Rental</SelectItem>
                <SelectItem value="buy">Sale</SelectItem>
              </SelectContent>
            </Select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          {isFiltered ? (
            <Button variant="outline" className="h-9" onClick={() => { setSearch(""); setIsland("all"); setStatus("all"); setType("all"); setOwnerFilter(null); resetPage(); }}>
              Clear filters
            </Button>
          ) : <span />}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-500">Per page</span>
            <Select value={perPage} onValueChange={(v) => { setPerPage(v); resetPage(); }}>
              <SelectTrigger className="!h-9 w-20"><SelectValue /></SelectTrigger>
              <SelectContent>{["10", "25", "50", "100"].map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-9" disabled={!pagination?.hasPrevPage} onClick={() => { setPage((p) => Math.max(p - 1, 1)); setSelected([]); }}>Previous</Button>
            <Button variant="outline" size="sm" className="h-9" disabled={!pagination?.hasNextPage} onClick={() => { setPage((p) => p + 1); setSelected([]); }}>Next</Button>
          </div>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span className="text-sm font-semibold text-sky-900">{selected.length} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="h-9 text-green-700" onClick={() => setConfirm({ kind: "status", ids: selected, label: `${selected.length} listings`, action: "enable" })}>
              <Power className="w-4 h-4" /> Publish
            </Button>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setConfirm({ kind: "status", ids: selected, label: `${selected.length} listings`, action: "disable" })}>
              <PowerOff className="w-4 h-4" /> Suspend
            </Button>
            <Button size="sm" className="h-9 bg-red-600 hover:bg-red-700 text-white" onClick={() => setConfirm({ kind: "delete", ids: selected, label: `${selected.length} listings` })}>
              <Trash2 className="w-4 h-4" /> Delete
            </Button>
            <Button variant="ghost" size="sm" className="h-9 w-9 p-0" aria-label="Clear selection" onClick={() => setSelected([])}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {isError && <p className="text-sm text-red-600 mb-4">Could not load listings.</p>}

      {/* Mobile: cards */}
      <div className="md:hidden space-y-3">
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48 w-full rounded-xl" />)
          : listings.length === 0
            ? <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-200 p-4">No listings found.</p>
            : listings.map((l) => (
              <div key={l.id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Checkbox checked={selected.includes(l.id)} onCheckedChange={() => toggleOne(l.id)} aria-label={`Select ${l.title}`} className="mt-1" />
                  <Thumb l={l} />
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 break-words">{l.title}</p>
                    <p className="text-sm text-gray-500">{l.island} · {l.type}</p>
                    <p className="text-sm font-medium text-gray-900 mt-0.5">{l.price}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={l.status} />
                  <span className="text-xs text-gray-500">{l.views} views</span>
                </div>
                <OwnerCell l={l} />
                <Actions l={l} />
              </div>
            ))}
      </div>

      {/* Tablet / desktop: table */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full min-w-[1000px]">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs font-semibold text-[#8B8B8B] tracking-wide">
              <th className="w-10 px-4 py-3"><Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Select all" /></th>
              <th className="px-4 py-3">PROPERTY</th>
              <th className="px-4 py-3">OWNER</th>
              <th className="px-4 py-3">ISLAND</th>
              <th className="px-4 py-3">TYPE</th>
              <th className="px-4 py-3">PRICE</th>
              <th className="px-4 py-3">STATUS</th>
              <th className="px-4 py-3">VIEWS</th>
              <th className="px-4 py-3">ACTIONS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading
              ? Array.from({ length: 5 }).map((_, i) => <tr key={i}><td colSpan={9} className="p-4"><Skeleton className="h-12 w-full" /></td></tr>)
              : listings.length === 0
                ? <tr><td colSpan={9} className="p-10 text-center text-gray-400">No listings found.</td></tr>
                : listings.map((l) => (
                  <tr key={l.id} className="hover:bg-gray-50 align-top">
                    <td className="px-4 py-4"><Checkbox checked={selected.includes(l.id)} onCheckedChange={() => toggleOne(l.id)} aria-label={`Select ${l.title}`} /></td>
                    <td className="px-4 py-4">
                      <div className="flex items-start gap-3 max-w-[320px]">
                        <Thumb l={l} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1C1C1C] break-words">{l.title}</p>
                          {l.details && <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{l.details}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 max-w-[220px]"><OwnerCell l={l} /></td>
                    <td className="px-4 py-4 text-sm text-[#1C1C1C]">{l.island}</td>
                    <td className="px-4 py-4 text-sm text-[#1C1C1C]">{l.type}</td>
                    <td className="px-4 py-4 text-sm text-[#1C1C1C] whitespace-nowrap">{l.price}</td>
                    <td className="px-4 py-4"><StatusBadge status={l.status} /></td>
                    <td className="px-4 py-4 text-sm text-[#1C1C1C]">{l.views}</td>
                    <td className="px-4 py-4 min-w-[220px]"><Actions l={l} /></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!confirm}
        pending={action.isPending}
        onOpenChange={(o) => { if (!o) { setConfirm(null); setNewOwner(null); } }}
        onConfirm={() => confirm && action.mutate(confirm)}
        destructive={confirm?.kind === "delete"}
        title={
          confirm?.kind === "delete" ? "Delete listing?"
            : confirm?.kind === "owner" ? "Change owner"
              : confirm?.kind === "status" && confirm.action === "enable" ? "Publish listing?" : "Suspend listing?"
        }
        confirmLabel={confirm?.kind === "delete" ? "Delete" : confirm?.kind === "owner" ? "Change owner" : confirm?.kind === "status" && confirm.action === "enable" ? "Publish" : "Suspend"}
        description={
          confirm?.kind === "delete" ? `${confirm.label} will be deleted permanently, with its photos. A copy is kept in the activity log.`
            : confirm?.kind === "owner" ? `Move "${confirm.listing.title}" to another landlord, agency or agent.`
              : confirm?.kind === "status" && confirm.action === "enable" ? `${confirm.label} will be visible on the website.`
                : confirm?.kind === "status" ? `${confirm.label} will be hidden from the website. The owner cannot publish it again.` : undefined
        }
      >
        {confirm?.kind === "owner" && (
          <OwnerPicker value={newOwner} onChange={setNewOwner} label="New owner" excludeId={confirm.listing.owner?._id} />
        )}
      </ConfirmDialog>
    </div>
  );
}
