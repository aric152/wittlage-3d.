import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const decoded = decodeURIComponent(url.pathname);
    const requested = decoded.endsWith("/") ? decoded + "index.html" : decoded;
    const file = resolve(root, "." + requested);
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403);res.end("Forbidden");return;
    }
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Datei nicht gefunden");
  }
});
server.listen(8000, "127.0.0.1", () => {
  process.stdout.write("Wittlage läuft unter http://localhost:8000\n");
});

