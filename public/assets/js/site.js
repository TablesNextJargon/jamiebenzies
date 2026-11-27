(() => {
  for (const facade of document.querySelectorAll("[data-embed-src]")) {
    facade.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      event.preventDefault();

      const iframe = document.createElement("iframe");
      iframe.className = "embed-iframe";
      if (facade.classList.contains("embed-facade--video")) iframe.classList.add("embed-iframe--video");
      if (facade.classList.contains("embed-facade--hero")) iframe.classList.add("embed-iframe--hero");
      iframe.src = facade.dataset.embedSrc;
      iframe.title = facade.dataset.embedTitle || "Embedded media";
      if (facade.dataset.embedAllow) iframe.allow = facade.dataset.embedAllow;
      if (facade.dataset.embedHeight) iframe.style.height = facade.dataset.embedHeight;
      iframe.allowFullscreen = true;
      iframe.loading = "eager";
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      facade.replaceWith(iframe);
    });
  }
})();

(() => {
  const forms = document.querySelectorAll("form[data-form]");
  const widgets = new Map();

  const setStatus = (form, message, kind) => {
    const status = form.querySelector(".form-status");
    if (!status) return;
    status.textContent = message;
    status.classList.remove("is-error", "is-success");
    if (kind) status.classList.add(`is-${kind}`);
  };

  const setBusy = (form, busy) => {
    const button = form.querySelector('button[type="submit"]');
    if (!button) return;
    if (busy) {
      button.dataset.label = button.textContent;
      button.textContent = "Sending...";
      button.disabled = true;
      form.setAttribute("aria-busy", "true");
    } else {
      button.textContent = button.dataset.label || "Send";
      button.disabled = false;
      form.removeAttribute("aria-busy");
    }
  };

  const renderWidgets = () => {
    if (!window.turnstile || typeof window.turnstile.render !== "function") return;
    document.querySelectorAll("[data-turnstile]").forEach((container) => {
      if (container.dataset.rendered === "true") return;
      const form = container.closest("form");
      if (!form) return;
      try {
        const widgetId = window.turnstile.render(container, {
          sitekey: container.dataset.sitekey,
          action: container.dataset.action,
          theme: "dark",
        });
        widgets.set(form, widgetId);
        container.dataset.rendered = "true";
      } catch (error) {
        setStatus(form, "Verification could not load. Please refresh and try again.", "error");
      }
    });
  };

  if (window.turnstile && typeof window.turnstile.render === "function") {
    renderWidgets();
  } else {
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (window.turnstile && typeof window.turnstile.render === "function") {
        window.clearInterval(timer);
        renderWidgets();
      } else if (attempts >= 75) {
        window.clearInterval(timer);
        document.querySelectorAll("[data-turnstile]").forEach((container) => {
          if (container.dataset.rendered === "true") return;
          const form = container.closest("form");
          if (form) setStatus(form, "Verification could not load. Please refresh and try again.", "error");
        });
      }
    }, 200);
  }

  for (const form of forms) {
    form.addEventListener("submit", async (event) => {
      if (!window.fetch) return;

      event.preventDefault();
      setStatus(form, "");

      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      const hasTurnstile = !!form.querySelector("[data-turnstile]");
      const widgetId = widgets.get(form);
      if (hasTurnstile) {
        if (widgetId === undefined) {
          setStatus(form, "Verification is still loading. Please try again in a moment.", "error");
          return;
        }

        const token = form.querySelector('[name="cf-turnstile-response"]');
        if (!token || !token.value) {
          setStatus(form, "Please complete the verification and try again.", "error");
          return;
        }
      }

      setBusy(form, true);

      try {
        const response = await fetch(form.action, {
          method: "POST",
          body: new FormData(form),
          headers: { Accept: "application/json" },
          credentials: "same-origin",
        });

        let payload = null;
        try {
          payload = await response.json();
        } catch (error) {
          payload = null;
        }

        if (response.ok && payload && payload.ok) {
          setStatus(form, payload.message || "Thanks for contacting us! We will be in touch with you shortly.", "success");
          form.reset();
          if (widgetId !== undefined) window.turnstile.reset(widgetId);
        } else {
          const message =
            payload && payload.message
              ? payload.message
              : "We couldn't send your message right now. Please try again.";
          setStatus(form, message, "error");
          if (widgetId !== undefined) window.turnstile.reset(widgetId);
        }
      } catch (error) {
        setStatus(form, "We couldn't send your message right now. Please check your connection and try again.", "error");
        if (widgetId !== undefined) window.turnstile.reset(widgetId);
      } finally {
        setBusy(form, false);
      }
    });
  }
})();
