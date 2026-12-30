import { mkdir, copyFile, writeFile } from "node:fs/promises";

const apiBase = new URL(process.env.PUBLIC_API_BASE_URL ?? "");
if (apiBase.protocol !== "https:" || apiBase.username || apiBase.password ||
    apiBase.pathname !== "/" || apiBase.search || apiBase.hash) {
  throw new Error("Set PUBLIC_API_BASE_URL to the Railway backend HTTPS origin.");
}
await mkdir("dist", { recursive: true });
for (const file of ["index.html", "styles.css", "app.js"]) {
  await copyFile(file, "dist/" + file);
}
await writeFile("dist/config.json", JSON.stringify({ apiBase: apiBase.origin }));
