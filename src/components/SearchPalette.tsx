"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import type { MemberSnapshot } from "@/lib/domain";
import { StatusMark } from "./StatusMark";
import { memberMark } from "./MemberBits";
import { IconArrowRight, IconSearch } from "./Icons";

export interface PaletteTab {
  key: string;
  label: string;
}

type ShellProps = { title: string; onClose: () => void; className?: string; children: ReactNode };

type Item =
  | { kind: "member"; id: string; member: MemberSnapshot }
  | { kind: "tab"; id: string; tab: PaletteTab };

export function SearchPalette({
  Shell,
  members,
  tabs,
  showBranch,
  onClose,
  onOpenMember,
  onGoTab,
}: {
  Shell: ComponentType<ShellProps>;
  members: MemberSnapshot[];
  tabs: PaletteTab[];
  showBranch: boolean;
  onClose: () => void;
  onOpenMember: (id: number) => void;
  onGoTab: (key: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    const matched = q
      ? members
          .filter((m) => {
            const hay = `${m.fullName} ${m.memberCode} ${m.email}`.toLowerCase();
            if (hay.includes(q)) return true;
            return digits.length >= 3 && m.phone.replace(/\D/g, "").includes(digits);
          })
          .slice(0, 8)
      : [];
    const tabItems = tabs.filter((t) => !q || t.label.toLowerCase().includes(q));
    return [
      ...matched.map<Item>((m) => ({ kind: "member", id: `m-${m.id}`, member: m })),
      ...tabItems.map<Item>((t) => ({ kind: "tab", id: `t-${t.key}`, tab: t })),
    ];
  }, [query, members, tabs]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(item: Item | undefined) {
    if (!item) return;
    onClose();
    if (item.kind === "member") onOpenMember(item.member.id);
    else onGoTab(item.tab.key);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[active]);
    }
  }

  const activeId = items[active] ? `palette-${items[active].id}` : undefined;
  const hasMembers = items.some((i) => i.kind === "member");

  return (
    <Shell title="Search" onClose={onClose} className="palette">
      <div className="palette-field">
        <IconSearch />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={activeId}
          aria-label="Search members or jump to a page"
          placeholder="Name, code, phone or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
          data-autofocus
        />
      </div>
      <ul className="palette-list" id="palette-list" role="listbox" ref={listRef} aria-label="Results">
        {query.trim() && !hasMembers && <li className="palette-empty">No members match.</li>}
        {items.map((item, index) => {
          const isActive = index === active;
          const common = {
            id: `palette-${item.id}`,
            role: "option" as const,
            "aria-selected": isActive,
            "data-index": index,
            className: `palette-item${isActive ? " is-active" : ""}`,
            onMouseMove: () => setActive(index),
            onClick: () => choose(item),
          };
          if (item.kind === "member") {
            const m = item.member;
            const mark = memberMark(m);
            return (
              <li key={item.id} {...common}>
                <span className="palette-main">
                  <span className="palette-name">{m.fullName}</span>
                  <span className="palette-meta tabular">
                    {m.memberCode}
                    {showBranch ? ` · ${m.branchName}` : ""}
                  </span>
                </span>
                {mark && <StatusMark tone={mark.tone}>{mark.text}</StatusMark>}
              </li>
            );
          }
          return (
            <li key={item.id} {...common}>
              <span className="palette-main">
                <span className="palette-name">{item.tab.label}</span>
              </span>
              <IconArrowRight className="palette-go" />
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}
