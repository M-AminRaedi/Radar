import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./supabase-config.js";

export class SupabaseRequestError extends Error {
  constructor(message, { status, code, details, hint } = {}) {
    super(message);
    this.name = "SupabaseRequestError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.hint = hint;
  }
}

function normalizeProjectUrl(value) {
  const input = String(value ?? "").trim();
  if (!input) return "";

  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("نشانی پروژهٔ Supabase معتبر نیست.");
  }

  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if ((url.protocol !== "https:" && !localHttp) || url.username || url.password
    || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("URL باید نشانی ریشهٔ پروژهٔ Supabase باشد، نه صفحهٔ سایت یا لینک ورود.");
  }
  return url.origin;
}

export function createSupabaseClient({
  url,
  anonKey,
  fetchImpl = globalThis.fetch
} = {}) {
  const projectUrl = normalizeProjectUrl(url);
  const publicKey = String(anonKey ?? "").trim();
  const isConfigured = Boolean(projectUrl && publicKey);

  async function request(path, {
    method = "GET",
    body,
    accessToken,
    prefer,
    headers: extraHeaders = {}
  } = {}) {
    if (!isConfigured) {
      throw new Error("Supabase هنوز تنظیم نشده است؛ URL پروژه و کلید عمومی را در js/supabase-config.js وارد کنید.");
    }
    if (typeof fetchImpl !== "function") {
      throw new Error("Fetch is not available in this browser.");
    }
    if (typeof path !== "string" || !/^(?:\/)?(?:rest|auth)\/v1(?:\/|$)/.test(path)
      || path.split(/[/?#]/).includes("..")) {
      throw new Error("Supabase requests require a relative Supabase path.");
    }

    const endpoint = new URL(path.replace(/^\/+/, ""), `${projectUrl}/`);
    if (endpoint.origin !== projectUrl) {
      throw new Error("Supabase requests must stay on the configured project origin.");
    }

    const headers = {
      Accept: "application/json",
      ...extraHeaders,
      apikey: publicKey
    };
    delete headers.Authorization;
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    else if (publicKey.startsWith("eyJ")) headers.Authorization = `Bearer ${publicKey}`;
    const requestOptions = { method, headers };
    if (body !== undefined) {
      headers["Content-Type"] ??= "application/json";
      requestOptions.body = typeof body === "string" ? body : JSON.stringify(body);
    }
    if (prefer) headers.Prefer = prefer;

    const response = await fetchImpl(endpoint, requestOptions);
    const responseText = await response.text();
    let payload = null;
    if (responseText) {
      try {
        payload = JSON.parse(responseText);
      } catch {
        payload = responseText;
      }
    }

    if (!response.ok) {
      const message = typeof payload === "object" && payload
        ? payload.message || payload.msg || payload.error_description || payload.error
        : payload;
      throw new SupabaseRequestError(
        String(message || `Supabase request failed with HTTP ${response.status}.`),
        {
          status: response.status,
          code: payload?.code,
          details: payload?.details,
          hint: payload?.hint
        }
      );
    }

    return payload;
  }

  return { isConfigured, request };
}

export const supabase = createSupabaseClient({
  url: SUPABASE_URL,
  anonKey: SUPABASE_ANON_KEY
});
