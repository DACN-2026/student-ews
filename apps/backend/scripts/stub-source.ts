// Local stand-in for the School source, serving data fetched earlier. Listens on loopback only.
// STUB_SOURCE_FILE=<gzip of fetched data> [STUB_SOURCE_PORT=3299] [STUB_SOURCE_DELAY_MS=0]
import fs from "node:fs";
import http from "node:http";
import zlib from "node:zlib";
import { SOURCE_ENDPOINTS, type SourceEndpoint } from "../lib/sync/source-client";
import type { SourceData } from "../lib/sync/source-fetch";
import { stubCall } from "../lib/sync/source-stub";

const file = process.env.STUB_SOURCE_FILE;
if (!file) throw new Error("STUB_SOURCE_FILE is not set");
const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8")) as SourceData;
const call = stubCall(data);
const port = Number(process.env.STUB_SOURCE_PORT || 3299);
const delay = Number(process.env.STUB_SOURCE_DELAY_MS || 0);

http.createServer((request, response) => {
  const endpoint = request.url?.split("/").pop() as SourceEndpoint;
  let text = "";
  request.on("data", chunk => { text += chunk; });
  request.on("end", async () => {
    const reply = (status: number, payload: unknown) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(payload)); };
    if (request.method !== "POST" || !SOURCE_ENDPOINTS.includes(endpoint)) return reply(404, { status: 404, ok: false });
    try {
      const body = await call(endpoint, JSON.parse(text || "{}"));
      setTimeout(() => reply(200, { status: 200, ok: true, body }), delay);
    } catch {
      reply(400, { status: 400, ok: false });
    }
  });
}).listen(port, "127.0.0.1", () => console.log(`Stub source on http://127.0.0.1:${port}/api/v1`));
