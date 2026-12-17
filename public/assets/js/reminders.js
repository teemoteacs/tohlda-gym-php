(() => {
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
})();
