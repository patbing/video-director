// Video Director: a hosted Pollinations code agent that turns a prompt into a
// finished MP4. It plans shots, generates stills and narration (quest credit),
// optionally animates stills into clips (paid credit), writes the FFmpeg code
// for each shot, renders it with the hosted ffmpeg MCP server, checks the
// result with probes and a vision model, and regenerates what fails.
//
// Runtime contract: https://github.com/pollinations/pollinations/blob/main/BUILD_YOUR_OWN_AGENT.md
// Limits that shape this file: 64 subrequests and 5 s CPU per call.

const PLANNER = "openai/gpt-6-luna"; // text + image input, quest credit
const IMAGE_MODEL = "tongyi-mai/z-image-turbo"; // quest credit
const VOICE_MODEL = "openai/tts-1"; // quest credit
const CLIP_MODEL = "alibaba/wan-2.2-fast"; // paid credit, 5 s image-to-video
const SHOTS = 4;
const FPS = 25;
const SIZE = { w: 1280, h: 720 };
const MAX_FIX_ROUNDS = 2;

type Shot = {
    id: number;
    visual: string; // image prompt
    narration: string; // spoken text, one or two sentences
    vf: string; // FFmpeg -vf written by the planner for this shot
    image?: string;
    voice?: string;
    clip?: string;
    video?: string;
    log: string[];
};

type Runtime = {
    request: Request;
    pollinations: (path: string, init?: RequestInit) => Promise<Response>;
    mcp: (server: string, tool: string, args: unknown) => Promise<any>;
};

const PLAN_PROMPT = `You direct short narrated videos. Return JSON only:
{"title": string, "style": string, "cast": string, "voice": "alloy"|"echo"|"fable"|"onyx"|"nova"|"shimmer",
 "shots": [{"visual": string, "narration": string, "vf": string}]}
Exactly ${SHOTS} shots. "style" is one shared look for every image (medium, palette, lighting).
"cast" describes each recurring character once (age, face, hair, clothing) so every shot draws the same people; write "none" if there are no people.
"visual" describes one 16:9 frame, no text or letters in the image.
"narration" is one or two spoken sentences, 6 to 12 seconds read aloud, telling one story across the shots.
"vf" is the FFmpeg -vf filter you write for that shot. Its input is the still image looped at ${FPS} fps,
and it must output ${SIZE.w}x${SIZE.h} yuv420p at ${FPS} fps with gentle camera motion, for example
"scale=2560:-2,zoompan=z='min(zoom+0.0012,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${SIZE.w}x${SIZE.h}:fps=${FPS},format=yuv420p".
Vary the motion between shots (push in, pull out, pan). Keep each vf under 600 characters.`;

const CHECK_PROMPT = `You check a rendered video against its plan. The image is a contact sheet:
one frame from each shot, left to right, top to bottom, in shot order.
Return JSON only: {"shots":[{"id": number, "ok": boolean, "problem": string, "fix": string, "note": string}]}
Set "ok": false only for a fault a viewer would call a mistake:
- the frame is blank, black or broken;
- it shows garbled text, letters or watermarks;
- the main subject of its "visual" is missing (a person, animal or object the shot is about);
- a character clearly differs from the cast or from the other shots (age, face, hair, clothing);
- the frame breaks the shared style (for example a photo among paintings).
Differences in pose, props, weather, background details or composition are fine: put them in "note" and keep "ok": true.
For a fault, "problem" names it and "fix" is a corrected image prompt for that shot.`;

export default async function agent(runtime: Runtime) {
    const body = (await runtime.request.json()) as Record<string, unknown>;
    const stream = body.stream === true;
    const prompt = userText(body);
    const clips = /(^|\s)--clips(\s|$)/.test(prompt);
    const topic = prompt.replace(/(^|\s)--clips(?=\s|$)/g, " ").trim();

    const run = (say: (text: string) => void) => direct(runtime, topic, clips, say);
    return stream ? streamResponse(run) : jsonResponse(run);
}

