"use client";

import React, { useState } from "react";

interface IslandItem {
  _id: string;
  count: number;
  islandName: string;
}

interface Props {
  listingsByIsland?: IslandItem[];
  accountsByIsland?: IslandItem[];
}

function IslandCard({ title, items, unit }: { title: string; items?: IslandItem[]; unit: string }) {
  const [expanded, setExpanded] = useState(false);
  const total = items?.reduce((sum, i) => sum + i.count, 0) ?? 0;
  const islands = new Set(items?.map((i) => i.islandName)).size;

  return (
    <div className="bg-white p-5 md:p-6 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg md:text-[24px] font-medium text-black leading-tight">{title}</h2>
          <p className="text-sm md:text-base text-[#9A9A9A] mt-2">
            {total} total across {islands} island{islands !== 1 ? "s" : ""}
          </p>
        </div>
        <button
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="shrink-0 text-base md:text-lg font-medium text-red-500 hover:text-red-600"
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
      </div>
      {expanded && (
        <div className="mt-4 space-y-2">
          {items?.length ? (
            items.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 py-1 border-b border-gray-50">
                <span className="text-sm text-gray-800 min-w-0 break-words">{item.islandName}</span>
                <span className="text-sm text-gray-400 whitespace-nowrap">{item.count} {unit}</span>
              </div>
            ))
          ) : (
            <p className="text-sm text-gray-400">Nothing yet.</p>
          )}
        </div>
      )}
    </div>
  );
}

// Listings and owner profiles per island.
function AbandonedSignups({ listingsByIsland, accountsByIsland }: Props) {
  return (
    <div className="bg-gray-50 my-6 md:my-8 grid grid-cols-1 md:grid-cols-2 gap-4">
      <IslandCard title="Listings by Island" items={listingsByIsland} unit="listings" />
      <IslandCard title="Owner Profiles by Island" items={accountsByIsland} unit="profiles" />
    </div>
  );
}

export default AbandonedSignups;
