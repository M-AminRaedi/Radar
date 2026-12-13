import { staffAuth } from "./staff-auth.js";

export function setupStaffLogin() {
  const form = document.querySelector("#staff-auth-form");
  const status = document.querySelector("#staff-auth-status");
  const submit = form?.querySelector(".auth-submit");
  const password = document.querySelector("#staff-password");
  const passwordToggle = document.querySelector("#toggle-staff-password");
  if (!form || !status || !submit || !password || !passwordToggle) {
    throw new Error("ساختار فرم ورود مدیر کامل نیست.");
  }

  function showStatus(message, type = "") {
    status.textContent = message;
    status.classList.toggle("is-error", type === "error");
    status.classList.toggle("is-info", type === "info");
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
    form.classList.add("was-validated");
    if (!form.reportValidity()) return;

    const data = new FormData(form);
    submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    showStatus("در حال بررسی حساب آزمایشی…", "info");
    try {
      await staffAuth.signInWithPassword(data.get("email"), data.get("password"));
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
