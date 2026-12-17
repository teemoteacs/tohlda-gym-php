(() => {
  const checkinInput = document.getElementById("quick-checkin-input");

  document.addEventListener("keydown", (event) => {
    if (
      event.key === "/" &&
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

  document.querySelectorAll("[data-insert-var]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const token = chip.getAttribute("data-insert-var") || "";
      const targetId = chip.getAttribute("data-target") || "";
      const textarea = document.getElementById(targetId);
      if (!textarea) return;
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      textarea.value =
        textarea.value.slice(0, start) + token + textarea.value.slice(end);
      textarea.focus();
      const cursor = start + token.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  });

  const toast = document.getElementById("flash-toast");
  if (toast) {
    let timer = setTimeout(() => {
      toast.classList.add("is-hiding");
      setTimeout(() => toast.remove(), 340);
    }, 4500);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        clearTimeout(timer);
      } else {
        timer = setTimeout(() => {
          toast.classList.add("is-hiding");
          setTimeout(() => toast.remove(), 340);
        }, 3000);
      }
    });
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
    if (event.key === "Escape" && drawer?.classList.contains("is-open")) {
      closeDrawer();
    }
  });
})();