async function direct(rt: Runtime, topic: string, clips: boolean, say: (t: string) => void) {
    if (!topic) return say("Send a video idea, for example: a lighthouse keeper's night in four shots. Add --clips to animate the shots with a paid video model.");
    const report: Record<string, unknown> = { topic, clips, models: { PLANNER, IMAGE_MODEL, VOICE_MODEL, CLIP_MODEL } };

    say(`Planning ${SHOTS} shots…\n`);
    const plan = await chatJson(rt, PLAN_PROMPT, `Video idea: ${topic}`);
    const look = plan.cast && plan.cast !== "none" ? `${plan.style}. Characters: ${plan.cast}` : plan.style;
    const shots: Shot[] = plan.shots.slice(0, SHOTS).map((s: any, i: number) => ({ id: i + 1, visual: s.visual, narration: s.narration, vf: s.vf, log: [] }));
    report.plan = { title: plan.title, style: plan.style, cast: plan.cast, voice: plan.voice, shots: shots.map(({ id, visual, narration, vf }) => ({ id, visual, narration, vf })) };
    say(`"${plan.title}" — ${plan.style}\n`);

    say("Generating stills and narration…\n");
    await Promise.all(shots.map(async (shot) => {
        [shot.image, shot.voice] = await Promise.all([image(rt, `${look}. ${shot.visual}`), speech(rt, shot.narration, plan.voice)]);
    }));
    if (clips) {
        say("Animating stills with the clip model (paid credit)…\n");
        await Promise.all(shots.map(async (shot) => {
            try {
                shot.clip = await clip(rt, shot.visual, shot.image!);
            } catch (error) {
                shot.log.push(`clip failed, kept the still: ${message(error)}`);
            }
        }));
    }

    say("Rendering shots with FFmpeg…\n");
    await Promise.all(shots.map((shot) => renderShot(rt, shot)));
    let final = await concat(rt, shots);

    const checks: unknown[] = [];
    for (let round = 0; ; round++) {
        say(`Checking the cut (round ${round + 1})…\n`);
        const check = await inspect(rt, final, shots, look);
        checks.push(check);
        const failed = check.shots.filter((s: any) => !s.ok);
        if (!failed.length || round >= MAX_FIX_ROUNDS) break;
        say(`Fixing shot ${failed.map((s: any) => s.id).join(", ")}: ${failed.map((s: any) => s.problem).join("; ")}\n`);
        await Promise.all(failed.map(async (f: any) => {
            const shot = shots.find((s) => s.id === f.id)!;
            shot.log.push(`round ${round + 1}: ${f.problem} -> regenerated with: ${f.fix}`);
            shot.visual = f.fix;
            shot.image = await image(rt, `${look}. ${f.fix}`);
            shot.clip = undefined;
            if (clips) shot.clip = await clip(rt, f.fix, shot.image).catch(() => undefined);
            await renderShot(rt, shot);
        }));
        final = await concat(rt, shots);
    }

    report.shots = shots.map(({ id, image, voice, clip, video, vf, log }) => ({ id, image, voice, clip, video, vf, log }));
    report.checks = checks;
    report.video = final;
    say(`\nFinished video: [${plan.title}](${final})\n\n<details><summary>Run report</summary>\n\n\`\`\`json\n${JSON.stringify(report, null, 1)}\n\`\`\`\n</details>\n`);
}

// One shot: the planner's vf over the looped still (or the clip, frozen on its
// last frame), cut to the narration's length. An FFmpeg error goes back to the
// planner once; a second failure falls back to a plain push-in.
async function renderShot(rt: Runtime, shot: Shot) {
    const base = (vf: string) => shot.clip
        ? { sources: [shot.clip, shot.voice!], args: ["-i", "input0", "-i", "input1", "-vf", CLIP_VF, ...encode] }
        : { sources: [shot.image!, shot.voice!], args: ["-loop", "1", "-framerate", String(FPS), "-i", "input0", "-i", "input1", "-vf", vf, ...encode] };
    let vf = shot.vf;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            shot.video = await ffmpeg(rt, { ...base(vf), outputExtension: "mp4" });
            shot.vf = shot.clip ? CLIP_VF : vf;
            return;
        } catch (error) {
            shot.log.push(`render ${attempt + 1} failed: ${message(error).slice(0, 300)}`);
            vf = attempt === 0
                ? (await chatJson(rt, "Fix this FFmpeg -vf filter. Return JSON only: {\"vf\": string}. Same requirements as before: input is a looped still, output 1280x720 yuv420p at 25 fps.", `Filter: ${vf}\nError: ${message(error).slice(0, 1500)}`)).vf
                : `scale=2560:-2,zoompan=z='min(zoom+0.001,1.2)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${SIZE.w}x${SIZE.h}:fps=${FPS},format=yuv420p`;
        }
    }
    throw new Error(`Shot ${shot.id} could not be rendered: ${shot.log.at(-1)}`);
}

