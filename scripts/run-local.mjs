// Runs agent.ts locally with the same helpers the hosted runtime provides,
// against gen.pollinations.ai with POLLINATIONS_API_KEY, and saves the run.
// Usage: node scripts/run-local.mjs <run-name> "<video idea>"
import { mkdir, writeFile } from "node:fs/promises";
import agent from "../agent.ts";

const GEN = "https://gen.pollinations.ai";
const key = process.env.POLLINATIONS_API_KEY;
if (!key) throw new Error("POLLINATIONS_API_KEY is not set");
const [name, idea] = process.argv.slice(2);
if (!name || !idea) throw new Error('usage: node scripts/run-local.mjs <run-name> "<video idea>"');

const calls = [];
const auth = { Authorization: `Bearer ${key}` };
const pollinations = async (path, init = {}) => {
    const started = Date.now();
    const res = await fetch(`${GEN}${path}`, { ...init, headers: { ...init.headers, ...auth } });
    calls.push({ kind: "pollinations", path: path.split("?")[0], status: res.status, ms: Date.now() - started });
    return res;
};
let rpc = 0;
const mcp = async (server, tool, args) => {
    const started = Date.now();
    const res = await fetch(`${GEN}/mcp/${server}`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name: tool, arguments: args } }),
    });
    const text = await res.text();
    const json = text.startsWith("{") ? JSON.parse(text) : JSON.parse(text.split("\n").find((l) => l.startsWith("data: ")).slice(6));
    calls.push({ kind: "mcp", tool, status: res.status, ms: Date.now() - started, args });
    if (json.error) throw new Error(json.error.message);
    return json.result;
};
// Needs account:usage on the key; without it the cost is measured outside this script.
const balance = async () => { const r = await fetch(`${GEN}/account/balance`, { headers: auth }); return r.ok ? r.json() : {}; };

const before = await balance();
const started = Date.now();
const request = new Request("https://agent.local/v1/responses", { method: "POST", body: JSON.stringify({ input: idea, stream: false }) });
const response = await (await agent({ request, pollinations, mcp })).json();
const after = await balance();
const text = response.output?.[0]?.content?.[0]?.text ?? "";
const spent = (b, a) => Object.fromEntries(Object.keys(a.accountBalance ?? {}).map((k) => [k, Number(((b.accountBalance?.[k] ?? 0) - a.accountBalance[k]).toFixed(6))]));

const dir = `runs/${name}`;
await mkdir(dir, { recursive: true });
await writeFile(`${dir}/response.json`, `${JSON.stringify(response, null, 1)}\n`);
await writeFile(`${dir}/calls.json`, `${JSON.stringify(calls, null, 1)}\n`);
await writeFile(`${dir}/cost.json`, `${JSON.stringify({ seconds: Math.round((Date.now() - started) / 1000), spent: spent(before, after), before: before.accountBalance, after: after.accountBalance }, null, 1)}\n`);
console.log(text.split("<details>")[0]);
console.log(`status ${response.status} · ${calls.length} calls · ${Math.round((Date.now() - started) / 1000)} s · spent ${JSON.stringify(spent(before, after))}`);
