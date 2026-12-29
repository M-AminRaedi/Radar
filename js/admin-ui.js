// رفتارهای ظاهری پنل مدیریت: تب‌ها، منوی کشویی موبایل و جمع‌شدن سایدبار
const app = document.querySelector("#admin-app");
const toggle = document.querySelector("#sidebar-collapse");
const compact = window.matchMedia("(max-width: 1000px)");

function syncExpanded() {
  const open = compact.matches ? app.dataset.drawer === "open" : app.dataset.sidebar !== "collapsed";
  toggle?.setAttribute("aria-expanded", String(open));
}

function setDrawer(open) {
  app.dataset.drawer = open ? "open" : "closed";
  document.body.style.overflow = open ? "hidden" : "";
  syncExpanded();
}

function selectTab(tab) {
  tab?.closest("[data-tabs]")?.querySelectorAll('[role="tab"]').forEach((item) => {
    const active = item === tab;
    item.setAttribute("aria-selected", String(active));
    item.tabIndex = active ? 0 : -1;
    const panel = document.getElementById(item.getAttribute("aria-controls"));
    if (panel) panel.hidden = !active;
  });
}

document.querySelector("#sidebar-collapse")?.addEventListener("click", () => {
  if (compact.matches) {
    setDrawer(app.dataset.drawer !== "open");
  } else {
    app.dataset.sidebar = app.dataset.sidebar === "collapsed" ? "expanded" : "collapsed";
    syncExpanded();
  }
});
document.querySelector("#bottom-more")?.addEventListener("click", () => setDrawer(true));
document.querySelector("#drawer-close")?.addEventListener("click", () => setDrawer(false));
document.querySelector("#admin-scrim")?.addEventListener("click", () => setDrawer(false));
document.addEventListener("keydown", (event) => { if (event.key === "Escape") setDrawer(false); });
document.querySelectorAll(".admin-sidebar [data-admin-view]").forEach((button) => {
  button.addEventListener("click", () => setDrawer(false));
});
compact.addEventListener("change", () => setDrawer(false));

document.querySelectorAll('[data-tabs] [role="tab"]').forEach((tab) => {
  tab.addEventListener("click", () => selectTab(tab));
});
document.addEventListener("admin:tab", (event) => selectTab(document.getElementById(event.detail.id)));

syncExpanded();