// A 5 s clip slowed to 8 s, then held on its last frame until the narration ends.
const CLIP_VF = `setpts=1.6*PTS,scale=${SIZE.w}:${SIZE.h}:force_original_aspect_ratio=increase,crop=${SIZE.w}:${SIZE.h},fps=${FPS},tpad=stop_mode=clone:stop_duration=30,format=yuv420p`;

const encode = ["-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-shortest"];

async function concat(rt: Runtime, shots: Shot[]) {
    const n = shots.length;
    const inputs = shots.flatMap((_, i) => ["-i", `input${i}`]);
    const graph = `${shots.map((_, i) => `[${i}:v][${i}:a]`).join("")}concat=n=${n}:v=1:a=1[v][a]`;
    return ffmpeg(rt, { sources: shots.map((s) => s.video!), args: [...inputs, "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-movflags", "+faststart"], outputExtension: "mp4" });
}

// Mechanical checks from ffprobe, then a vision check of one frame per shot.
async function inspect(rt: Runtime, final: string, shots: Shot[], style: string) {
    const probe = JSON.parse(textOf(await rt.mcp("ffmpeg", "probeMedia", { source: final })));
    const duration = Number(probe.format?.duration ?? 0);
    const hasAudio = (probe.streams ?? []).some((s: any) => s.codec_type === "audio");
    const sheet = await ffmpeg(rt, {
        sources: shots.map((s) => s.video!),
        args: [...shots.flatMap((_, i) => ["-ss", "1", "-i", `input${i}`]), "-filter_complex", `${shots.map((_, i) => `[${i}:v]scale=640:360,trim=end_frame=1[f${i}]`).join(";")};${shots.map((_, i) => `[f${i}]`).join("")}xstack=inputs=${shots.length}:layout=0_0|w0_0|0_h0|w0_h0[s]`, "-map", "[s]", "-frames:v", "1"],
        outputExtension: "png",
    });
    const vision = await chatJson(rt, CHECK_PROMPT, [
        { type: "text", text: JSON.stringify({ style, shots: shots.map(({ id, visual }) => ({ id, visual })) }) },
        { type: "image_url", image_url: { url: sheet } },
    ]);
    const mechanical = { duration, hasAudio, ok: hasAudio && duration > shots.length * 3 };
    const shotsChecked = shots.map((s) => {
        const v = vision.shots.find((x: any) => Number(x.id) === s.id) ?? { ok: true, problem: "", fix: s.visual };
        return { id: s.id, ok: Boolean(v.ok), problem: v.problem ?? "", fix: v.fix || s.visual, note: v.note ?? "" };
    });
    return { mechanical, sheet, shots: shotsChecked };
}

// --- Pollinations calls -----------------------------------------------------

async function chatJson(rt: Runtime, system: string, user: unknown) {
    const res = await rt.pollinations("/v1/chat/completions", post({ model: PLANNER, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }));
    const data = await ok(res).json();
    return JSON.parse(data.choices[0].message.content);
}

async function image(rt: Runtime, prompt: string) {
    const res = await rt.pollinations("/v1/images/generations", post({ model: IMAGE_MODEL, prompt, size: `${SIZE.w}x${SIZE.h}`, seed: newSeed(), response_format: "url" }));
    const url = (await ok(res).json()).data?.[0]?.url;
    if (!url) throw new Error("image generation returned no URL");
    return url as string;
}

