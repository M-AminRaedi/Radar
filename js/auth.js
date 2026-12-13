export function setupAuthPage() {
  const form = document.querySelector("#auth-page-form");
  const status = document.querySelector("#auth-status");
  if (!form || !status) {
    throw new Error("ساختار صفحه حساب کاربری کامل نیست.");
  }
  form.noValidate = true;

  const password = document.querySelector("#auth-password");
  const confirmation = document.querySelector("#auth-confirm-password");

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
  form.addEventListener("input", () => {
    status.textContent = "";
    status.classList.remove("is-info");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    form.classList.add("was-validated");
    updateConfirmationValidity();
    if (!form.reportValidity()) return;

    status.textContent = form.dataset.authMode === "register"
      ? "فرم معتبر است؛ حساب واقعی ساخته نشد و اطلاعاتی ذخیره نشده است."
      : "این نسخه به سامانه احراز هویت متصل نیست؛ ورود واقعی انجام نشد.";
    status.classList.add("is-info");
  });
}
