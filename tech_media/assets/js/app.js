/* Start-up and routing. Addresses look like #/services/svc_001/checklist/before */
(function () {
  const { h, button, empty, closeModal } = Hub.ui;
  const root = document.getElementById("app");
  let lastHash = null;

  function route() {
    const [page = "dashboard", ...params] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    return { page, params };
  }

  function render() {
    const { page, params } = route();
    const same = lastHash === location.hash;
    const scroll = window.scrollY;
    const focusedId = same && document.activeElement ? document.activeElement.id : "";
    lastHash = location.hash;

    let body;
    const screen = Hub.screens[page];
    try {
      if (!screen) body = empty("That page does not exist.", Hub.ui.link("Go to the dashboard", "#/dashboard", "primary"));
      else if (!Hub.auth.canSee(page)) body = empty(`The ${Hub.auth.ROLES[Hub.auth.role].label} demo role cannot open this page.`, Hub.ui.link("Go to the dashboard", "#/dashboard", "primary"));
      else body = screen(params);
    } catch (error) {
      console.error(error);
      body = empty("This screen could not be shown. Reload the page, or reset the demo data in Settings.", button("Reload", () => location.reload()));
    }
    const main = h("main", { id: "main", tabindex: "-1" },
      !Hub.store.persistent && Hub.ui.notice("This browser is blocking storage or it is full, so recent changes will be lost when you close or reload the page."),
      body);
    root.replaceChildren(Hub.navigation.build(page, main));

    if (same) {
      window.scrollTo(0, scroll);
      const again = focusedId && document.getElementById(focusedId);
      if (again) again.focus({ preventScroll: true });
    } else window.scrollTo(0, 0);
  }

  Hub.app = {
    refresh: render,
    go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  };

  document.getElementById("skip-link").addEventListener("click", (e) => { e.preventDefault(); const m = document.getElementById("main"); if (m) m.focus(); });
  window.addEventListener("hashchange", () => { closeModal(); render(); });

  Hub.store.init().then(render).catch((error) => {
    console.warn(error);
    root.replaceChildren(empty(error.message + " Resetting restores the original sample data.",
      button("Reset demo data", () => { Hub.store.reset(); render(); }, { kind: "primary" })));
  });
})();
