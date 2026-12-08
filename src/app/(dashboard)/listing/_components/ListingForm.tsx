"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2, Upload, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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

const MapPicker = dynamic(() => import("@/components/mappicker/MapPicker"), {
  ssr: false,
  loading: () => <div className="h-48 bg-blue-50 flex items-center justify-center text-sm text-gray-400">Loading map…</div>,
});

// Same values as the website's owner form, so both save the same text.
const AMENITIES = [
  "Air conditioning", "Ceiling fans", "Hardwood floors", "Tile floors", "Balcony", "Yard", "Garage",
  "Washer", "In unit laundry", "Heating", "Fireplace", "Carpet", "Walk in closets", "Patio",
  "Fenced yard", "Driveway", "Dryer", "Dishwasher", "Refrigerator", "Oven or range", "Microwave",
  "Security system",
];
const PARKING = ["No Parking", "Street Parking", "Carport", "Covered Parking", "Garage", "Reserved Parking", "Open parking Lot", "Other"];
const CURRENCIES = ["USD", "BSD", "BBD", "BMD", "CAD", "EUR", "GBP", "JMD", "KYD", "TTD", "XCD"];
const LEASE_TERMS = [
  { key: "monthToMonth", label: "Month to month" },
  { key: "sixMonths", label: "6 months" },
  { key: "twelveMonths", label: "12 months" },
  { key: "other", label: "Other" },
] as const;
const MAX_NEW_PHOTOS = 10;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const NONE = "none";

type LeaseKey = (typeof LEASE_TERMS)[number]["key"];
interface ExistingPhoto { url: string; publicId: string; originalName?: string }
interface NewPhoto { id: string; file: File; preview: string }
interface Category { _id: string; name: string; status?: string }
interface Island { _id: string; name: string }

interface FormState {
  listingType: "rent" | "buy";
  status: "active" | "draft" | "disabled";
  propertyTitle: string;
  details: string;
  propertyType: string;
  price: string;
  currency: string;
  streetAddress: string;
  cityTown: string;
  island: string;
  hideExactLocation: boolean;
  bedrooms: string;
  bathrooms: string;
  squareFeet: string;
  lotSizeSqFt: string;
  yearBuilt: string;
  parkingSpaces: string;
  leaseTerms: LeaseKey[];
  utilitiesIncluded: boolean;
  furnished: boolean;
  petFriendly: boolean;
  amenities: string[];
  parkingType: string;
  hoaFeesMonthly: string;
  propertyTaxAnnual: string;
}

const EMPTY: FormState = {
  listingType: "rent", status: "active", propertyTitle: "", details: "", propertyType: "", price: "",
  currency: "USD", streetAddress: "", cityTown: "", island: "", hideExactLocation: false,
  bedrooms: "", bathrooms: "", squareFeet: "", lotSizeSqFt: "", yearBuilt: "", parkingSpaces: "",
  leaseTerms: [], utilitiesIncluded: false, furnished: false, petFriendly: false, amenities: [],
  parkingType: NONE, hoaFeesMonthly: "", propertyTaxAnnual: "",
};

const num = (value: string) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const str = (value: unknown) => (value === null || value === undefined || value === 0 ? "" : String(value));

/* eslint-disable @typescript-eslint/no-explicit-any */
const fromListing = (l: any): FormState => ({
  listingType: l.listingType === "buy" ? "buy" : "rent",
  status: ["active", "draft", "disabled"].includes(l.status) ? l.status : "active",
  propertyTitle: l.basicInformation?.propertyTitle || "",
  details: l.basicInformation?.details || "",
  propertyType: l.basicInformation?.propertyType?._id || l.basicInformation?.propertyType || "",
  price: l.basicInformation?.monthlyRent !== undefined ? String(l.basicInformation.monthlyRent) : "",
  currency: (l.basicInformation?.preferredCurrency || "USD").toUpperCase(),
  streetAddress: l.address?.streetNumber || "",
  cityTown: l.address?.cityTown || "",
  island: l.address?.island?._id || l.address?.island || "",
  hideExactLocation: !!l.hideExactLocation,
  bedrooms: str(l.propertyDetails?.bedrooms),
  bathrooms: str(l.propertyDetails?.bathrooms),
  squareFeet: str(l.propertyDetails?.squareFeet),
  lotSizeSqFt: str(l.propertyDetails?.lotSizeSqFt),
  yearBuilt: str(l.propertyDetails?.yearBuilt),
  parkingSpaces: str(l.propertyDetails?.parkingSpaces),
  leaseTerms: LEASE_TERMS.filter((t) => l.rentalTerms?.leaseTerm?.[t.key]).map((t) => t.key),
  utilitiesIncluded: !!l.rentalTerms?.additional?.utilitiesIncluded,
  furnished: !!l.rentalTerms?.additional?.furnished,
  petFriendly: !!l.rentalTerms?.additional?.petFriendly,
  amenities: Array.isArray(l.amenities?.amenities) ? l.amenities.amenities : [],
  parkingType: l.amenities?.parkingType || NONE,
  hoaFeesMonthly: str(l.amenities?.hoaFeesMonthly),
  propertyTaxAnnual: str(l.propertyTaxAnnual),
});
/* eslint-enable @typescript-eslint/no-explicit-any */

