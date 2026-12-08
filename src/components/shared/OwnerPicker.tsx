"use client";

import React, { useEffect, useId, useState } from "react";
import { Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { Input } from "@/components/ui/input";

export interface OwnerOption {
  _id: string;
  displayName: string;
  role: "LANDLORD" | "AGENCY" | "AGENT";
  email?: string;
  agency?: { name: string | null } | null;
}

const ROLE_LABEL: Record<OwnerOption["role"], string> = { LANDLORD: "Landlord", AGENCY: "Agency", AGENT: "Agent" };
const ROLE_STYLE: Record<OwnerOption["role"], string> = {
  LANDLORD: "bg-amber-100 text-amber-700",
  AGENCY: "bg-violet-100 text-violet-700",
  AGENT: "bg-sky-100 text-sky-700",
};

export function OwnerRolePill({ role }: { role: OwnerOption["role"] }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${ROLE_STYLE[role] ?? "bg-gray-100 text-gray-600"}`}>
      {ROLE_LABEL[role] ?? role}
    </span>
  );
}

// Search box that finds a landlord, agency or agent profile.
export function OwnerPicker({
  value,
  onChange,
  label = "Owner",
  placeholder = "Search landlords, agencies, agents",
  excludeId,
}: {
  value: OwnerOption | null;
  onChange: (owner: OwnerOption | null) => void;
  label?: string;
  placeholder?: string;
  excludeId?: string;
}) {
  const { data: session, status } = useSession();
  const token = session?.user?.accessToken;
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const listId = useId();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isFetching } = useQuery({
    queryKey: ["owner-picker", token, debounced],
    enabled: status === "authenticated" && !!token && open,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "20" });
      if (debounced) params.set("search", debounced);
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_API_URL}/owner-profiles?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.status) throw new Error(json?.message || "Could not load owners");
      return (json.data.profiles || []) as OwnerOption[];
    },
  });
  const options = (data ?? []).filter((o) => o._id !== excludeId);

  if (value) {
    return (
      <div>
        <span className="text-xs text-gray-500 mb-1 block">{label}</span>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 min-h-10">
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 break-words">{value.displayName}</p>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <OwnerRolePill role={value.role} />
              {value.email && <span className="text-xs text-gray-500 break-all">{value.email}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => { onChange(null); setOpen(true); }}
            className="shrink-0 rounded-md p-1.5 text-gray-500 hover:bg-gray-200 hover:text-gray-800"
            aria-label="Choose a different owner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <label className="block">
        <span className="text-xs text-gray-500 mb-1 block">{label}</span>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            placeholder={placeholder}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            autoComplete="off"
            className="pl-9 h-10"
          />
        </div>
      </label>
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg"
        >
          {isFetching && options.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">Searching…</li>}
          {!isFetching && options.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">No matching profiles.</li>}
          {options.map((o) => (
            <li key={o._id} role="option" aria-selected={false}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onChange(o); setSearch(""); setOpen(false); }}
                className="w-full text-left px-3 py-2 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
              >
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium text-gray-900">{o.displayName}</span>
                  <OwnerRolePill role={o.role} />
                </span>
                <span className="block text-xs text-gray-500 break-all">
                  {o.email}{o.role === "AGENT" && o.agency?.name ? ` · ${o.agency.name}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
