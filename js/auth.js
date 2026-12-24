import { toggleUiState, addUiState } from "./ui-state.js";
import { authStore } from "./auth-store.js";
import { migrateGuestFavorites } from "./storage.js";

// فقط به این صفحه‌های هم‌مبدأ می‌توان بعد از ورود برگشت (جلوگیری از open redirect).
const ALLOWED_NEXT = new Set(["index.html", "news.html", "favorites.html", "account.html"]);

function nextPage() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && ALLOWED_NEXT.has(next) ? next : "index.html";
}

export function setupAuthPage() {
  const form = document.querySelector("#auth-page-form");
  const status = document.querySelector("#auth-status");
  if (!form || !status) {
    throw new Error("ساختار صفحه حساب کاربری کامل نیست.");
  }
  form.noValidate = true;

  const existing = authStore.getSessionUser();
  if (existing) {
    window.location.replace(existing.profileComplete ? nextPage() : "account.html");
    return;
  }

  const mode = form.dataset.authMode;
  const submit = form.querySelector("[data-ui~='auth-submit']");
  const password = document.querySelector("#auth-password");
  const confirmation = document.querySelector("#auth-confirm-password");

  function showStatus(message, type) {
    status.textContent = message;
    toggleUiState(status, "is-error", type === "error");
    toggleUiState(status, "is-info", type === "info");
  }

  function updateConfirmationValidity() {
    if (!password || !confirmation) return;
    confirmation.setCustomValidity(
      confirmation.value && confirmation.value !== password.value
        ? "گذرواژه و تکرار آن یکسان نیستند."
        : ""
    );
  }

  password?.addEventListener("input", updateConfirmationValidity);
  confirmation?.addEventListener("input", updateConfirmationValidity);
  form.addEventListener("input", () => showStatus("", null));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    addUiState(form, "was-validated");
    updateConfirmationValidity();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    submit.disabled = true;
    showStatus(mode === "register" ? "در حال ساخت حساب…" : "در حال بررسی…", "info");
    try {
      const user = mode === "register"
        ? await authStore.register({
          name: data.get("name"),
          email: data.get("email"),
          password: data.get("password"),
          confirmation: data.get("confirm-password")
        })
        : await authStore.login({ email: data.get("email"), password: data.get("password") });
      migrateGuestFavorites(user.id);
      window.location.replace(user.profileComplete ? nextPage() : "account.html");
    } catch (error) {
      showStatus(error.message, "error");
      if (password) password.value = "";
      if (confirmation) confirmation.value = "";
      submit.disabled = false;
    }
  });
}
