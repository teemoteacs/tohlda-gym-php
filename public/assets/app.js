(() => {
  const checkinInput = document.getElementById("quick-checkin-input");

  document.addEventListener("keydown", (event) => {
    if (
      event.key === "/" &&
      !document.querySelector("dialog[open], #member-drawer.is-open") &&
      document.activeElement &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
    ) {
      event.preventDefault();
      if (checkinInput) {
        checkinInput.focus();
        checkinInput.select();
      }
    }
  });

  document.querySelectorAll("[data-open-modal]").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const targetId = trigger.getAttribute("data-open-modal");
      const dialog = targetId ? document.getElementById(targetId) : null;
      if (dialog && typeof dialog.showModal === "function") {
        dialog.showModal();
      }
    });
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dialog = btn.closest("dialog");
      if (dialog) {
        dialog.close();
      }
    });
  });

  document.querySelectorAll("dialog.modal").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        dialog.close();
      }
    });
  });

  const registerPlan = document.getElementById("reg-plan");
  const registerAmount = document.getElementById("reg-amount");
  if (registerPlan && registerAmount) {
    registerPlan.addEventListener("change", () => {
      const price = registerPlan.selectedOptions[0]?.getAttribute("data-price");
      if (price) {
        registerAmount.value = price;
      }
    });
  }

  const renewModal = document.getElementById("modal-renew");
  const renewMemberId = document.getElementById("renew-member-id");
  const renewMemberLabel = document.getElementById("renew-member-label");
  const renewPlan = document.getElementById("renew-plan");
  const renewAmount = document.getElementById("renew-amount");

  document.querySelectorAll("[data-renew-member]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-renew-member") || "";
      const name = btn.getAttribute("data-member-name") || "";
      const plan = btn.getAttribute("data-member-plan") || "monthly";
      if (renewMemberId) renewMemberId.value = id;
      if (renewMemberLabel) renewMemberLabel.textContent = name;
      if (renewPlan) {
        renewPlan.value = plan;
        const price = renewPlan.selectedOptions[0]?.getAttribute("data-price");
        if (price && renewAmount) renewAmount.value = price;
      }
      if (renewModal && typeof renewModal.showModal === "function") {
        renewModal.showModal();
      }
    });
  });

  if (renewPlan && renewAmount) {
    renewPlan.addEventListener("change", () => {
      const price = renewPlan.selectedOptions[0]?.getAttribute("data-price");
      if (price) {
        renewAmount.value = price;
      }
    });
  }

  document.querySelectorAll("[data-dismiss-notice]").forEach((btn) => {
    btn.addEventListener("click", () => btn.closest(".notice")?.remove());
  });

  const themeToggle = document.querySelector("[data-theme-toggle]");
  const themeLabel = document.querySelector("[data-theme-label]");
  const applyTheme = (theme) => {
    document.documentElement.dataset.theme = theme;
    document.querySelector("meta[name=theme-color]").content = theme === "light" ? "#f4f4f4" : "#000000";
    if (themeLabel) themeLabel.textContent = theme === "light" ? "Dark mode" : "Light mode";
  };
  applyTheme(document.documentElement.dataset.theme || "dark");
  themeToggle?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next);
    try {
      localStorage.setItem("tohlda-gym:theme", next);
    } catch {}
  });

  const root = document.documentElement;
  if (root.classList.contains("intro")) {
    const events = ["pointerdown", "keydown", "wheel"];
    const end = () => {
      root.classList.remove("intro");
      if (location.search === "" || location.search.includes("tab=overview")) {
        setTimeout(() => document.getElementById("quick-checkin-input")?.focus({ preventScroll: true }), 120);
      }
      events.forEach((type) => removeEventListener(type, end, true));
    };
    events.forEach((type) => addEventListener(type, end, { capture: true, passive: true }));
    setTimeout(end, 1900);
  }

  const drawer = document.getElementById("member-drawer");
  const backdrop = document.getElementById("drawer-backdrop");
  const closeDrawer = () => {
    if (!drawer || !backdrop) return;
    drawer.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    const url = new URL(window.location.href);
    if (url.searchParams.has("inspect")) {
      url.searchParams.delete("inspect");
      window.history.replaceState({}, "", url.toString());
    }
  };

  document.querySelectorAll("[data-close-drawer]").forEach((el) => {
    el.addEventListener("click", closeDrawer);
  });
  if (backdrop) {
    backdrop.addEventListener("click", closeDrawer);
  }
  document.addEventListener("keydown", (event) => {
    if (document.querySelector("dialog[open]")) return;
    if (event.key === "Escape" && drawer?.classList.contains("is-open")) {
      closeDrawer();
    }
  });
})();
