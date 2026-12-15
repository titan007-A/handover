"use client";

import { inputClass } from "@/components/ui";
import { SORTS, type Sort } from "@/lib/search/parse";

export function SortSelect({ action, value, hidden }: { action: string; value: Sort; hidden: Record<string, string> }) {
  return (
    <form action={action} method="get">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className="visually-hidden" htmlFor="sort">Sort by</label>
      <select
        id="sort"
        name="sort"
        className={inputClass}
        style={{ minHeight: 40, fontSize: "0.9rem", width: "auto" }}
        defaultValue={value}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        {Object.entries(SORTS).map(([k, label]) => (
          <option key={k} value={k}>{label}</option>
        ))}
      </select>
      <noscript>
        <button type="submit">Sort</button>
      </noscript>
    </form>
  );
}
