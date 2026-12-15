"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import s from "./market.module.css";

type Suggestion = { kind: "word" | "listing"; label: string; href?: string };

export function SearchBox({ action, defaultValue, hidden }: { action: string; defaultValue: string; hidden: Record<string, string> }) {
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState(defaultValue);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const term = value.split(/\s+/).pop() ?? "";
  const wantsSuggestions = term.length >= 2 && !term.includes(":");

  useEffect(() => {
    if (!wantsSuggestions) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { words: string[]; titles: { title: string; publicId: string }[] };
        setItems([
          ...data.words.map((w) => ({ kind: "word" as const, label: w })),
          ...data.titles.map((t) => ({ kind: "listing" as const, label: t.title, href: `/listing/${t.publicId}` })),
        ]);
        setActive(-1);
      } catch {
        // aborted or offline: keep the box usable without suggestions
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [term, wantsSuggestions]);

  function choose(item: Suggestion) {
    setOpen(false);
    if (item.href) return router.push(item.href);
    const words = value.split(/\s+/);
    words[words.length - 1] = item.label;
    setValue(words.join(" ") + " ");
  }

  const showList = open && wantsSuggestions && items.length > 0;

  return (
    <form ref={formRef} action={action} method="get" role="search" className={s.search}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input
        name="q"
        type="search"
        value={value}
        placeholder="Search niches, titles, filters"
        aria-label="Search listings"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            choose(items[active]!);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <button type="submit">Search</button>
      {showList && (
        <ul id={listId} role="listbox" className={s.suggest}>
          {items.map((item, i) => (
            <li
              key={`${item.kind}-${item.label}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
            >
              <span>{item.label}</span>
              <small>{item.kind === "word" ? "keyword" : "listing"}</small>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
