"use client";

import React, { useMemo, useRef, useState } from "react";
import { ExternalLink, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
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

// ── Types ───────────────────────────────────────────────────────────────────

type OwnerRole = "LANDLORD" | "AGENCY" | "AGENT";

interface Ref { _id: string; name: string | null; slug?: string | null }

export interface OwnerProfile {
  _id: string;
  role: OwnerRole;
  displayName: string;
  firstName: string;
  lastName: string;
  agencyName: string;
  email: string;
  phone: string;
  bio: string;
  slug: string | null;
  badge: string;
  pricingTier: string | null;
  websiteUrl: string;
  logo: string;
  profileImage: string;
  agency: Ref | null;
  islands: Ref[];
  loginEnabled: boolean;
  accountStatus: string | null;
  listingCount: number;
  agentCount: number;
  createdAt: string;
}

interface ProfilesResponse {
  profiles: OwnerProfile[];
  paginationInfo: { currentPage: number; totalPages: number; totalData: number; hasNextPage: boolean; hasPrevPage: boolean };
}

interface Options { roles: OwnerRole[]; pricingTiers: { value: string; label: string }[] }
interface IslandOption { _id: string; name: string }

type Dialogs = { type: "create" } | { type: "edit"; profile: OwnerProfile } | { type: "delete"; profile: OwnerProfile } | null;

const TABS: { role: OwnerRole; label: string; singular: string }[] = [
  { role: "LANDLORD", label: "Landlords", singular: "landlord" },
  { role: "AGENCY", label: "Agencies", singular: "agency" },
  { role: "AGENT", label: "Agents", singular: "agent" },
];
const ROLE_LABEL: Record<OwnerRole, string> = { LANDLORD: "Landlord", AGENCY: "Agency", AGENT: "Agent" };
const ROLE_STYLE: Record<OwnerRole, string> = {
  LANDLORD: "bg-amber-100 text-amber-700",
  AGENCY: "bg-violet-100 text-violet-700",
  AGENT: "bg-sky-100 text-sky-700",
};
const PUBLIC_PATH: Partial<Record<OwnerRole, string>> = { AGENCY: "agencies", AGENT: "agents" };
const WEBSITE_URL = (process.env.NEXT_PUBLIC_WEBSITE_URL || "").replace(/\/+$/, "");

// ── Helpers ─────────────────────────────────────────────────────────────────

const API = process.env.NEXT_PUBLIC_BACKEND_API_URL;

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

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="block">
        <span className="text-xs text-gray-500 mb-1 block">{label}</span>
        {children}
      </label>
      {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

function Avatar({ profile }: { profile: OwnerProfile }) {
  const src = profile.logo || profile.profileImage;
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0 bg-white" />
  ) : (
    <div className="w-10 h-10 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center text-sm font-semibold shrink-0">
      {initials(profile.displayName)}
    </div>
  );
}

function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${className}`}>{children}</span>;
}

function Badges({ profile, tierLabel }: { profile: OwnerProfile; tierLabel: (v: string | null) => string | null }) {
  const tier = tierLabel(profile.pricingTier);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Pill className={ROLE_STYLE[profile.role]}>{ROLE_LABEL[profile.role]}</Pill>
      {profile.badge && <Pill className="bg-orange-100 text-orange-700">{profile.badge}</Pill>}
      {tier && <Pill className="bg-gray-100 text-gray-700">{tier}</Pill>}
      {profile.accountStatus === "suspended" && <Pill className="bg-red-100 text-red-700">Suspended</Pill>}
      {profile.accountStatus === "pending_payment" && <Pill className="bg-yellow-100 text-yellow-700">Pending activation</Pill>}
    </div>
  );
}

const loginText = (p: OwnerProfile) => (p.loginEnabled ? "Has a login" : "Profile only (no login)");

function PublicLink({ profile }: { profile: OwnerProfile }) {
  const path = PUBLIC_PATH[profile.role];
  if (!path || !profile.slug) return null;
  const text = `/${path}/${profile.slug}`;
  if (!WEBSITE_URL) return <span className="text-xs text-gray-400 break-all">{text}</span>;
  return (
    <a href={`${WEBSITE_URL}${text}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-sky-700 hover:underline break-all">
      {text} <ExternalLink className="w-3 h-3 shrink-0" />
    </a>
  );
}

// ── Form ────────────────────────────────────────────────────────────────────

interface FormValues {
  role: OwnerRole;
  agencyName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  agencyId: string;
  badge: string;
  pricingTier: string;
  websiteUrl: string;
  logo: string;
  slug: string;
  bio: string;
  islands: string[];
}

