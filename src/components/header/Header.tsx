"use client"
import React, { useEffect, useState } from "react";
import { Shield, Lock } from "lucide-react";
import { signOut, useSession } from "next-auth/react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { isSuperAdmin } from "@/lib/roles";

function Header() {
  const session = useSession();
  const email = session?.data?.user?.email;
  const token = session?.data?.user?.accessToken;
  const role = session?.data?.user?.role;
  const superAdmin = isSuperAdmin(role);
  const roleLabel = superAdmin ? "Super admin" : "Admin";
  const displayName = session?.data?.user?.name?.trim() || email || "";
  const [openAccessModal, setOpenAccessModal] = useState(false);
  const [openLogoutConfirm, setOpenLogoutConfirm] = useState(false);

  // The backend session expired or was ended (e.g. account deactivated): sign in again.
  useEffect(() => {
    if (session.data?.error === "RefreshTokenError") {
      signOut({ callbackUrl: "/signin" });
    }
  }, [session.data?.error]);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const chagepasswordMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_API_URL}/auth/change-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          oldPassword,
          newPassword,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json?.status) {
        throw new Error(json?.message || "Failed to change password");
      }

      return json;
    },
    onSuccess: () => {
      toast.success("Password changed successfully");
      setOldPassword("");
      setNewPassword("");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_API_URL}/auth/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      const json = await res.json();
      if (!res.ok || !json?.status) {
        throw new Error(json?.message || "Failed to logout");
      }
      return json;
    },
    onSuccess: async () => {
      setOpenLogoutConfirm(false);
      setOpenAccessModal(false);
      await signOut({ callbackUrl: "/signin" });
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const handleChangePassword = () => {
    if (!oldPassword.trim() || !newPassword.trim()) {
      toast.error("Please enter current and new password");
      return;
    }
    chagepasswordMutation.mutate();
  };

  return (
    <>
      <header className="w-full" style={{ background: "linear-gradient(90deg, #4F46E5 0%, #7C3AED 100%)" }}>
        <div className="container mx-auto px-4 py-6 md:py-0 md:h-[159px] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          {/* Left Section */}
          <div className="flex items-center gap-3 md:gap-4 min-w-0">
            <Shield className="w-9 h-9 md:w-12 md:h-12 shrink-0 text-white/80 stroke-[1.5]" />
            <div className="flex flex-col min-w-0">
              <h1 className="text-white font-bold text-xl sm:text-2xl md:text-[32px] leading-tight md:leading-[100%]">
                {superAdmin ? "Superadmin Control Center" : "Admin Control Center"}
              </h1>
              <div className="mt-2 md:mt-6">
                <p className="text-white text-sm md:text-base font-normal leading-snug">
                  {superAdmin ? "Platform Owner Dashboard · Full System Authority" : "Platform Admin Dashboard"}
                </p>
                <p className="text-white/90 text-sm md:text-base mt-1 md:mt-3 font-normal leading-snug break-all">
                  Access : {email}
                </p>
              </div>
            </div>
          </div>

          {/* Right Section */}
          <button
            onClick={() => setOpenAccessModal(true)}
            className="flex items-center gap-2 self-start md:self-auto max-w-full rounded-md px-4 py-2 bg-[#FFFFFF1A] hover:bg-white/20 transition-colors"
          >
            <Lock className="w-4 h-4 shrink-0 text-white/80" />
            <span className="text-white text-sm font-medium truncate">
              {displayName} · {roleLabel}
            </span>
          </button>
        </div>
      </header>

      {openAccessModal && (
        <div
          className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpenAccessModal(false);
          }}
        >
          <div className="bg-white w-full max-w-[560px] rounded-xl shadow-2xl p-4">
            <div className="flex items-center justify-between border-b border-gray-200 pb-3">
              <div className="min-w-0">
                <p className="text-lg font-semibold text-gray-900">My account</p>
                <p className="text-sm text-gray-500 truncate">{displayName} · {roleLabel}</p>
              </div>
              <button
                onClick={() => setOpenAccessModal(false)}
                className="text-gray-500 hover:text-gray-700 text-xl leading-none"
              >
                ×
              </button>
            </div>

            <div className="mt-5">
              <p className="text-sm font-medium text-gray-700 mb-3">My password</p>
              <div className="space-y-3">
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full h-10 border border-gray-200 rounded-md px-3 text-sm focus:outline-none focus:border-red-400"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 characters)"
                  className="w-full h-10 border border-gray-200 rounded-md px-3 text-sm focus:outline-none focus:border-red-400"
                />
              </div>

              <button
                onClick={handleChangePassword}
                disabled={chagepasswordMutation.isPending}
                className="mt-4 bg-[#EF6B6B] hover:bg-[#e45757] text-white rounded-md h-10 px-4 text-sm font-medium transition-colors disabled:opacity-60"
              >
                {chagepasswordMutation.isPending ? "Changing..." : "Change password"}
              </button>

              <p className="text-xs text-gray-500 mt-3">
                You&apos;ll stay signed in, but the new password will be required next time.
              </p>

              <div className="border-t border-gray-200 mt-4 pt-4">
                <button
                  onClick={() => setOpenLogoutConfirm(true)}
                  className="w-full h-11 border border-gray-200 rounded-md text-sm font-semibold text-gray-800 hover:bg-gray-50 transition-colors"
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {openLogoutConfirm && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-xl shadow-2xl p-5">
            <h3 className="text-base font-semibold text-gray-900">Confirm Sign out</h3>
            <p className="text-sm text-gray-500 mt-2">
              Are you sure you want to sign out?
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setOpenLogoutConfirm(false)}
                className="px-4 py-2 text-sm border border-gray-200 rounded-md text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={() => logoutMutation.mutate()}
                disabled={logoutMutation.isPending}
                className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-md disabled:opacity-60"
              >
                {logoutMutation.isPending ? "Signing out..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default Header;
