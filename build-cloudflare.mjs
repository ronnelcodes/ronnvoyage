import { cp, mkdir, rm } from "node:fs/promises";
const publicPaths = ["index.html","about","contact","cruises","destinations","disney","faq","inspiration","las-vegas","newsletter","newsletter.js","why-use-an-advisor","images","fonts","favicon.png","robots.txt","sitemap.xml","script.js","styles.css","_headers","_redirects","_routes.json","404.html"];
await rm("dist", { recursive:true, force:true });
await mkdir("dist");
for (const path of publicPaths) await cp(path, `dist/${path}`, { recursive:true });
await mkdir("dist/plan");
for (const [src,dest] of [["cloudflare-form.html","plan/index.html"],["cloudflare-form.css","plan/form.css"],["cloudflare-form.js","plan/form.js"],["cloudflare-api.js","_worker.js"]]) await cp(src,`dist/${dest}`);
console.log("Ronn Voyage static assets ready.");
