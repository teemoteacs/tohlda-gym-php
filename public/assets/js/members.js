(() => {
  const syncRadios = (prefix) => {
    const select = document.getElementById(prefix + "-plan");
    if (!select) return;
    document.querySelectorAll('[data-plan-radio="' + prefix + '"]').forEach((radio) => {
      radio.checked = radio.value === select.value;
    });
  };

  ["reg", "renew"].forEach((prefix) => {
    const select = document.getElementById(prefix + "-plan");
    if (!select) return;
    document.querySelectorAll('[data-plan-radio="' + prefix + '"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        if (!radio.checked) return;
        select.value = radio.value;
        select.dispatchEvent(new Event("change"));
      });
    });
  });

  document.querySelectorAll("[data-renew-member]").forEach((btn) => {
    btn.addEventListener("click", () => queueMicrotask(() => syncRadios("renew")));
  });

  const register = document.getElementById("modal-register");
  register?.querySelector("form")?.addEventListener("reset", () => queueMicrotask(() => syncRadios("reg")));

  const drawer = document.getElementById("member-drawer");
  if (drawer?.classList.contains("is-open")) {
    const opener = document.activeElement;
    document.getElementById("drawer-title")?.focus({ preventScroll: true });
    drawer.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const items = [...drawer.querySelectorAll("button, a[href], input:not([type=hidden]), [tabindex='-1']#drawer-title")].filter(
        (el) => el.offsetParent !== null
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    const observer = new MutationObserver(() => {
      if (drawer.classList.contains("is-open")) return;
      observer.disconnect();
      const row = document.querySelector(".members-open");
      (opener && opener !== document.body ? opener : row)?.focus({ preventScroll: true });
    });
    observer.observe(drawer, { attributes: true, attributeFilter: ["class"] });
  }

  const root = document.querySelector("[data-members]");
  if (!root) return;

  const input = root.querySelector("[data-members-q]");
  const filterInput = root.querySelector("[data-members-filter-input]");
  const status = root.querySelector("[data-members-status]");
  const empty = root.querySelector("[data-members-empty]");
  const chips = [...root.querySelectorAll("[data-chip]")];
  const rows = [...root.querySelectorAll(".members-row")].map((el) => ({
    el,
    text: el.dataset.search || "",
    groups: (el.dataset.groups || "").split(" "),
  }));
  let filter = filterInput?.value || "all";

  const apply = () => {
    const terms = (input?.value || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const counts = {};
    let shown = 0;
    rows.forEach((row) => {
      const match = terms.every((t) => row.text.includes(t));
      if (match) row.groups.forEach((g) => (counts[g] = (counts[g] || 0) + 1));
      const visible = match && row.groups.includes(filter);
      row.el.hidden = !visible;
      if (visible) shown++;
    });
    chips.forEach((chip) => {
      const key = chip.dataset.chip;
      const active = key === filter;
      chip.classList.toggle("is-active", active);
      if (active) chip.setAttribute("aria-current", "true");
      else chip.removeAttribute("aria-current");
      const count = chip.querySelector("[data-chip-count]");
      if (count) count.textContent = (counts[key] || 0).toLocaleString();
    });
    if (status) status.textContent = shown + (shown === 1 ? " member" : " members") + " shown";
    if (empty) empty.hidden = shown > 0;
    if (filterInput) filterInput.value = filter;

    const url = new URL(window.location.href);
    url.searchParams.set("filter", filter);
    if (input?.value.trim()) url.searchParams.set("q", input.value.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url.toString());
    chips.forEach((chip) => {
      const href = new URL(chip.href, window.location.href);
      if (input?.value.trim()) href.searchParams.set("q", input.value.trim());
      else href.searchParams.delete("q");
      chip.href = href.toString();
    });
  };

  input?.addEventListener("input", apply);
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && input.value) {
      event.preventDefault();
      event.stopPropagation();
      input.value = "";
      apply();
    }
  });
  root.querySelector("[data-members-search]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    apply();
    rows.find((r) => !r.el.hidden)?.el.querySelector(".members-open")?.focus();
  });
  chips.forEach((chip) => {
    chip.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      filter = chip.dataset.chip || "all";
      apply();
    });
  });

  if (input?.value) apply();
})();
