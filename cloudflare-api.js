const types = new Set(["disney","cruise","las-vegas","hawaii","resort","custom","not-sure"]);
const budgets = new Set(["under-1500","1500-3000","3000-5000","5000-10000","10000-plus","not-sure"]);
const reply = (status, data) => Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const reject = (message, status=400) => reply(status,{ok:false,message});
function clean(value, max) {
 if (value === undefined || value === null) return "";
 if (typeof value !== "string" || value.length > max) throw new Error("Invalid field");
 return value.trim();
}
function date(value) {
 const s = clean(value,10);
 if (!s) return null;
 if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error("Invalid date");
 const parsed = new Date(s+"T00:00:00Z");
 if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0,10)!==s) throw new Error("Invalid date");
 return s;
}
export async function onRequestPost({request,env,context}) {
 if (!env.TRAVEL_DB || !env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return reject("The form is temporarily unavailable. Please contact Ronnel by email.",503);
 const url = new URL(request.url);
 const origin = request.headers.get("Origin");
 if (origin && origin !== url.origin) return reject("Invalid request origin.",403);
 if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return reject("Unsupported request.",415);
 let input;
 try {
   if (Number(request.headers.get("Content-Length") || 0)>16384) return reject("Request is too large.",413);
   const reader = request.body?.getReader();
   if (!reader) return reject("Missing request body.");
   const chunks=[]; let size=0;
   while (true) {
     const {done,value}=await reader.read(); if(done) break;
     size+=value.byteLength;
     if(size>16384){await reader.cancel();return reject("Request is too large.",413);}
     chunks.push(value);
   }
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   input=JSON.parse(new TextDecoder().decode(bytes));
 } catch {return reject("Invalid request.");}
 if (!input || typeof input!=="object" || Array.isArray(input)) return reject("Invalid request.");
 let name,email,phone,tripType,destination,departure,returnDate,travelers,budget,details,token;
 try {
   name=clean(input.name,120); email=clean(input.email,254).toLowerCase(); phone=clean(input.phone,40);
   tripType=clean(input.tripType,30);destination=clean(input.destination,180);departure=date(input.departure);returnDate=date(input.returnDate);
   travelers=Number(input.travelers);budget=clean(input.budget,30);details=clean(input.details,2000);token=clean(input.token,2048);
   if(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!types.has(tripType)||!budgets.has(budget)||!Number.isInteger(travelers)||travelers<1||travelers>100||input.consent!==true||!token) throw new Error("Required field");
   if(departure&&returnDate&&returnDate<departure) return reject("Your return date must be on or after your departure date.");
 } catch {return reject("Please check the required fields and try again.");}
 try {
   const body = new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token});
   const ip=request.headers.get("CF-Connecting-IP");if(ip)body.set("remoteip",ip);
   const verification=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,signal:AbortSignal.timeout(10000)});
   if(!verification.ok) return reject("Security verification is temporarily unavailable. Please try again.",503);
   const check=await verification.json();
   if(check.success!==true||check.action!=="travel_inquiry"||check.hostname!==url.hostname) return reject("Security verification failed. Please try again.",403);
 } catch {return reject("Security verification is temporarily unavailable. Please try again.",503);}
 const id=crypto.randomUUID();
 try {
   const result=await env.TRAVEL_DB.prepare("INSERT INTO travel_requests (id,created_at,name,email,phone,trip_type,destination,departure,return_date,travelers,budget,details,consent) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
   .bind(id,new Date().toISOString(),name,email,phone||null,tripType,destination||null,departure,returnDate,travelers,budget,details||null,1).run();
   if(!result.success) throw new Error("Write failed");
 } catch {return reject("Your request could not be saved. Please try again or contact Ronnel by email.",503);}
 const submission={id,name,email,phone,tripType,destination,departure,returnDate,travelers,budget,details};
 const task=sendNotification(env,submission);
 if(context?.waitUntil) context.waitUntil(task); else await task;
 return reply(201,{ok:true,reference:id});
}
export function onRequestGet({env}) {
 const ready = env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY && env.TRAVEL_DB;
 return Response.json(ready ? {siteKey: env.TURNSTILE_SITE_KEY} : {message:"Form unavailable."}, {
   status: ready ? 200 : 503, headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}
 });
}
const readableTypes = {"disney":"Disney vacation","cruise":"Cruise","las-vegas":"Las Vegas","hawaii":"Hawaii","resort":"Resort or all-inclusive","custom":"Other/custom","not-sure":"Not sure yet"};
const readableBudgets = {"under-1500":"Under $1,500","1500-3000":"$1,500 to $3,000","3000-5000":"$3,000 to $5,000","5000-10000":"$5,000 to $10,000","10000-plus":"$10,000+","not-sure":"Not sure yet"};
async function sendNotification(env,s) {
 const configured=env.CF_ACCOUNT_ID && env.CF_EMAIL_API_TOKEN && env.NOTIFY_EMAIL && env.EMAIL_FROM;
 if(!configured) return; // Stored record remains not_configured. No recipient is assumed.
 let status="failed";
 try {
   const message=[
     "A new Ronn Voyage travel request has been submitted.",
     "Reference: "+s.id,
     "Name: "+s.name,
     "Email: "+s.email,
     "Phone: "+(s.phone||"Not provided"),
     "Vacation type: "+readableTypes[s.tripType],
     "Destination: "+(s.destination||"Not provided"),
     "Departure: "+(s.departure||"Not provided"),
     "Return: "+(s.returnDate||"Not provided"),
     "Travelers: "+s.travelers,
     "Estimated budget: "+readableBudgets[s.budget],
     "Additional details: "+(s.details||"Not provided"),
     "Contact consent: Yes",
     "This request is also saved in the private Ronn Voyage D1 database."
   ].join("\n");
   const response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+encodeURIComponent(env.CF_ACCOUNT_ID)+"/email/sending/send",{
    method:"POST",headers:{"Authorization":"Bearer "+env.CF_EMAIL_API_TOKEN,"Content-Type":"application/json"},
    body:JSON.stringify({from:env.EMAIL_FROM,to:[env.NOTIFY_EMAIL],subject:"Ronn Voyage: New travel request",text:message}),
    signal:AbortSignal.timeout(15000)
   });
   if(response.ok && (await response.json()).success===true) status="accepted";
 } catch { /* Preserve request in D1 even when delivery fails. */ }
 try { await env.TRAVEL_DB.prepare("UPDATE travel_requests SET email_status = ?, email_sent_at = ? WHERE id = ?").bind(status,status==="accepted"?new Date().toISOString():null,s.id).run(); } catch { /* Do not log customer data. */ }
}
// Newsletter signups. D1 keeps the record of consent. Resend holds the list that JonesyCo Mail sends to.
const NEWS_CONSENT="By signing up, you agree to receive marketing emails from Ronn Voyage about once a month. You can unsubscribe any time.";
export async function onNewsletterPost({request,env,context}) {
 if (!env.TRAVEL_DB || !env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return reject("Signup is temporarily unavailable. Please try again later.",503);
 const url=new URL(request.url), origin=request.headers.get("Origin");
 if (origin && origin!==url.origin) return reject("Invalid request origin.",403);
 if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return reject("Unsupported request.",415);
 let email,firstName,source,token;
 try {
   const raw=await request.text();
   if (raw.length>8192) return reject("Request is too large.",413);
   const input=JSON.parse(raw);
   email=clean(input.email,254).toLowerCase(); firstName=clean(input.firstName,60); token=clean(input.token,2048);
   source=input.source==="home"?"home":"newsletter";
 } catch {return reject("Please check your details and try again.");}
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reject("Enter a valid email address.");
 if (!token) return reject("Please complete the security check.");
 try {
   const body=new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token});
   const ip=request.headers.get("CF-Connecting-IP"); if(ip) body.set("remoteip",ip);
   const verification=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body,signal:AbortSignal.timeout(10000)});
   const check=await verification.json();
   if (check.success!==true||check.action!=="newsletter"||check.hostname!==url.hostname) return reject("Security verification failed. Please try again.",403);
 } catch {return reject("Security verification is temporarily unavailable. Please try again.",503);}
 let isNew=false;
 try {
   const saved=await env.TRAVEL_DB.prepare("INSERT INTO newsletter_subscribers (email,first_name,created_at,source,consent_text) VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING")
   .bind(email,firstName||null,new Date().toISOString(),source,NEWS_CONSENT).run();
   isNew=saved.meta?.changes===1;
 } catch {return reject("Your signup could not be saved. Please try again.",503);}
 const task=addToResend(env,email,firstName).then(()=>isNew?sendWelcome(env,email,firstName):undefined);
 if (context?.waitUntil) context.waitUntil(task); else await task;
 return reply(201,{ok:true}); // Same answer for new and existing addresses, so the form never reveals who is on the list.
}
async function addToResend(env,email,firstName) {
 if (!env.RESEND_API_KEY || !env.RESEND_SEGMENT_ID) return; // Row stays "pending" until the list is connected.
 let status="failed";
 const call=(path,data)=>fetch("https://api.resend.com"+path,{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},...(data&&{body:JSON.stringify(data)}),signal:AbortSignal.timeout(15000)});
 try {
   const created=await call("/contacts",{email,...(firstName&&{first_name:firstName}),segments:[{id:env.RESEND_SEGMENT_ID}]});
   // An address already in Resend may be refused above, so add the existing contact to the segment instead.
   // This never changes the contact's unsubscribed setting.
   const ok=created.ok||(await call("/contacts/"+encodeURIComponent(email)+"/segments/"+encodeURIComponent(env.RESEND_SEGMENT_ID))).ok;
   if (ok) status="added";
 } catch { /* The signup is already saved in D1. */ }
 try { await env.TRAVEL_DB.prepare("UPDATE newsletter_subscribers SET resend_status = ? WHERE email = ?").bind(status,email).run(); } catch { /* Do not log customer data. */ }
}
// One confirmation per address, sent only the first time it is saved, so the form can't be used to flood someone's inbox.
const escapeHtml=s=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function welcomeEmail(firstName) {
 // Names with a link or address in them are left out, so nobody can put their own message in this email.
 const name=/^[\p{L}\p{M}' .\u2019-]{1,60}$/u.test(firstName)&&!/\.\S/.test(firstName)?firstName:"";
 const hello=name?"Hi "+name+",":"Hi,";
 const lines=[
   "Thanks for signing up for The Ronn Voyage Dispatch. You’re on the list, and there’s nothing else you need to do.",
   "About once a month, I’ll send you a trip worth considering, Disney dates to know, a place I’ve been, and Before You Book, my monthly travel tip.",
   "Have a question, or didn’t sign up for this? Reply to this email and I’ll take care of it."
 ];
 const p='<p style="margin:0 0 18px">', html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#F0F4F7;font-family:Verdana,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff"><tr><td align="center" style="padding:24px 24px 8px"><img src="https://www.ronnvoyage.com/images/email/ronn-voyage-logo.png" width="200" height="100" alt="Ronn Voyage" style="display:block"></td></tr><tr><td style="padding:16px 32px 32px;color:#0A1E3F;font-size:16px;line-height:1.6"><h1 style="margin:0 0 18px;font-size:28px;line-height:1.2">You’re on the list</h1>'+p+escapeHtml(hello)+"</p>"+lines.map(l=>p+l+"</p>").join("")+'<p style="margin:0">Ronnel Jones<br>Ronn Voyage</p></td></tr><tr><td align="center" style="padding:18px 24px;background:#F0F4F7;color:#40566A;font-size:12px;line-height:1.5">Ronnel Jones is an independent travel advisor affiliated with Main Street Travel.</td></tr></table></td></tr></table></body></html>';
 return {subject:"You’re on the list for The Ronn Voyage Dispatch",html,text:[hello,...lines,"Ronnel Jones\nRonn Voyage"].join("\n\n")};
}
async function sendWelcome(env,email,firstName) {
 if (!env.RESEND_API_KEY) return;
 try {
   const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json"},
    body:JSON.stringify({from:"Ronnel at Ronn Voyage <hello@mail.ronnvoyage.com>",to:[email],reply_to:"travel@ronnvoyage.com",...welcomeEmail(firstName)}),signal:AbortSignal.timeout(15000)});
   if (!response.ok) console.error("Newsletter confirmation not sent: "+response.status); // No customer data in the log.
 } catch { console.error("Newsletter confirmation not sent."); }
}
export default {
 async fetch(request,env,context) {
   const path=new URL(request.url).pathname;
   if(path==="/api/form-config") return request.method==="GET" ? onRequestGet({env}) : reject("Method not allowed.",405);
   if(path==="/api/travel-inquiry") return request.method==="POST" ? onRequestPost({request,env,context}) : reject("Method not allowed.",405);
   if(path==="/api/newsletter") return request.method==="POST" ? onNewsletterPost({request,env,context}) : reject("Method not allowed.",405);
   if(path.startsWith("/api/")) return reject("Not found.",404);
   return env.ASSETS.fetch(request);
 }
};
