(() => {
const form = document.querySelector("#travel-form");
const button = document.querySelector("#form-submit");
const status = document.querySelector("#form-status");
let widget, token = "", busy = false, submitted = false;
const setStatus = (message, type = "") => { status.textContent = message; status.className = "form-status " + type; };
const refreshButton = () => { button.disabled = !token || busy || submitted; };
const type = new URLSearchParams(location.search).get("type");
if (["disney", "cruise", "las-vegas", "hawaii", "resort", "custom", "not-sure"].includes(type)) form.elements.tripType.value = type;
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
 if (!token || busy || submitted || !form.reportValidity()) return;
 const departure = form.elements.departure.value, returnDate = form.elements.returnDate.value;
 if (departure && returnDate && returnDate < departure) { setStatus("Your return date must be on or after your departure date.", "error"); return; }
 const data = Object.fromEntries(new FormData(form));
 delete data["cf-turnstile-response"]; data.consent = form.elements.consent.checked; data.token = token;
 busy = true; refreshButton(); setStatus("Sending your request...");
 try {
   const response = await fetch("/api/travel-inquiry", { method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data) });
   const result = await response.json();
   if (!response.ok || !result.ok) throw new Error(result.message || "Could not send your request. Please try again.");
   submitted = true; form.reset(); setStatus("Thank you! Your travel request has been received. Your reference is " + result.reference + ".", "success"); button.textContent = "Request received";
 } catch (error) { setStatus(error.message || "Could not send your request. Please try again.", "error"); }
 finally { busy = false; token = ""; if (!submitted && widget !== undefined) window.turnstile.reset(widget); refreshButton(); }
});
init();
})();
