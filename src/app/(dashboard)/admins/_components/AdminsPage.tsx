"use client";

import React, { useState } from "react";
import { KeyRound, Pencil, Plus, Power, Search, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { ADMIN, SUPER_ADMIN } from "@/lib/roles";

// ── Types ───────────────────────────────────────────────────────────────────

type AdminRole = typeof ADMIN | typeof SUPER_ADMIN;

interface AdminAccount {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: AdminRole;
  status: "active" | "deactivated";
  activeSessions: number;
  lastActiveAt: string | null;
  createdAt: string;
}

interface AdminsResponse {
  admins: AdminAccount[];
  paginationInfo: {
    currentPage: number;
    totalPages: number;
    totalData: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

type Dialogs =
  | { type: "create" }
  | { type: "edit"; admin: AdminAccount }
  | { type: "password"; admin: AdminAccount }
  | { type: "status"; admin: AdminAccount }
  | { type: "delete"; admin: AdminAccount }
  | null;

const MIN_PASSWORD_LENGTH = 8;
const ROLE_LABELS: Record<AdminRole, string> = { SUPER_ADMIN: "Super admin", ADMIN: "Admin" };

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

const fullName = (a: AdminAccount) => `${a.firstName || ""} ${a.lastName || ""}`.trim() || a.email;

function formatDate(value?: string | null, withTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function RoleBadge({ role }: { role: AdminRole }) {
  const style = role === SUPER_ADMIN ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700";
  return <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${style}`}>{ROLE_LABELS[role] ?? role}</span>;
}

function StatusBadge({ status }: { status: AdminAccount["status"] }) {
  const style = status === "active" ? "bg-green-100 text-green-700" : "bg-gray-200 text-gray-600";
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${style}`}>
      {status === "active" ? "Active" : "Deactivated"}
    </span>
  );
}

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

// ── Forms ───────────────────────────────────────────────────────────────────

interface AdminFormValues {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: AdminRole;
  password: string;
}

function AdminForm({
  initial,
  withPassword,
  roleLocked,
  submitting,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: AdminFormValues;
  withPassword: boolean;
  roleLocked: boolean;
  submitting: boolean;
  submitLabel: string;
  onSubmit: (values: AdminFormValues) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<AdminFormValues>(initial);
  const set = (key: keyof AdminFormValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!values.firstName.trim() || !values.lastName.trim()) return toast.error("First and last name are required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) return toast.error("Enter a valid email");
    if (withPassword && values.password.length < MIN_PASSWORD_LENGTH) {
      return toast.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }
    onSubmit(values);
  };

  const roleChanged = !withPassword && values.role !== initial.role;

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="First name">
          <Input value={values.firstName} onChange={set("firstName")} autoComplete="off" className="h-10" />
        </Field>
        <Field label="Last name">
          <Input value={values.lastName} onChange={set("lastName")} autoComplete="off" className="h-10" />
        </Field>
      </div>
      <Field label="Email (used to sign in)">
        <Input type="email" value={values.email} onChange={set("email")} autoComplete="off" className="h-10" />
      </Field>
      <Field label="Phone (optional)">
        <Input value={values.phone} onChange={set("phone")} autoComplete="off" className="h-10" />
      </Field>
      <Field
        label="Role"
        hint={roleLocked ? "You cannot change your own role." : roleChanged ? "Changing the role signs this admin out." : undefined}
      >
        <Select
          value={values.role}
          disabled={roleLocked}
          onValueChange={(role) => setValues((v) => ({ ...v, role: role as AdminRole }))}
        >
          <SelectTrigger className="!h-10 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ADMIN}>Admin — manages profiles and listings</SelectItem>
            <SelectItem value={SUPER_ADMIN}>Super admin — also admins and activity log</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      {withPassword && (
        <Field label="Temporary password" hint={`At least ${MIN_PASSWORD_LENGTH} characters. Share it securely; they can change it after signing in.`}>
          <Input type="password" value={values.password} onChange={set("password")} autoComplete="new-password" className="h-10" />
        </Field>
      )}
      <DialogFooter className="pt-2 gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : submitLabel}</Button>
      </DialogFooter>
    </form>
  );
}

function PasswordForm({ submitting, onSubmit, onCancel }: {
  submitting: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) return toast.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    if (password !== confirm) return toast.error("Passwords do not match");
    onSubmit(password);
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Field label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="h-10" />
      </Field>
      <Field label="Repeat new password">
        <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className="h-10" />
      </Field>
      <DialogFooter className="pt-2 gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : "Reset password"}</Button>
      </DialogFooter>
    </form>
  );
}

// ── Row actions ─────────────────────────────────────────────────────────────

function RowActions({ admin, isSelf, open }: { admin: AdminAccount; isSelf: boolean; open: (d: Dialogs) => void }) {
  const btn = "h-9 px-3 text-sm";
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" className={btn} onClick={() => open({ type: "edit", admin })}>
        <Pencil className="w-4 h-4" /> Edit
      </Button>
      <Button variant="outline" className={btn} onClick={() => open({ type: "password", admin })}>
        <KeyRound className="w-4 h-4" /> Password
      </Button>
      {!isSelf && (
        <>
          <Button variant="outline" className={btn} onClick={() => open({ type: "status", admin })}>
            <Power className="w-4 h-4" /> {admin.status === "active" ? "Deactivate" : "Activate"}
          </Button>
          <Button variant="outline" className={`${btn} text-red-600 hover:text-red-700`} onClick={() => open({ type: "delete", admin })}>
            <Trash2 className="w-4 h-4" /> Delete
          </Button>
        </>
      )}
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function AdminsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const token = session?.user?.accessToken;
  const myId = session?.user?.id;
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const close = () => setDialog(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admins", token, page, search, role, status],
    enabled: sessionStatus === "authenticated" && !!token,
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: "25" });
      if (search.trim()) params.set("search", search.trim());
      if (role !== "all") params.set("role", role);
      if (status !== "all") params.set("status", status);
      return request<AdminsResponse>(token, `/admins?${params.toString()}`);
    },
  });

  const mutation = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body?: unknown; success: string }) =>
      request<AdminAccount | boolean>(token, path, method, body),
    onSuccess: (_data, vars) => {
      toast.success(vars.success);
      queryClient.invalidateQueries({ queryKey: ["admins"] });
      close();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const admins = data?.admins ?? [];
  const pagination = data?.paginationInfo;
  const isFiltered = !!search || role !== "all" || status !== "all";

  const toFormValues = (a?: AdminAccount) => ({
    firstName: a?.firstName ?? "",
    lastName: a?.lastName ?? "",
    email: a?.email ?? "",
    phone: a?.phone ?? "",
    role: (a?.role ?? ADMIN) as AdminRole,
    password: "",
  });

  return (
    <div className="container mx-auto py-6 md:py-8 px-3 sm:px-4">
      <div className="bg-white rounded-[12px] border border-gray-200 shadow-[1px_1px_4px_0px_#00000040] p-4 md:p-6 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold text-gray-900">Admin team</h1>
            <p className="text-sm text-gray-500 mt-1">
              Each team member has their own login. Several admins can be signed in at the same time.
            </p>
          </div>
          <Button onClick={() => setDialog({ type: "create" })} className="h-10 self-start">
            <Plus className="w-4 h-4" /> Add admin
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_200px_200px_auto] gap-3 mt-5 items-end">
          <Field label="Search">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Name or email"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="pl-9 h-10"
              />
            </div>
          </Field>
          <Field label="Role">
            <Select value={role} onValueChange={(v) => { setRole(v); setPage(1); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value={SUPER_ADMIN}>Super admin</SelectItem>
                <SelectItem value={ADMIN}>Admin</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Status">
            <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
              <SelectTrigger className="!h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="deactivated">Deactivated</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {isFiltered && (
            <Button variant="outline" className="h-10" onClick={() => { setSearch(""); setRole("all"); setStatus("all"); setPage(1); }}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {isError && (
        <p className="text-sm text-red-600 mb-4">{(error as Error)?.message || "Could not load admins"}</p>
      )}

      {/* Mobile: cards */}
      <div className="md:hidden space-y-3">
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 w-full rounded-xl" />)
          : admins.length === 0
            ? <p className="text-sm text-gray-500 bg-white rounded-xl border border-gray-200 p-4">No admins found.</p>
            : admins.map((a) => (
              <div key={a._id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 break-words">
                    {fullName(a)} {a._id === myId && <span className="text-xs text-gray-500 font-normal">(you)</span>}
                  </p>
                  <p className="text-sm text-gray-500 break-all">{a.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <RoleBadge role={a.role} />
                  <StatusBadge status={a.status} />
                </div>
                <p className="text-xs text-gray-500">
                  {a.activeSessions} active session{a.activeSessions === 1 ? "" : "s"} · Last active {formatDate(a.lastActiveAt, true)}
                </p>
                <RowActions admin={a} isSelf={a._id === myId} open={setDialog} />
              </div>
            ))}
      </div>

      {/* Tablet / desktop: table */}
      <div className="hidden md:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full min-w-[860px]">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left text-sm font-semibold text-[#8B8B8B]">
              <th className="px-4 py-3">ADMIN</th>
              <th className="px-4 py-3">ROLE</th>
              <th className="px-4 py-3">STATUS</th>
              <th className="px-4 py-3">SESSIONS</th>
              <th className="px-4 py-3">CREATED</th>
              <th className="px-4 py-3">ACTIONS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}><td colSpan={6} className="px-4 py-4"><Skeleton className="h-8 w-full" /></td></tr>
              ))
              : admins.length === 0
                ? <tr><td colSpan={6} className="px-4 py-6 text-sm text-gray-500">No admins found.</td></tr>
                : admins.map((a) => (
                  <tr key={a._id} className="hover:bg-gray-50 align-top">
                    <td className="px-4 py-4">
                      <p className="font-semibold text-gray-900">
                        {fullName(a)} {a._id === myId && <span className="text-xs text-gray-500 font-normal">(you)</span>}
                      </p>
                      <p className="text-sm text-gray-500">{a.email}</p>
                    </td>
                    <td className="px-4 py-4"><RoleBadge role={a.role} /></td>
                    <td className="px-4 py-4"><StatusBadge status={a.status} /></td>
                    <td className="px-4 py-4 text-sm text-gray-700">
                      {a.activeSessions} active session{a.activeSessions === 1 ? "" : "s"}
                      <p className="text-xs text-gray-400">Last active {formatDate(a.lastActiveAt, true)}</p>
                    </td>
                    <td className="px-4 py-4 text-sm text-gray-700 whitespace-nowrap">{formatDate(a.createdAt)}</td>
                    <td className="px-4 py-4"><RowActions admin={a} isSelf={a._id === myId} open={setDialog} /></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 mt-4">
          <span className="text-sm text-gray-500 mr-2">Page {pagination.currentPage} of {pagination.totalPages}</span>
          <Button variant="outline" size="sm" disabled={!pagination.hasPrevPage} onClick={() => setPage((p) => Math.max(p - 1, 1))}>Previous</Button>
          <Button variant="outline" size="sm" disabled={!pagination.hasNextPage} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}

      {/* ── Dialogs ── */}
      <Dialog open={!!dialog} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-lg max-h-[90vh] overflow-y-auto">
          {dialog?.type === "create" && (
            <>
              <DialogHeader>
                <DialogTitle>Add admin</DialogTitle>
                <DialogDescription>Creates a new admin login for a team member.</DialogDescription>
              </DialogHeader>
              <AdminForm
                initial={toFormValues()}
                withPassword
                roleLocked={false}
                submitting={mutation.isPending}
                submitLabel="Create admin"
                onCancel={close}
                onSubmit={(v) => mutation.mutate({
                  path: "/admins", method: "POST", success: "Admin created",
                  body: { ...v, email: v.email.trim(), phone: v.phone.trim() || undefined },
                })}
              />
            </>
          )}

          {dialog?.type === "edit" && (
            <>
              <DialogHeader>
                <DialogTitle>Edit admin</DialogTitle>
                <DialogDescription>{dialog.admin.email}</DialogDescription>
              </DialogHeader>
              <AdminForm
                initial={toFormValues(dialog.admin)}
                withPassword={false}
                roleLocked={dialog.admin._id === myId}
                submitting={mutation.isPending}
                submitLabel="Save changes"
                onCancel={close}
                onSubmit={(v) => mutation.mutate({
                  path: `/admins/${dialog.admin._id}`, method: "PUT", success: "Admin updated",
                  body: { firstName: v.firstName, lastName: v.lastName, role: v.role, email: v.email.trim(), phone: v.phone.trim() },
                })}
              />
            </>
          )}

          {dialog?.type === "password" && (
            <>
              <DialogHeader>
                <DialogTitle>Reset password</DialogTitle>
                <DialogDescription>
                  {fullName(dialog.admin)} will be signed out on every device and must use the new password.
                </DialogDescription>
              </DialogHeader>
              <PasswordForm
                submitting={mutation.isPending}
                onCancel={close}
                onSubmit={(password) => mutation.mutate({
                  path: `/admins/${dialog.admin._id}/reset-password`, method: "PUT", success: "Password reset", body: { password },
                })}
              />
            </>
          )}

          {dialog?.type === "status" && (
            <>
              <DialogHeader>
                <DialogTitle>{dialog.admin.status === "active" ? "Deactivate admin" : "Activate admin"}</DialogTitle>
                <DialogDescription>
                  {dialog.admin.status === "active"
                    ? `${fullName(dialog.admin)} will be signed out immediately and cannot sign in until reactivated.`
                    : `${fullName(dialog.admin)} will be able to sign in again.`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={close}>Cancel</Button>
                <Button
                  disabled={mutation.isPending}
                  onClick={() => {
                    const deactivate = dialog.admin.status === "active";
                    mutation.mutate({
                      path: `/admins/${dialog.admin._id}/${deactivate ? "deactivate" : "activate"}`,
                      method: "PUT",
                      success: deactivate ? "Admin deactivated" : "Admin activated",
                    });
                  }}
                >
                  {dialog.admin.status === "active" ? "Deactivate" : "Activate"}
                </Button>
              </DialogFooter>
            </>
          )}

          {dialog?.type === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle>Delete admin</DialogTitle>
                <DialogDescription>
                  {fullName(dialog.admin)} loses access immediately. Their past actions stay in the activity log.
                  The email {dialog.admin.email} cannot be used for a new account.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={close}>Cancel</Button>
                <Button
                  className="bg-red-600 hover:bg-red-700 text-white"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ path: `/admins/${dialog.admin._id}`, method: "DELETE", success: "Admin deleted" })}
                >
                  Delete admin
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
