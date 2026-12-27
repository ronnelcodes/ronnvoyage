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
 const welcome=autoReply(env,{db:env.TRAVEL_DB,table:"travel_requests",to:email,first:firstName(name),address:"travel@ronnvoyage.com",who:"Ronnel",brand:"Ronn Voyage",site:"https://www.ronnvoyage.com/",subject:"I’ve got your trip request",dark:"#0A1E3F",accent:"#FF5A5F",ink:"#0A1E3F",pale:"#F0F4F7",sign:"Ronnel Jones, Ronn Voyage",
   lines:["Thank you for telling me about your trip. I have your request, and I’ll read it myself.","Next, I’ll write to you so we can talk through your plans. Nothing is booked, and nothing is owed, until you decide.","If something changes or you forgot a detail, just reply to this email."],
   rows:[["Trip",readableTypes[tripType]],["Leaving",niceDate(departure)],["Returning",niceDate(returnDate)],["Travelers",travelers],["Budget",readableBudgets[budget]]]});
 const both=Promise.all([task,welcome]);
 if(context?.waitUntil) context.waitUntil(both); else await both;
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
// Automatic "I got your message" email to the person who filled in a form.
// It never repeats anything they typed except a plain first name and choices from fixed lists,
// so the form cannot be used to send someone else's words. At most one goes to an address per hour.
// Uses the same Cloudflare settings as the notification email. Set AUTO_REPLY to off to stop it.
const replyEsc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const firstName = name => { const n = String(name || '').trim().split(/\s+/)[0] || ''; return /^[\p{L}\p{M}'’-]{1,30}$/u.test(n) ? n : ''; };
const niceDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) ? new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', {timeZone:'UTC',weekday:'long',month:'long',day:'numeric',year:'numeric'}) : '';
const niceTime = s => { const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(s || ''); return m ? ((+m[1] % 12) || 12) + ':' + m[2] + (+m[1] < 12 ? ' AM' : ' PM') : ''; };
async function autoReply(env, m) {
  if (String(env.AUTO_REPLY || '').toLowerCase() === 'off' || !env.TURNSTILE_SECRET_KEY || !env.CF_ACCOUNT_ID || !env.CF_EMAIL_API_TOKEN || !env.EMAIL_FROM) return 'off';
  try {
    // m.table is a fixed name from our own code, never user input.
    const recent = await m.db.prepare(`SELECT COUNT(*) AS n FROM ${m.table} WHERE lower(email)=? AND created_at>?`).bind(m.to.toLowerCase(), new Date(Date.now() - 3600e3).toISOString()).first();
    if (recent.n > 1) return 'skipped';
    // Send from the public address when its domain is the one set up for sending. Otherwise send from EMAIL_FROM and point replies at the public address.
    const configured = /<([^>]+)>/.exec(env.EMAIL_FROM)?.[1] || env.EMAIL_FROM.trim(), domain = a => a.split('@')[1]?.toLowerCase();
    const address = m.address && domain(m.address) === domain(configured) ? m.address : configured;
    const hello = m.first ? `Hi ${m.first},` : 'Hello,', rows = (m.rows || []).filter(r => r[1]);
    const foot = m.address ? 'This is an automatic reply so you know your message arrived. Reply to it to reach ' + m.who + '.' : 'This is an automatic reply so you know your message arrived. Replies to it are not read, so please use the contact form on the website.';
    const ignore = 'If you did not send this, you can ignore it.';
    const text = [hello, '', ...m.lines.flatMap(l => [l, '']), ...rows.map(r => r[0] + ': ' + r[1]), ...(rows.length ? [''] : []), m.sign, m.site, '', foot + ' ' + ignore].join('\n');
    const html = `<!doctype html><html lang="en"><body style="margin:0;background:${m.pale};padding:24px 12px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:${m.ink}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff"><tr><td style="background:${m.dark};color:#ffffff;padding:20px 28px;font-size:20px;font-weight:bold">${replyEsc(m.brand)}</td></tr><tr><td style="height:5px;background:${m.accent};font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:28px"><p style="margin:0 0 16px">${replyEsc(hello)}</p>${m.lines.map(l => `<p style="margin:0 0 16px">${replyEsc(l)}</p>`).join('')}${rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px">${rows.map(r => `<tr><td style="padding:9px 12px 9px 0;border-top:1px solid #d9d9d9;width:120px;vertical-align:top">${replyEsc(r[0])}</td><td style="padding:9px 0;border-top:1px solid #d9d9d9;font-weight:bold;vertical-align:top">${replyEsc(r[1])}</td></tr>`).join('')}</table>` : ''}<p style="margin:0">${replyEsc(m.sign)}<br><a href="${m.site}" style="color:${m.ink}">${m.site.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></p></td></tr><tr><td style="padding:16px 28px 24px;border-top:1px solid #d9d9d9;font-size:13px">${replyEsc(foot)} ${ignore}</td></tr></table></td></tr></table></body></html>`;
    const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(env.CF_ACCOUNT_ID) + '/email/sending/send', {method:'POST',headers:{Authorization:'Bearer ' + env.CF_EMAIL_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({from:{address,name:m.brand},to:m.to,...(m.address ? {reply_to:m.address} : {}),subject:m.subject,text,html}),signal:AbortSignal.timeout(15000)});
    const status = r.ok ? 'sent' : 'failed ' + r.status + ' ' + JSON.stringify(((await r.json().catch(() => ({}))).errors || []).map(e => [e.code, e.message])).slice(0, 200);
    console.log('auto_reply', status); // Shown in the Cloudflare logs. Contains no customer details.
    return status;
  } catch { console.log('auto_reply', 'failed'); return 'failed'; }
}
export default {
 async fetch(request,env,context) {
   const path=new URL(request.url).pathname;
   if(path==="/api/form-config") return request.method==="GET" ? onRequestGet({env}) : reject("Method not allowed.",405);
   if(path==="/api/travel-inquiry") return request.method==="POST" ? onRequestPost({request,env,context}) : reject("Method not allowed.",405);
   if(path.startsWith("/api/")) return reject("Not found.",404);
   return env.ASSETS.fetch(request);
 }
};
