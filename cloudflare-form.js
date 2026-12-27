(() => {
const form = document.querySelector("#travel-form");
const button = document.querySelector("#form-submit");
const status = document.querySelector("#form-status");
let widget, token = "", busy = false, submitted = false, started = false, step = 0;
const steps = [...form.querySelectorAll("[data-step]")];
const next = document.querySelector("#next"), back = document.querySelector("#back"), progress = document.querySelector("#progress");
const setStatus = (message, type = "") => { status.textContent = message; status.className = "form-status " + type; };
const refreshButton = () => { button.disabled = !token || busy || submitted; };
const query = new URLSearchParams(location.search), type = query.get("type"), count = Number(query.get("travelers"));
if (Number.isInteger(count) && count >= 1 && count <= 100) form.elements.travelers.value = count;
if (["disney", "cruise", "las-vegas", "hawaii", "resort", "custom", "not-sure"].includes(type)) form.elements.tripType.value = type;
// One step at a time. Without JavaScript every step stays visible.
const show = (index, move = true) => {
 step = index;
 steps.forEach((el, i) => { el.hidden = i !== step; });
 const last = step === steps.length - 1;
 back.hidden = step === 0; next.hidden = last; button.hidden = !last;
 progress.hidden = false;
 document.querySelector("#progress-text").textContent = `Step ${step + 1} of ${steps.length}`;
 progress.querySelector("i").style.width = `${(step + 1) / steps.length * 100}%`;
 setStatus("");
 if (last && !started) { started = true; setStatus("Loading form security..."); init(); }
 if (move) { steps[step].querySelector("legend").focus({ preventScroll: true }); form.scrollIntoView({ block: "start" }); }
};
const valid = index => {
 const bad = [...steps[index].querySelectorAll("input,select,textarea")].find(el => !el.checkValidity());
 if (bad) { if (index !== step) show(index); bad.reportValidity(); return false; }
 const a = form.elements.departure.value, b = form.elements.returnDate.value;
 if (index === 1 && a && b && b < a) { setStatus("Your return date must be on or after your departure date.", "error"); return false; }
 return true;
};
next.addEventListener("click", () => { if (valid(step)) show(step + 1); });
back.addEventListener("click", () => show(step - 1));
form.addEventListener("keydown", event => { if (event.key === "Enter" && event.target.tagName === "INPUT" && step < steps.length - 1) { event.preventDefault(); next.click(); } });
async function init() {
 try {
   const response = await fetch("/api/form-config", { cache: "no-store" });
   if (!response.ok) throw new Error("Not configured");
   const {siteKey} = await response.json();
   if (!siteKey) throw new Error("Not configured");
   await new Promise((resolve, reject) => {
     const script = document.createElement("script");
     const timeout = setTimeout(() => reject(new Error("Turnstile load timed out")), 20000);
     window.rvTurnstileReady = () => { clearTimeout(timeout); resolve(); };
     script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=rvTurnstileReady&render=explicit";
     script.onerror = () => { clearTimeout(timeout); reject(new Error("Turnstile script failed to load")); };
     script.async = true;
     document.head.appendChild(script);
   });
   setStatus("Complete the security check to submit your request.");
   widget = window.turnstile.render("#turnstile-box", {
       sitekey: siteKey, action: "travel_inquiry", size: document.querySelector("#turnstile-box").clientWidth < 300 ? "compact" : "normal",
       callback: value => { token = value; if (!busy && !submitted) setStatus(""); refreshButton(); },
       "expired-callback": () => { token = ""; if (!submitted) setStatus("Please complete the security check again."); refreshButton(); },
       "error-callback": () => { token = ""; if (!submitted) setStatus("Security verification failed. Please refresh the page.", "error"); refreshButton(); }
   });
 } catch (error) {
   console.error("Ronn Voyage form initialization failed:", error.message);
   setStatus("The form is unavailable right now. Please contact Ronnel by email.", "error");
 }
}
form.addEventListener("submit", async event => {
 event.preventDefault();
 if (!token || busy || submitted || !steps.every((_, i) => valid(i))) return;
 const data = Object.fromEntries(new FormData(form));
 delete data["cf-turnstile-response"]; data.consent = form.elements.consent.checked; data.token = token;
 busy = true; refreshButton(); setStatus("Sending your request...");
 try {
   const response = await fetch("/api/travel-inquiry", { method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data) });
   const result = await response.json();
   if (!response.ok || !result.ok) throw new Error(result.message || "Could not send your request. Please try again.");
   submitted = true; form.reset(); steps.forEach(el => { el.hidden = true; }); progress.hidden = back.hidden = next.hidden = button.hidden = true; setStatus("Thank you! Your travel request has been received. Your reference is " + result.reference + ". I will be in touch to talk through your plans.", "success"); form.scrollIntoView({ block: "start" });
 } catch (error) { setStatus(error.message || "Could not send your request. Please try again.", "error"); }
 finally { busy = false; token = ""; if (!submitted && widget !== undefined) window.turnstile.reset(widget); refreshButton(); }
});
show(0, false);
})();
