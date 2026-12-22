import { cp, mkdir, rm, readFile, writeFile } from "node:fs/promises";
const publicPaths = ["index.html","about","contact","cruises","destinations","disney","faq","inspiration","las-vegas","why-use-an-advisor","images","favicon.png","robots.txt","script.js","styles.css","_headers","_redirects","_routes.json","404.html"];
const pages = ["index.html",...["about","contact","cruises","destinations","disney","faq","inspiration","las-vegas","why-use-an-advisor"].map(dir=>dir+"/index.html")];
const types = {"disney/index.html":"disney","cruises/index.html":"cruise","las-vegas/index.html":"las-vegas"};
await rm("dist", { recursive:true, force:true });
await mkdir("dist");
for (const path of publicPaths) await cp(path, `dist/${path}`, { recursive:true });
let links = 0;
for (const path of pages) {
 const html = await readFile(path,"utf8");
 const out = html.replace(/href="https:\/\/secure\.foratravel\.com\/intake\/52qqDbVKVG" target="_blank" rel="noopener noreferrer"/g,()=>{
   links++;
   return `href="/plan/${types[path] ? "?type="+types[path] : ""}"`;
 }).replaceAll("begin your secure Ronn Voyage travel inquiry through Fora.","begin your travel inquiry directly with Ronn Voyage.")
 .replaceAll("through the secure Fora intake form.","through the Ronn Voyage travel form.");
 if(out.includes("secure.foratravel.com/intake")) throw new Error("Unconverted Fora intake link in "+path);
 await writeFile("dist/"+path,out);
}
await mkdir("dist/plan");
for (const [src,dest] of [["cloudflare-form.html","plan/index.html"],["cloudflare-form.css","plan/form.css"],["cloudflare-form.js","plan/form.js"],["cloudflare-api.js","_worker.js"]]) await cp(src,`dist/${dest}`);
console.log("Ronn Voyage static assets ready. Replaced "+links+" travel form links.");
