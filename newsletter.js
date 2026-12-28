// Newsletter signup. The security check loads only when someone starts filling in the form.
document.querySelectorAll(".news-form").forEach(form => {
 const button = form.querySelector("button"), status = form.querySelector(".news-status"), box = form.querySelector(".news-check");
 let ready, widget, token = "", busy = false;
 const say = (message, error = false) => { status.textContent = message; status.classList.toggle("error", error); };
 const load = () => ready ||= (async () => {
  const response = await fetch("/api/form-config", { cache: "no-store" });
  const { siteKey } = response.ok ? await response.json() : {};
  if (!siteKey) throw new Error("Not configured");
  await new Promise((resolve, reject) => {
   const script = document.createElement("script"), timer = setTimeout(() => reject(new Error("Timed out")), 20000);
   window.rvNewsReady = () => { clearTimeout(timer); resolve(); };
   script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=rvNewsReady&render=explicit";
   script.onerror = () => { clearTimeout(timer); reject(new Error("Blocked")); };
   document.head.append(script);
  });
  widget = window.turnstile.render(box, {
   sitekey: siteKey, action: "newsletter", size: form.clientWidth < 340 ? "compact" : "normal",
   callback: value => { token = value; if (!busy) say(""); },
   "expired-callback": () => { token = ""; },
   "error-callback": () => { token = ""; say("The security check failed. Please refresh the page.", true); }
  });
 })().catch(() => { ready = undefined; say("Signup is unavailable right now. Please try again later.", true); });
 form.addEventListener("focusin", load, { once: true });
 form.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy) return;
  const email = form.elements.email;
  if (!email.value.trim() || !email.checkValidity()) { say("Enter a valid email address.", true); email.focus(); return; }
  await load();
  if (widget === undefined) return;
  if (!token) { say("Please complete the security check, then send."); return; }
  busy = true; button.disabled = true; say("Signing you up...");
  try {
   const response = await fetch("/api/newsletter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.value, firstName: form.elements.firstName.value, source: form.dataset.source, token }) });
   const result = await response.json().catch(() => ({}));
   if (!response.ok || !result.ok) throw new Error(result.message || "That didn’t go through. Please try again.");
   const done = document.createElement("div"), title = document.createElement("h2"), text = document.createElement("p");
   done.className = "news-form news-done"; title.tabIndex = -1;
   title.textContent = "You’re on the list."; text.textContent = "If this is your first time signing up, a confirmation email is on its way. If you don’t see it, check your spam folder.";
   done.append(title, text); form.replaceWith(done); title.focus();
  } catch (error) {
   say(error.message, true); token = ""; window.turnstile.reset(widget); busy = false; button.disabled = false;
  }
 });
});
