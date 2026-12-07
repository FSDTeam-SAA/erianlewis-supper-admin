"use client";

import React from "react";
import Link from "next/link";

interface ActivityItem {
  _id: string;
  action: string;
  actor: { email?: string; name?: string; role?: string };
  entity?: { type?: string; id?: string | null; label?: string };
  summary?: string;
  createdAt: string;
}

interface Props {
  recentActivity?: ActivityItem[];
}

const ACTION_LABELS: Record<string, string> = { create: "Created", update: "Updated", delete: "Deleted" };

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleString();
}

function describe(item: ActivityItem) {
  const action = ACTION_LABELS[item.action] ?? item.action.replace(/_/g, " ");
  const entity = item.entity?.type ? item.entity.type.replace(/_/g, " ") : "";
  return `${action} ${entity}`.trim();
}

function RecentPlatformActivity({ recentActivity }: Props) {
  return (
    <div className="bg-gray-50 pb-10">
      <div className="bg-white">
        <div className="flex items-center justify-between gap-3 px-5 md:px-6 pt-5 pb-3">
          <h2 className="text-lg md:text-[24px] font-medium text-black leading-tight">Recent Platform Activity</h2>
          <Link href="/activity-log" className="text-sm font-medium text-sky-700 hover:underline whitespace-nowrap">
            View all
          </Link>
        </div>

        <div className="overflow-y-auto max-h-[420px] divide-y divide-gray-100 custom-scrollbar">
          {recentActivity && recentActivity.length > 0 ? (
            recentActivity.map((item) => (
              <div key={item._id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-6 px-5 md:px-6 py-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-800 break-words">
                    {describe(item)}
                    {item.entity?.label ? <span className="font-normal text-gray-600"> · {item.entity.label}</span> : null}
                  </p>
                  {item.summary && item.summary !== ACTION_LABELS[item.action] && (
                    <p className="text-xs text-gray-500 mt-0.5 break-words">{item.summary}</p>
                  )}
                  <p className="text-xs text-gray-400 mt-0.5 break-all">
                    {item.actor?.name || item.actor?.email} · {item.actor?.role}
                  </p>
                </div>
                <p className="text-xs sm:text-sm text-gray-400 whitespace-nowrap">{formatDate(item.createdAt)}</p>
              </div>
            ))
          ) : (
            <p className="px-6 py-4 text-sm text-gray-400">No recent activity.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default RecentPlatformActivity;
