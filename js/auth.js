function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createField({ id, label, type, autocomplete, required = true, minLength, help }) {
  const wrapper = createElement("label", "auth-field", label);
  const input = document.createElement("input");
  input.id = id;
  input.name = id;
  input.type = type;
  input.autocomplete = autocomplete;
  input.required = required;
  if (minLength) input.minLength = minLength;
  if (help) {
    const helpId = `${id}-help`;
    input.setAttribute("aria-describedby", helpId);
    wrapper.append(input, createElement("small", "auth-help", help));
  } else {
    wrapper.append(input);
  }
  return { wrapper, input };
}

function createFormStatus() {
  const status = createElement("p", "auth-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  return status;
}

export function setupAuthDialog() {
  const dialog = createElement("dialog", "auth-dialog");
  dialog.setAttribute("aria-labelledby", "auth-title");

  const content = createElement("div", "auth-dialog-content");
  const headingRow = createElement("div", "auth-heading-row");
  const heading = createElement("h2", "", "ورود به AI Radar");
  heading.id = "auth-title";
  const closeButton = createElement("button", "auth-close", "×");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "بستن پنجره");
  closeButton.addEventListener("click", () => dialog.close());
  headingRow.append(heading, closeButton);

  const notice = createElement(
    "p",
    "auth-demo-note",
    "این فرم نمایشی است؛ حساب واقعی ساخته یا تأیید نمی‌شود و رمز عبور ذخیره نخواهد شد."
  );
  const tabs = createElement("div", "auth-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "انتخاب فرم");

  const loginTab = createElement("button", "auth-tab", "ورود");
  loginTab.type = "button";
  loginTab.id = "login-tab";
  loginTab.setAttribute("role", "tab");
  loginTab.setAttribute("aria-controls", "login-panel");
  const signupTab = createElement("button", "auth-tab", "عضویت");
  signupTab.type = "button";
  signupTab.id = "signup-tab";
  signupTab.setAttribute("role", "tab");
  signupTab.setAttribute("aria-controls", "signup-panel");
  tabs.append(loginTab, signupTab);

  const loginPanel = createElement("section", "auth-panel");
  loginPanel.id = "login-panel";
  loginPanel.setAttribute("role", "tabpanel");
  loginPanel.setAttribute("aria-labelledby", "login-tab");
  const loginForm = createElement("form", "auth-form");
  loginForm.noValidate = false;
  const loginEmail = createField({
    id: "login-email", label: "ایمیل", type: "email", autocomplete: "email"
  });
  const loginPassword = createField({
    id: "login-password", label: "گذرواژه", type: "password", autocomplete: "current-password"
  });
  const loginStatus = createFormStatus();
  const loginSubmit = createElement("button", "button button-primary auth-submit", "ورود");
  loginSubmit.type = "submit";
  loginForm.append(loginEmail.wrapper, loginPassword.wrapper, loginSubmit, loginStatus);
  loginPanel.append(loginForm);

  const signupPanel = createElement("section", "auth-panel");
  signupPanel.id = "signup-panel";
  signupPanel.setAttribute("role", "tabpanel");
  signupPanel.setAttribute("aria-labelledby", "signup-tab");
  const signupForm = createElement("form", "auth-form");
  const fullName = createField({
    id: "signup-name", label: "نام", type: "text", autocomplete: "name", minLength: 2
  });
  const signupEmail = createField({
    id: "signup-email", label: "ایمیل", type: "email", autocomplete: "email"
  });
  const password = createField({
    id: "signup-password",
    label: "گذرواژه",
    type: "password",
    autocomplete: "new-password",
    minLength: 8,
    help: "گذرواژه باید دست‌کم ۸ نویسه باشد."
  });
  const confirmation = createField({
    id: "signup-confirm-password",
    label: "تکرار گذرواژه",
    type: "password",
    autocomplete: "new-password",
    help: "گذرواژه را دوباره وارد کنید."
  });
  const signupStatus = createFormStatus();
  const signupSubmit = createElement("button", "button button-primary auth-submit", "ساخت حساب نمایشی");
  signupSubmit.type = "submit";
  signupForm.append(
    fullName.wrapper,
    signupEmail.wrapper,
    password.wrapper,
    confirmation.wrapper,
    signupSubmit,
    signupStatus
  );
  signupPanel.append(signupForm);

  function selectTab(mode) {
    const isLogin = mode === "login";
    loginTab.classList.toggle("active", isLogin);
    signupTab.classList.toggle("active", !isLogin);
    loginTab.setAttribute("aria-selected", String(isLogin));
    signupTab.setAttribute("aria-selected", String(!isLogin));
    loginTab.tabIndex = isLogin ? 0 : -1;
    signupTab.tabIndex = isLogin ? -1 : 0;
    loginPanel.hidden = !isLogin;
    signupPanel.hidden = isLogin;
    heading.textContent = isLogin ? "ورود به AI Radar" : "عضویت در AI Radar";
    loginStatus.textContent = "";
    signupStatus.textContent = "";
  }

  loginTab.addEventListener("click", () => selectTab("login"));
  signupTab.addEventListener("click", () => selectTab("signup"));
  for (const [tab, mode] of [[loginTab, "login"], [signupTab, "signup"]]) {
    tab.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const nextMode = mode === "login" ? "signup" : "login";
        selectTab(nextMode);
        (nextMode === "login" ? loginTab : signupTab).focus();
      }
    });
  }

  function updateConfirmationValidity() {
    confirmation.input.setCustomValidity(
      confirmation.input.value && confirmation.input.value !== password.input.value
        ? "گذرواژه و تکرار آن یکسان نیستند."
        : ""
    );
  }
  confirmation.input.addEventListener("input", updateConfirmationValidity);
  password.input.addEventListener("input", updateConfirmationValidity);

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!loginForm.reportValidity()) return;
    loginSubmit.disabled = true;
    loginForm.setAttribute("aria-busy", "true");
    loginStatus.textContent = "این نسخه به سامانه احراز هویت متصل نیست؛ ورود واقعی انجام نشد.";
    loginStatus.classList.add("is-info");
    loginSubmit.disabled = false;
    loginForm.removeAttribute("aria-busy");
  });

  signupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    updateConfirmationValidity();
    if (!signupForm.reportValidity()) return;
    signupSubmit.disabled = true;
    signupForm.setAttribute("aria-busy", "true");
    signupStatus.textContent = "فرم معتبر است؛ برای عضویت واقعی باید سرویس حساب کاربری متصل شود.";
    signupStatus.classList.add("is-info");
    signupSubmit.disabled = false;
    signupForm.removeAttribute("aria-busy");
  });

  content.append(headingRow, notice, tabs, loginPanel, signupPanel);
  dialog.append(content);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
    }
  });
  document.body.append(dialog);
  selectTab("login");

  return {
    open(mode) {
      selectTab(mode);
      if (!dialog.open) dialog.showModal();
      (mode === "signup" ? fullName.input : loginEmail.input).focus();
    }
  };
}