function Section({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) {
  return (
    <section className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 sm:p-6 mb-4">
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block">
        <span className="text-xs text-gray-500 mb-1 block">
          {label}{required && <span className="text-red-500 ml-0.5">*</span>}
        </span>
        {children}
      </label>
      {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

function CheckRow({ id, checked, onChange, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(!!v)} className="mt-0.5" />
      <Label htmlFor={id} className="text-sm text-gray-700 cursor-pointer font-normal leading-snug">{children}</Label>
    </div>
  );
}

export default function ListingForm({ mode, listingId }: { mode: "create" | "edit"; listingId?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;
  const ready = sessionStatus === "authenticated" && !!token;
  const API = process.env.NEXT_PUBLIC_BACKEND_API_URL;

  const [form, setForm] = useState<FormState>(EMPTY);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [owner, setOwner] = useState<OwnerOption | null>(null);
  const [existingPhotos, setExistingPhotos] = useState<ExistingPhoto[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [ownerDialog, setOwnerDialog] = useState(false);
  const [nextOwner, setNextOwner] = useState<OwnerOption | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const loadedRef = useRef(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };

  const { data: categories = [] } = useQuery({
    queryKey: ["listing-form-categories", token],
    enabled: ready,
    queryFn: async () => {
      const res = await fetch(`${API}/categories/admin`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json().catch(() => null);
      return ((json?.data || []) as Category[]).filter((c) => c.status !== "inactive");
    },
  });
  const { data: islands = [] } = useQuery({
    queryKey: ["listing-form-islands"],
    queryFn: async () => {
      const res = await fetch(`${API}/islands`);
      const json = await res.json().catch(() => null);
      return ((json?.data?.islands || []) as Island[]).slice().sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  // Edit: load with the admin token so the exact location is returned.
  const { data: listing, isLoading, isError } = useQuery({
    queryKey: ["admin-listing", listingId, token],
    enabled: mode === "edit" && !!listingId && ready,
    queryFn: async () => {
      const res = await fetch(`${API}/rental-properties/${listingId}`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.status) throw new Error(json?.message || "Could not load the listing");
      return json.data;
    },
  });

  useEffect(() => {
    if (!listing || loadedRef.current) return;
    loadedRef.current = true;
    setForm(fromListing(listing));
    const lat = listing.location?.lat ?? listing.location?.geo?.coordinates?.[1];
    const lng = listing.location?.lng ?? listing.location?.geo?.coordinates?.[0];
    if (typeof lat === "number" && typeof lng === "number") {
      setPin({ lat, lng });
      setPinConfirmed(true);
    }
    setExistingPhotos(listing.photos || []);
    if (listing.owner) {
      setOwner({ _id: listing.owner._id, displayName: listing.owner.name, role: listing.owner.role, email: listing.createdBy?.email });
    }
  }, [listing]);

  // Free the preview URLs when leaving the page.
  const newPhotosRef = useRef(newPhotos);
  newPhotosRef.current = newPhotos;
  useEffect(() => () => newPhotosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  const keptPhotos = existingPhotos.filter((p) => !removed.includes(p.publicId));
  const photoCount = keptPhotos.length + newPhotos.length;
  const isRent = form.listingType === "rent";

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files);
    const images = list.filter((f) => f.type.startsWith("image/"));
    if (images.length < list.length) toast.error("Only image files can be added.");
    const small = images.filter((f) => f.size <= MAX_PHOTO_BYTES);
    if (small.length < images.length) toast.error("Photos must be 10 MB or smaller.");
    const room = MAX_NEW_PHOTOS - newPhotos.length;
    if (small.length > room) toast.error(`You can add up to ${MAX_NEW_PHOTOS} new photos at a time.`);
    const added = small.slice(0, Math.max(room, 0)).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
      file,
      preview: URL.createObjectURL(file),
    }));
    if (added.length) {
      setNewPhotos((prev) => [...prev, ...added]);
      setDirty(true);
    }
    if (fileInput.current) fileInput.current.value = "";
  };

  const validate = (): string | null => {
    if (mode === "create" && !owner) return "Choose the owner (landlord, agency or agent).";
    if (!form.propertyTitle.trim()) return "Property title is required.";
    if (!form.propertyType) return "Choose a property type.";
    if (form.price === "" || !Number.isFinite(Number(form.price)) || Number(form.price) < 0) {
      return isRent ? "Enter the monthly rent." : "Enter the price.";
    }
    if (!form.island) return "Choose an island.";
    if (!form.streetAddress.trim() && !form.cityTown.trim()) return "Enter the street address or the city / town.";
    if (!pin) return "Pin the property location on the map.";
    if (!pinConfirmed) return "Confirm that the map pin shows the property location.";
    if (form.status === "active" && photoCount === 0) return "Add at least one photo before publishing (or save as draft).";
    return null;
  };

  const buildBody = () => {
    const fd = new FormData();
    fd.append("listingType", form.listingType);
    fd.append("status", form.status);
    fd.append("hideExactLocation", String(form.hideExactLocation));
    fd.append("basicInformation", JSON.stringify({
      propertyTitle: form.propertyTitle.trim(),
      details: form.details.trim(),
      propertyType: form.propertyType,
      monthlyRent: num(form.price),
      preferredCurrency: form.currency,
    }));
    fd.append("address", JSON.stringify({ streetNumber: form.streetAddress.trim(), cityTown: form.cityTown.trim(), island: form.island }));
    const islandName = islands.find((i) => i._id === form.island)?.name;
    fd.append("location", JSON.stringify({
      address: [form.streetAddress.trim(), form.cityTown.trim(), islandName].filter(Boolean).join(", "),
      lat: pin!.lat,
      lng: pin!.lng,
    }));
    fd.append("propertyDetails", JSON.stringify({
      bedrooms: num(form.bedrooms), bathrooms: num(form.bathrooms), squareFeet: num(form.squareFeet),
      lotSizeSqFt: num(form.lotSizeSqFt), parkingSpaces: num(form.parkingSpaces),
      ...(form.yearBuilt ? { yearBuilt: num(form.yearBuilt) } : {}),
    }));
    fd.append("rentalTerms", JSON.stringify({
      leaseTerm: Object.fromEntries(LEASE_TERMS.map((t) => [t.key, isRent && form.leaseTerms.includes(t.key)])),
      additional: { utilitiesIncluded: form.utilitiesIncluded, furnished: form.furnished, petFriendly: form.petFriendly },
    }));
    fd.append("amenities", JSON.stringify({
      amenities: form.amenities,
      parkingType: form.parkingType === NONE ? "" : form.parkingType,
      hoaFeesMonthly: num(form.hoaFeesMonthly),
    }));
    fd.append("propertyTaxAnnual", String(num(form.propertyTaxAnnual)));
    newPhotos.forEach((p) => fd.append("photos", p.file));
    if (mode === "create") fd.append("ownerId", owner!._id);
    if (mode === "edit" && removed.length) fd.append("removePhotos", JSON.stringify(removed));
    return fd;
  };

  const save = useMutation({
    mutationFn: async () => {
      const url = mode === "create" ? `${API}/rental-properties/admin` : `${API}/rental-properties/${listingId}`;
      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: buildBody(),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.status) throw new Error(json?.message || "Could not save the listing");
      return json.data;
    },
    onSuccess: () => {
      toast.success(mode === "create" ? "Listing created" : "Listing updated");
      queryClient.invalidateQueries({ queryKey: ["listing-data"] });
      queryClient.invalidateQueries({ queryKey: ["admin-listing", listingId] });
      setDirty(false);
      router.push("/listing");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const changeOwner = useMutation({
    mutationFn: async (ownerId: string) => {
      const res = await fetch(`${API}/rental-properties/admin/${listingId}/owner`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ownerId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.status) throw new Error(json?.message || "Could not change the owner");
      return json.data;
    },
    onSuccess: () => {
      toast.success("Owner changed");
      setOwner(nextOwner);
      setOwnerDialog(false);
      setNextOwner(null);
      queryClient.invalidateQueries({ queryKey: ["listing-data"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validate();
    if (problem) return toast.error(problem);
    save.mutate();
  };

  const leave = () => (dirty ? setConfirmLeave(true) : router.push("/listing"));

  if (mode === "edit" && (isLoading || !ready)) {
    return (
      <div className="container mx-auto px-3 sm:px-4 py-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  if (mode === "edit" && isError) {
    return (
      <div className="container mx-auto px-3 sm:px-4 py-10 text-center">
        <p className="text-red-600 mb-4">This listing could not be loaded. It may have been deleted.</p>
        <Button variant="outline" onClick={() => router.push("/listing")}>Back to listings</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="container mx-auto px-3 sm:px-4 py-6">
      <button type="button" onClick={leave} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 mb-4">
        <ArrowLeft className="w-4 h-4" /> Back to listings
      </button>
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">{mode === "create" ? "Add listing" : "Edit listing"}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {mode === "create" ? "Create a listing for a landlord, agency or agent." : "Changes are saved to the live listing and recorded in the activity log."}
        </p>
      </div>

      <Section title="Owner" hint="The listing appears on this owner's profile and in the website's agency / agent filter.">
        {mode === "create" ? (
          <OwnerPicker value={owner} onChange={(o) => { setOwner(o); setDirty(true); }} label="Owner *" />
        ) : owner ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 break-words">{owner.displayName}</p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <OwnerRolePill role={owner.role} />
                {owner.email && <span className="text-xs text-gray-500 break-all">{owner.email}</span>}
              </div>
            </div>
            <Button type="button" variant="outline" className="h-9 self-start" onClick={() => setOwnerDialog(true)}>Change owner</Button>
          </div>
        ) : (
          <p className="text-sm text-gray-500">No owner.</p>
        )}
      </Section>

      <Section title="Basic information">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <Field label="Listing type" required>
            <Select value={form.listingType} onValueChange={(v) => { if (v) set("listingType", v as FormState["listingType"]); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="rent">For rent</SelectItem>
                <SelectItem value="buy">For sale</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Status" required hint={form.status === "draft" ? "Drafts are not shown on the website." : undefined}>
            <Select value={form.status} onValueChange={(v) => { if (v) set("status", v as FormState["status"]); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Published</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                {mode === "edit" && <SelectItem value="disabled">Suspended</SelectItem>}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="mb-4">
          <Field label="Property title" required>
            <Input value={form.propertyTitle} onChange={(e) => set("propertyTitle", e.target.value)} maxLength={150} className="h-10" />
          </Field>
        </div>
        <div className="mb-4">
          <Field label="Details">
            <Textarea value={form.details} onChange={(e) => set("details", e.target.value)} rows={5} className="resize-y" />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Property type" required>
            <Select value={form.propertyType || undefined} onValueChange={(v) => { if (v) set("propertyType", v); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue placeholder="Choose a type" /></SelectTrigger>
              <SelectContent>
                {categories.map((c) => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={isRent ? "Monthly rent" : "Price"} required>
            <Input inputMode="decimal" value={form.price} onChange={(e) => set("price", e.target.value.replace(/[^0-9.]/g, ""))} className="h-10" />
          </Field>
          <Field label="Currency" required>
            <Select value={form.currency} onValueChange={(v) => { if (v) set("currency", v); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(!form.currency || CURRENCIES.includes(form.currency) ? CURRENCIES : [form.currency, ...CURRENCIES]).map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </Section>

      <Section title="Location">
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 mb-4">
          <CheckRow id="hideExactLocation" checked={form.hideExactLocation} onChange={(v) => set("hideExactLocation", v)}>
            <span className="font-medium text-gray-800">Hide the exact location on the website</span>
            <span className="block text-xs text-gray-500 mt-0.5">
              Visitors see the area only (about 1 km) and no street address. You and the owner still see the exact pin.
            </span>
          </CheckRow>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <Field label="Street address" hint="A landmark is fine if there is no street number.">
            <Input value={form.streetAddress} onChange={(e) => set("streetAddress", e.target.value)} className="h-10" />
          </Field>
          <Field label="City / town">
            <Input value={form.cityTown} onChange={(e) => set("cityTown", e.target.value)} className="h-10" />
          </Field>
          <Field label="Island" required>
            <Select value={form.island || undefined} onValueChange={(v) => { if (v) set("island", v); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue placeholder="Choose an island" /></SelectTrigger>
              <SelectContent>
                {islands.map((i) => <SelectItem key={i._id} value={i._id}>{i.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-gray-200 bg-gray-50 text-xs">
            <span className="font-medium text-gray-700">Map pin (required) — click the map to place it</span>
            <div className="flex items-center gap-3">
              {pin && <span className="text-green-700 font-medium">{pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}</span>}
              {pin && (
                <button type="button" onClick={() => { setPin(null); setPinConfirmed(false); setDirty(true); }} className="inline-flex items-center gap-1 text-gray-500 hover:text-red-600">
                  <Trash2 className="w-3 h-3" /> Clear pin
                </button>
              )}
            </div>
          </div>
          <MapPicker pin={pin} onPinChange={(p) => { setPin(p); setPinConfirmed(false); setDirty(true); }} />
        </div>
        <div className="mt-3">
          <CheckRow id="pinConfirmed" checked={pinConfirmed} onChange={(v) => { setPinConfirmed(v); setDirty(true); }}>
            <span className="text-xs text-gray-600">The map pin shows the property location.</span>
          </CheckRow>
        </div>
      </Section>

      <Section title="Property details">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {([
            ["bedrooms", "Bedrooms"], ["bathrooms", "Bathrooms"], ["squareFeet", "Square feet"],
            ["lotSizeSqFt", "Lot size (sq ft)"], ["yearBuilt", "Year built"], ["parkingSpaces", "Parking spaces"],
          ] as const).map(([key, label]) => (
            <Field key={key} label={label}>
              <Input inputMode="numeric" value={form[key]} onChange={(e) => set(key, e.target.value.replace(/[^0-9.]/g, ""))} className="h-10" />
            </Field>
          ))}
        </div>
      </Section>

      {isRent && (
        <Section title="Rental terms">
          <p className="text-xs text-gray-500 mb-2">Lease term (all that apply)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
            {LEASE_TERMS.map((t) => (
              <CheckRow
                key={t.key}
                id={`lease-${t.key}`}
                checked={form.leaseTerms.includes(t.key)}
                onChange={(v) => set("leaseTerms", v ? [...form.leaseTerms, t.key] : form.leaseTerms.filter((x) => x !== t.key))}
              >
                {t.label}
              </CheckRow>
            ))}
          </div>
          <p className="text-xs text-gray-500 mb-2">Included</p>
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:gap-6">
            <CheckRow id="utilitiesIncluded" checked={form.utilitiesIncluded} onChange={(v) => set("utilitiesIncluded", v)}>Utilities included</CheckRow>
            <CheckRow id="furnished" checked={form.furnished} onChange={(v) => set("furnished", v)}>Furnished</CheckRow>
            <CheckRow id="petFriendly" checked={form.petFriendly} onChange={(v) => set("petFriendly", v)}>Pet friendly</CheckRow>
          </div>
        </Section>
      )}

      <Section title="Amenities">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
          {AMENITIES.map((a) => (
            <CheckRow
              key={a}
              id={`amenity-${a}`}
              checked={form.amenities.includes(a)}
              onChange={(v) => set("amenities", v ? [...form.amenities, a] : form.amenities.filter((x) => x !== a))}
            >
              {a}
            </CheckRow>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
          <Field label="Parking type">
            <Select value={form.parkingType} onValueChange={(v) => { if (v) set("parkingType", v); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not specified</SelectItem>
                {(!form.parkingType || PARKING.includes(form.parkingType) || form.parkingType === NONE ? PARKING : [form.parkingType, ...PARKING]).map((p) => (
                  <SelectItem key={p} value={p}>{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="HOA fees (monthly)">
            <Input inputMode="decimal" value={form.hoaFeesMonthly} onChange={(e) => set("hoaFeesMonthly", e.target.value.replace(/[^0-9.]/g, ""))} className="h-10" />
          </Field>
          <Field label="Property tax (annual)">
            <Input inputMode="decimal" value={form.propertyTaxAnnual} onChange={(e) => set("propertyTaxAnnual", e.target.value.replace(/[^0-9.]/g, ""))} className="h-10" />
          </Field>
        </div>
      </Section>

      <Section title="Photos" hint="The first photo is the main one on the website. JPG, PNG or WebP, up to 10 MB each.">
        <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
          className={`w-full border-2 border-dashed rounded-lg p-6 sm:p-8 text-center mb-4 transition-colors ${dragOver ? "border-[#DF2634] bg-red-50" : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"}`}
        >
          <Upload className="w-5 h-5 mx-auto mb-2 text-gray-400" />
          <span className="block text-sm font-medium text-gray-700">Add photos</span>
          <span className="block text-xs text-gray-400 mt-1">Click to choose, or drag and drop</span>
        </button>
        {photoCount === 0 ? (
          <p className="text-sm text-gray-500">No photos yet.</p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              ...keptPhotos.map((p) => ({ key: p.publicId, src: p.url, name: p.originalName || "Photo", onRemove: () => { setRemoved((r) => [...r, p.publicId]); setDirty(true); } })),
              ...newPhotos.map((p) => ({ key: p.id, src: p.preview, name: p.file.name, onRemove: () => { URL.revokeObjectURL(p.preview); setNewPhotos((list) => list.filter((x) => x.id !== p.id)); } })),
            ].map((p, idx) => (
              <div key={p.key} className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} alt={p.name} className="w-full h-full object-cover" />
                {idx === 0 && <span className="absolute bottom-0 inset-x-0 bg-black/55 text-white text-[10px] text-center py-0.5 font-semibold">MAIN</span>}
                <button
                  type="button"
                  onClick={p.onRemove}
                  aria-label={`Remove ${p.name}`}
                  className="absolute top-1 right-1 bg-black/60 hover:bg-red-600 text-white rounded-full p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {removed.length > 0 && (
          <p className="text-xs text-gray-500 mt-3">
            {removed.length} photo{removed.length === 1 ? "" : "s"} will be deleted when you save.{" "}
            <button type="button" className="text-sky-700 hover:underline" onClick={() => setRemoved([])}>Undo</button>
          </p>
        )}
      </Section>

      <div className="sticky bottom-0 z-10 -mx-3 sm:mx-0 bg-white/95 backdrop-blur border-t sm:border sm:rounded-xl border-gray-200 px-3 sm:px-4 py-3 flex items-center justify-end gap-3 mb-8">
        <Button type="button" variant="outline" onClick={leave} disabled={save.isPending}>Cancel</Button>
        <Button type="submit" className="bg-[#DF2634] hover:bg-[#c41f2c] text-white" disabled={save.isPending}>
          {save.isPending ? "Saving…" : mode === "create" ? "Create listing" : "Save changes"}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        title="Discard changes?"
        description="Your changes to this listing have not been saved."
        confirmLabel="Discard"
        destructive
        onOpenChange={setConfirmLeave}
        onConfirm={() => { setConfirmLeave(false); router.push("/listing"); }}
      />

      <ConfirmDialog
        open={ownerDialog}
        title="Change owner"
        description="The listing moves to the chosen landlord, agency or agent. The change is recorded in the activity log."
        confirmLabel="Change owner"
        pending={changeOwner.isPending}
        onOpenChange={(o) => { setOwnerDialog(o); if (!o) setNextOwner(null); }}
        onConfirm={() => {
          if (!nextOwner) return toast.error("Choose the new owner.");
          changeOwner.mutate(nextOwner._id);
        }}
      >
        <OwnerPicker value={nextOwner} onChange={setNextOwner} label="New owner" excludeId={owner?._id} />
      </ConfirmDialog>

    </form>
  );
}