const NONE = "none";

const toFormValues = (role: OwnerRole, p?: OwnerProfile): FormValues => ({
  role: p?.role ?? role,
  agencyName: p?.agencyName ?? "",
  firstName: p?.firstName ?? "",
  lastName: p?.lastName ?? "",
  email: p?.email ?? "",
  phone: p?.phone ?? "",
  agencyId: p?.agency?._id ?? NONE,
  badge: p?.badge ?? "",
  pricingTier: p?.pricingTier ?? NONE,
  websiteUrl: p?.websiteUrl ?? "",
  logo: p?.logo ?? "",
  slug: p?.slug ?? "",
  bio: p?.bio ?? "",
  islands: p?.islands.map((i) => i._id) ?? [],
});

function ProfileForm({
  initial, editing, options, agencies, islands, submitting, onSubmit, onCancel, onUploadLogo,
}: {
  initial: FormValues;
  editing: OwnerProfile | null;
  options?: Options;
  agencies: OwnerProfile[];
  islands: IslandOption[];
  submitting: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
  onCancel: () => void;
  onUploadLogo: (file: File) => Promise<string>;
}) {
  const [v, setV] = useState<FormValues>(initial);
  const [uploading, setUploading] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);

  const uploadLogo = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file");
    if (file.size > 5 * 1024 * 1024) return toast.error("Logo must be 5 MB or smaller");
    setUploading(true);
    try {
      const url = await onUploadLogo(file);
      setV((prev) => ({ ...prev, logo: url }));
      toast.success("Logo uploaded");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUploading(false);
      if (logoInput.current) logoInput.current.value = "";
    }
  };
  const set = (key: keyof FormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((prev) => ({ ...prev, [key]: e.target.value }));
  const hasPublicPage = v.role === "AGENCY" || v.role === "AGENT";
  const agencyOptions = agencies.filter((a) => a._id !== editing?._id);

  const toggleIsland = (id: string) =>
    setV((prev) => ({ ...prev, islands: prev.islands.includes(id) ? prev.islands.filter((x) => x !== id) : [...prev.islands, id] }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (v.role === "AGENCY" && !v.agencyName.trim()) return toast.error("Agency name is required");
    if (!v.firstName.trim() || !v.lastName.trim()) return toast.error("Contact first and last name are required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return toast.error("Enter a valid email");
    onSubmit({
      role: v.role,
      agencyName: v.role === "AGENCY" ? v.agencyName.trim() : editing ? v.agencyName.trim() : undefined,
      firstName: v.firstName.trim(),
      lastName: v.lastName.trim(),
      email: v.email.trim(),
      phone: v.phone.trim(),
      agencyId: v.role === "AGENT" ? (v.agencyId === NONE ? null : v.agencyId) : null,
      badge: v.badge.trim(),
      pricingTier: v.pricingTier === NONE ? null : v.pricingTier,
      websiteUrl: v.websiteUrl.trim(),
      logo: v.logo.trim(),
      slug: hasPublicPage ? v.slug.trim().toLowerCase() || undefined : undefined,
      bio: v.bio.trim(),
      islands: v.islands,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Field
        label="Type"
        hint={editing && editing.role === "AGENCY" && editing.agentCount > 0 && v.role !== "AGENCY"
          ? "Unlink this agency's agents before changing its type." : undefined}
      >
        <Select value={v.role} onValueChange={(role) => setV((prev) => ({ ...prev, role: role as OwnerRole }))}>
          <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="LANDLORD">Landlord</SelectItem>
            <SelectItem value="AGENCY">Agency</SelectItem>
            <SelectItem value="AGENT">Agent</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      {v.role === "AGENCY" && (
        <Field label="Agency name (shown on the website)">
          <Input value={v.agencyName} onChange={set("agencyName")} autoComplete="off" className="h-10" />
        </Field>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={v.role === "AGENCY" ? "Contact first name" : "First name"}>
          <Input value={v.firstName} onChange={set("firstName")} autoComplete="off" className="h-10" />
        </Field>
        <Field label={v.role === "AGENCY" ? "Contact last name" : "Last name"}>
          <Input value={v.lastName} onChange={set("lastName")} autoComplete="off" className="h-10" />
        </Field>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Email" hint={editing?.loginEnabled ? "This account signs in with this email." : "Contact email; not shown on the website."}>
          <Input type="email" value={v.email} onChange={set("email")} autoComplete="off" className="h-10" />
        </Field>
        <Field label="Phone (optional)">
          <Input value={v.phone} onChange={set("phone")} autoComplete="off" className="h-10" />
        </Field>
      </div>

      {v.role === "AGENT" && (
        <Field label="Agency (optional)" hint="The agent's listings also appear on the agency's page.">
          <Select value={v.agencyId} onValueChange={(agencyId) => { if (agencyId) setV((prev) => ({ ...prev, agencyId })); }}>
            <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>No agency (independent)</SelectItem>
              {agencyOptions.map((a) => <SelectItem key={a._id} value={a._id}>{a.displayName}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Badge (optional)" hint='Short label on the website, e.g. "Top agency".'>
          <Input value={v.badge} onChange={set("badge")} maxLength={40} autoComplete="off" className="h-10" />
        </Field>
        <Field label="Pricing tier" hint="Stored for your records only.">
          <Select value={v.pricingTier} onValueChange={(pricingTier) => setV((prev) => ({ ...prev, pricingTier }))}>
            <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>None</SelectItem>
              {(options?.pricingTiers ?? []).map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field label="Website (optional)" hint="Linked from the public profile page.">
        <Input value={v.websiteUrl} onChange={set("websiteUrl")} placeholder="https://example.com" autoComplete="off" className="h-10" />
      </Field>
      <Field
        label="Logo (optional)"
        hint={editing ? "Upload an image (up to 5 MB) or paste an image address." : "Paste an image address, or upload a file after the profile is created."}
      >
        <div className="flex items-center gap-2">
          <Input value={v.logo} onChange={set("logo")} placeholder="https://…/logo.png" autoComplete="off" className="h-10 min-w-0" />
          {/^https?:\/\//i.test(v.logo) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.logo} alt="" className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0" />
          )}
        </div>
      </Field>
      {editing && (
        <div>
          <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
          <Button type="button" variant="outline" className="h-9" disabled={uploading} onClick={() => logoInput.current?.click()}>
            <Upload className="w-4 h-4" /> {uploading ? "Uploading…" : "Upload logo"}
          </Button>
        </div>
      )}
      {hasPublicPage && (
        <Field label="Profile address" hint={`Website page: /${v.role === "AGENCY" ? "agencies" : "agents"}/${v.slug || "…"} — leave empty to create it from the name. Changing it breaks old links.`}>
          <Input value={v.slug} onChange={set("slug")} placeholder="created from the name" autoComplete="off" className="h-10" />
        </Field>
      )}
      <Field label="About (optional)">
        <Textarea value={v.bio} onChange={set("bio")} rows={3} maxLength={2000} />
      </Field>
      {islands.length > 0 && (
        <div>
          <span className="text-xs text-gray-500 mb-1 block">Islands (optional)</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto rounded-lg border border-gray-200 p-2">
            {islands.map((i) => (
              <label key={i._id} className="flex items-center gap-2 text-sm text-gray-700 px-1 py-0.5 cursor-pointer">
                <input type="checkbox" checked={v.islands.includes(i._id)} onChange={() => toggleIsland(i._id)} className="size-4 accent-gray-900" />
                <span className="truncate">{i.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {!editing && (
        <p className="text-xs text-gray-500 bg-gray-50 rounded-lg p-3">
          New profiles are managed by the Alora team and cannot sign in.
        </p>
      )}
      <DialogFooter className="pt-2 gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : editing ? "Save changes" : "Create profile"}</Button>
      </DialogFooter>
    </form>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function OwnerProfilesPage() {
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;
  const ready = sessionStatus === "authenticated" && !!token;
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<OwnerRole>("AGENCY");
  const [search, setSearch] = useState("");
  const [tier, setTier] = useState("all");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const close = () => setDialog(null);
  const tabInfo = TABS.find((t) => t.role === tab)!;

  const { data: options } = useQuery({
    queryKey: ["owner-profile-options", token],
    enabled: ready,
    staleTime: 10 * 60 * 1000,
    queryFn: () => request<Options>(token, "/owner-profiles/options"),
  });
  const { data: islands = [] } = useQuery({
    queryKey: ["island-options", token],
    enabled: ready,
    queryFn: async () => (await request<{ islands: IslandOption[] }>(token, "/islands")).islands ?? [],
  });
  const { data: agenciesData } = useQuery({
    queryKey: ["owner-profiles", "agency-options", token],
    enabled: ready,
    queryFn: () => request<ProfilesResponse>(token, "/owner-profiles?role=AGENCY&limit=200"),
  });
  const agencies = agenciesData?.profiles ?? [];

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["owner-profiles", token, tab, page, search, tier],
    enabled: ready,
    queryFn: () => {
      const params = new URLSearchParams({ role: tab, page: String(page), limit: "25" });
      if (search.trim()) params.set("search", search.trim());
      if (tier !== "all") params.set("pricingTier", tier);
      return request<ProfilesResponse>(token, `/owner-profiles?${params.toString()}`);
    },
  });

  const mutation = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body?: unknown; success: string }) =>
      request<OwnerProfile>(token, path, method, body),
    onSuccess: (_d, vars) => {
      toast.success(vars.success);
      queryClient.invalidateQueries({ queryKey: ["owner-profiles"] });
      queryClient.invalidateQueries({ queryKey: ["account"] });
      close();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const tierLabel = useMemo(() => {
    const labels = new Map((options?.pricingTiers ?? []).map((t) => [t.value, t.label]));
    return (value: string | null) => (value ? labels.get(value) ?? value : null);
  }, [options]);

  const profiles = data?.profiles ?? [];
  const pagination = data?.paginationInfo;
  const isFiltered = !!search || tier !== "all";

  const relation = (p: OwnerProfile) => {
    if (p.role === "AGENCY") return `${p.agentCount} agent${p.agentCount === 1 ? "" : "s"}`;
    if (p.role === "AGENT") return p.agency?.name ? `Agency: ${p.agency.name}` : "Independent";
    return p.islands.map((i) => i.name).filter(Boolean).join(", ") || "—";
  };

  const actions = (p: OwnerProfile) => (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => setDialog({ type: "edit", profile: p })}>
        <Pencil className="w-4 h-4" /> Edit
      </Button>
      <Button variant="outline" className="h-9 px-3 text-sm text-red-600 hover:text-red-700" onClick={() => setDialog({ type: "delete", profile: p })}>
        <Trash2 className="w-4 h-4" /> Delete
      </Button>
    </div>
  );

  return (
    <div className="container mx-auto py-6 md:py-8 px-3 sm:px-4">
      <div className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 md:p-6 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold text-gray-900">Landlords, agencies &amp; agents</h1>
            <p className="text-sm text-gray-500 mt-1">
              Profiles that own listings. Agencies and agents get a public page on the website.
            </p>
          </div>
          <Button onClick={() => setDialog({ type: "create" })} className="h-10 self-start">
            <Plus className="w-4 h-4" /> Add {tabInfo.singular}
          </Button>
        </div>

        <div role="tablist" aria-label="Profile type" className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-1 sm:inline-grid sm:w-auto">
          {TABS.map((t) => (
            <button
              key={t.role}
              role="tab"
              type="button"
              aria-selected={tab === t.role}
              onClick={() => { setTab(t.role); setPage(1); }}
              className={`h-9 rounded-md px-3 sm:px-5 text-sm font-medium transition-colors ${tab === t.role ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px] lg:grid-cols-[1fr_200px_auto] gap-3 mt-4 items-end">
          <Field label="Search">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder={tab === "AGENCY" ? "Agency, contact or email" : "Name or email"}
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="pl-9 h-10"
              />
            </div>
          </Field>
          <Field label="Pricing tier">
            <Select value={tier} onValueChange={(value) => { setTier(value); setPage(1); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tiers</SelectItem>
                {(options?.pricingTiers ?? []).map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          {isFiltered && (
            <Button variant="outline" className="h-10" onClick={() => { setSearch(""); setTier("all"); setPage(1); }}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {isError && <p className="text-sm text-red-600 mb-4">{(error as Error)?.message || "Could not load profiles"}</p>}

      {/* Mobile: cards */}
      <div className="md:hidden space-y-3">
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-44 w-full rounded-xl" />)
          : profiles.length === 0
            ? <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-200 p-4">No {tabInfo.label.toLowerCase()} found.</p>
            : profiles.map((p) => (
              <div key={p._id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Avatar profile={p} />
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 break-words">{p.displayName}</p>
                    <p className="text-sm text-gray-500 break-all">{p.email}</p>
                    <PublicLink profile={p} />
                  </div>
                </div>
                <Badges profile={p} tierLabel={tierLabel} />
                <p className="text-sm text-gray-600">
                  {p.listingCount} listing{p.listingCount === 1 ? "" : "s"} · {relation(p)}
                </p>
                <p className="text-xs text-gray-500">{loginText(p)}</p>
                {actions(p)}
              </div>
            ))}
      </div>

      {/* Tablet / desktop: table */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left text-sm font-semibold text-[#8B8B8B]">
              <th className="px-4 py-3">PROFILE</th>
              <th className="px-4 py-3">TYPE</th>
              <th className="px-4 py-3">{tab === "AGENCY" ? "AGENTS" : tab === "AGENT" ? "AGENCY" : "ISLANDS"}</th>
              <th className="px-4 py-3">LISTINGS</th>
              <th className="px-4 py-3">LOGIN</th>
              <th className="px-4 py-3">ACTIONS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}><td colSpan={6} className="px-4 py-4"><Skeleton className="h-8 w-full" /></td></tr>
              ))
              : profiles.length === 0
                ? <tr><td colSpan={6} className="px-4 py-6 text-sm text-gray-500">No {tabInfo.label.toLowerCase()} found.</td></tr>
                : profiles.map((p) => (
                  <tr key={p._id} className="hover:bg-gray-50 align-top">
                    <td className="px-4 py-4">
                      <div className="flex items-start gap-3">
                        <Avatar profile={p} />
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900">{p.displayName}</p>
                          <p className="text-sm text-gray-500 break-all">{p.email}</p>
                          <PublicLink profile={p} />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4"><Badges profile={p} tierLabel={tierLabel} /></td>
                    <td className="px-4 py-4 text-sm text-gray-700">{relation(p).replace(/^Agency: /, "")}</td>
                    <td className="px-4 py-4 text-sm text-gray-700">{p.listingCount}</td>
                    <td className="px-4 py-4 text-xs text-gray-500 max-w-[140px]">{loginText(p)}</td>
                    <td className="px-4 py-4">{actions(p)}</td>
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

      <Dialog open={!!dialog} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-xl max-h-[90vh] overflow-y-auto">
          {(dialog?.type === "create" || dialog?.type === "edit") && (
            <>
              <DialogHeader>
                <DialogTitle>{dialog.type === "create" ? `Add ${tabInfo.singular}` : `Edit ${ROLE_LABEL[dialog.profile.role].toLowerCase()}`}</DialogTitle>
                <DialogDescription>
                  {dialog.type === "create" ? "Creates a profile that listings can be linked to." : dialog.profile.displayName}
                </DialogDescription>
              </DialogHeader>
              <ProfileForm
                initial={toFormValues(tab, dialog.type === "edit" ? dialog.profile : undefined)}
                editing={dialog.type === "edit" ? dialog.profile : null}
                options={options}
                agencies={agencies}
                islands={islands}
                submitting={mutation.isPending}
                onCancel={close}
                onUploadLogo={async (file) => {
                  if (dialog.type !== "edit") throw new Error("Save the profile first");
                  const fd = new FormData();
                  fd.append("logo", file);
                  const res = await fetch(`${API}/owner-profiles/${dialog.profile._id}/logo`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                    body: fd,
                  });
                  const json = await res.json().catch(() => null);
                  if (!res.ok || !json?.status) throw new Error(json?.message || "Upload failed");
                  queryClient.invalidateQueries({ queryKey: ["owner-profiles"] });
                  return (json.data as OwnerProfile).logo;
                }}
                onSubmit={(body) => dialog.type === "create"
                  ? mutation.mutate({ path: "/owner-profiles", method: "POST", body, success: "Profile created" })
                  : mutation.mutate({ path: `/owner-profiles/${dialog.profile._id}`, method: "PUT", body, success: "Profile updated" })}
              />
            </>
          )}

          {dialog?.type === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle>Delete {ROLE_LABEL[dialog.profile.role].toLowerCase()}</DialogTitle>
                <DialogDescription>
                  {dialog.profile.listingCount > 0
                    ? `${dialog.profile.displayName} still has ${dialog.profile.listingCount} listing(s). Move them to another owner or delete them first.`
                    : dialog.profile.role === "AGENCY" && dialog.profile.agentCount > 0
                      ? `${dialog.profile.displayName} has ${dialog.profile.agentCount} linked agent(s). Unlink them first.`
                      : `${dialog.profile.displayName} will be removed from the website${dialog.profile.loginEnabled ? " and can no longer sign in" : ""}. The record is kept in the activity log.`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={close}>Cancel</Button>
                <Button
                  className="bg-red-600 hover:bg-red-700 text-white"
                  disabled={mutation.isPending || dialog.profile.listingCount > 0 || (dialog.profile.role === "AGENCY" && dialog.profile.agentCount > 0)}
                  onClick={() => mutation.mutate({ path: `/owner-profiles/${dialog.profile._id}`, method: "DELETE", success: "Profile deleted" })}
                >
                  Delete
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