async function speech(rt: Runtime, input: string, voice: string) {
    return enclosure(await rt.pollinations("/v1/audio/speech", post({ model: VOICE_MODEL, input, voice: voice || "alloy", response_format: "mp3" })));
}

async function clip(rt: Runtime, visual: string, start: string) {
    const query = new URLSearchParams({ model: CLIP_MODEL, image: start, duration: "5", aspectRatio: "16:9" });
    return enclosure(await rt.pollinations(`/video/${encodeURIComponent(`${visual}. Slow, steady camera motion.`)}?${query}`));
}

async function ffmpeg(rt: Runtime, args: { sources: string[]; args: string[]; outputExtension: string }) {
    const result = await rt.mcp("ffmpeg", "runFfmpeg", args);
    const link = (result?.content ?? []).find((c: any) => c.type === "resource_link")?.uri;
    if (result?.isError || !link) throw new Error(textOf(result) || "runFfmpeg returned no file");
    return link as string;
}

// A fresh seed per still, so a rerun or a fix makes a new take instead of a cached one
// (for images, seed -1 maps to a fixed seed).
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] % 2_000_000_000;

const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function ok(res: Response) {
    if (!res.ok) throw new Error(`${res.url || "request"} failed with HTTP ${res.status}`);
    return res;
}

async function enclosure(res: Response) {
    ok(res);
    const url = res.headers.get("Link")?.match(/^<([^>]+)>; rel="enclosure"$/)?.[1];
    await res.body?.cancel().catch(() => undefined);
    if (!url) throw new Error("generation returned no public file URL");
    return url;
}

const textOf = (result: any) => (result?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function userText(body: Record<string, unknown>) {
    const input = body.input ?? body.messages;
    if (typeof input === "string") return input;
    const last = Array.isArray(input) ? [...input].reverse().find((m: any) => m?.role === "user") : undefined;
    const content = (last as any)?.content;
    if (typeof content === "string") return content;
    return (content ?? []).map((p: any) => p.text ?? "").join(" ");
}

// --- Responses API output ----------------------------------------------------

function envelope() {
    const part = { type: "output_text", text: "", annotations: [] as unknown[] };
    const item = { id: `msg_${crypto.randomUUID()}`, type: "message", status: "in_progress", role: "assistant", content: [part] };
    const response = { id: `resp_${crypto.randomUUID()}`, object: "response", created_at: Math.floor(Date.now() / 1000), model: "video-director", status: "in_progress", error: null as unknown, output: [] as unknown[], usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0 } };
    return { part, item, response };
}

async function jsonResponse(run: (say: (t: string) => void) => Promise<void>) {
    const { part, item, response } = envelope();
    try {
        await run((t) => (part.text += t));
        response.status = "completed";
    } catch (error) {
        part.text += `\nFailed: ${message(error)}\n`;
        response.status = "failed";
        response.error = { code: "agent_error", message: message(error) };
    }
    item.status = "completed";
    response.output = [item];
    return Response.json(response);
}

function streamResponse(run: (say: (t: string) => void) => Promise<void>) {
    const { part, item, response } = envelope();
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
        async start(controller) {
            let sequence = 0;
            const emit = (type: string, fields: Record<string, unknown>) => controller.enqueue(encoder.encode(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sequence++, ...fields })}\n\n`));
            const at = { item_id: item.id, output_index: 0, content_index: 0 };
            emit("response.created", { response });
            emit("response.output_item.added", { output_index: 0, item: { ...item, content: [] } });
            emit("response.content_part.added", { ...at, part });
            const say = (delta: string) => {
                part.text += delta;
                emit("response.output_text.delta", { ...at, delta, logprobs: [] });
            };
            try {
                await run(say);
                response.status = "completed";
            } catch (error) {
                say(`\nFailed: ${message(error)}\n`);
                response.status = "failed";
            }
            item.status = "completed";
            response.output = [item];
            emit("response.output_text.done", { ...at, text: part.text, logprobs: [] });
            emit("response.content_part.done", { ...at, part });
            emit("response.output_item.done", { output_index: 0, item });
            emit("response.completed", { response });
            controller.close();
        },
    }), { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
}
