import { toggleUtilityClass, addUtilityClass } from "./tailwind-utilities.js";
import { staffAuth } from "./staff-auth.js";
import { detectServer, api } from "./server-api.js";

export function setupStaffLogin() {
  const form = document.querySelector("#staff-auth-form");
  const status = document.querySelector("#staff-auth-status");
  const submit = form?.querySelector("[data-ui~='auth-submit']");
  const password = document.querySelector("#staff-password");
  const passwordToggle = document.querySelector("#toggle-staff-password");
  if (!form || !status || !submit || !password || !passwordToggle) {
    throw new Error("ساختار فرم ورود مدیر کامل نیست.");
  }

  function showStatus(message, type = "") {
    status.textContent = message;
    toggleUtilityClass(status, "is-error", type === "error", "[color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_10%,_var(--surface))]");
    toggleUtilityClass(status, "is-info", type === "info", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_10%,_var(--surface))]");
  }

  try {
    if (staffAuth.getStaffUser()) window.location.replace("admin.html");
  } catch (error) {
    showStatus(error.message, "error");
  }

  passwordToggle.addEventListener("click", () => {
    const isVisible = password.type === "text";
    password.type = isVisible ? "password" : "text";
    passwordToggle.textContent = isVisible ? "نمایش" : "مخفی";
    passwordToggle.setAttribute("aria-label", isVisible ? "نمایش گذرواژه" : "مخفی کردن گذرواژه");
    passwordToggle.setAttribute("aria-pressed", String(!isVisible));
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    addUtilityClass(form, "was-validated", "[border-color:var(--danger)]");
    if (!form.reportValidity()) return;

    const data = new FormData(form);
    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    const server = await detectServer();
    showStatus(server ? "در حال بررسی حساب سرور…" : "در حال بررسی حساب آزمایشی…", "info");
    try {
      if (server) {
        await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: data.get("email"), password: data.get("password") })
        });
      } else {
        await staffAuth.signInWithPassword(data.get("email"), data.get("password"));
      }
      window.location.replace("admin.html");
    } catch (error) {
      showStatus(error.message, "error");
      password.value = "";
      submit.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });
}

setupStaffLogin();
