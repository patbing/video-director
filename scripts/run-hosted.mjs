// Calls the deployed agent on gen.pollinations.ai and saves the streamed run.
// Usage: node scripts/run-hosted.mjs <run-name> "<video idea>"
import { mkdir, writeFile } from "node:fs/promises";

const MODEL = "community/patbing/video-director";
const key = process.env.POLLINATIONS_API_KEY;
if (!key) throw new Error("POLLINATIONS_API_KEY is not set");
const [name, idea] = process.argv.slice(2);
if (!name || !idea) throw new Error('usage: node scripts/run-hosted.mjs <run-name> "<video idea>"');

const started = Date.now();
const res = await fetch("https://gen.pollinations.ai/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, input: idea, stream: true, store: false }),
});
const timeline = [];
let text = "";
let final;
const decoder = new TextDecoder();
let buffer = "";
for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const data = block.split("\n").find((l) => l.startsWith("data: "))?.slice(6);
        if (!data || data === "[DONE]") continue;
        const event = JSON.parse(data);
        const seconds = Math.round((Date.now() - started) / 100) / 10;
        if (event.type === "response.output_text.delta") {
            text += event.delta;
            if (!event.delta.startsWith("\nFinished") && event.delta.length < 300) timeline.push({ seconds, text: event.delta.trim() });
        } else if (event.type === "response.completed" || event.type === "response.failed") {
            final = event.response;
        }
    }
}
const dir = `runs/${name}`;
await mkdir(dir, { recursive: true });
const meta = { model: MODEL, request: { input: idea, stream: true }, httpStatus: res.status, seconds: Math.round((Date.now() - started) / 1000), status: final?.status, usage: final?.usage };
await writeFile(`${dir}/hosted.json`, `${JSON.stringify({ ...meta, timeline }, null, 1)}\n`);
await writeFile(`${dir}/hosted-output.md`, text);
console.log(text.split("<details>")[0]);
console.log(JSON.stringify(meta));
