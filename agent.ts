// Video Director: a hosted Pollinations code agent that turns a prompt into a
// finished MP4. It plans shots, generates stills and narration (quest credit),
// optionally animates stills into clips (paid credit), draws title and subtitle
// cards as PNGs, writes the FFmpeg code for each shot, renders it with the
// hosted ffmpeg MCP server, joins the shots with fades, checks the result with
// probes and a vision model, and fixes what fails (re-render or regenerate).
//
// Runtime contract: https://github.com/pollinations/pollinations/blob/main/BUILD_YOUR_OWN_AGENT.md
// Limits that shape this file: 64 subrequests and 5 s CPU per call.
//
// Outer request budget, worst case (--clips, 2 fix rounds, 2 shots fixed per
// round = MAX_FIX_SHOTS). Every rt.pollinations() or rt.mcp() call is 1:
//
// | Step                                                       | pollinations | mcp | total |
// |------------------------------------------------------------|--------------|-----|-------|
// | Plan (chatJson)                                            | 1            | 0   | 1     |
// | Stills (4)                                                 | 4            | 0   | 4     |
// | Narration (4)                                              | 4            | 0   | 4     |
// | Clips (4)                                                  | 4            | 0   | 4     |
// | Title + subtitle charts (1 + 4 renderChart)                | 0            | 5   | 5     |
// | Title card (one runFfmpeg)                                 | 0            | 1   | 1     |
// | Initial renders, 4 x (runFfmpeg + probeMedia)              | 0            | 8   | 8     |
// | Initial xfade assemble (runFfmpeg)                         | 0            | 1   | 1     |
// | Checks, 3 rounds x (probeMedia + contact sheet + vision)   | 3            | 6   | 9     |
// | Fixes, 2 rounds x 2 shots x (image + clip + render + probe)| 8            | 8   | 16    |
// | Re-assemble after each fix round (2 runFfmpeg)             | 0            | 2   | 2     |
// | Total                                                      | 24           | 31  | 55    |
//
// 55 <= 64, with 9 spare; MAX_FIX_SHOTS = 2 caps the fix cost above.

const PLANNER = "openai/gpt-6-luna"; // text + image input, quest credit
const IMAGE_MODEL = "tongyi-mai/z-image-turbo"; // quest credit
const VOICE_MODEL = "openai/tts-1"; // quest credit
const CLIP_MODEL = "alibaba/wan-2.2-fast"; // paid credit, 5 s image-to-video
const SHOTS = 4;
const FPS = 25;
const SIZE = { w: 1280, h: 720 };
const MAX_FIX_ROUNDS = 2;
const MAX_FIX_SHOTS = 2;
const XFADE_SECONDS = 0.6;
const TITLE_SECONDS = 2.5;
const MIN_SHOT_SECONDS = 3;
const MAX_SHOT_SECONDS = 20;
const SUBTITLE_LINE_CHARS = 56;
const TITLE_LINE_CHARS = 26;

type Shot = {
    id: number;
    visual: string; // image prompt
    narration: string; // spoken text, one or two sentences
    caption: string; // on-screen line, at most 80 characters
    vf: string; // FFmpeg -vf written by the planner for this shot
    image?: string;
    voice?: string;
    clip?: string;
    subtitle?: string; // transparent PNG with the caption
    video?: string;
    duration?: number; // measured seconds of the rendered shot
    log: string[];
};

type TitleCard = { video: string; duration: number };

type Runtime = {
    request: Request;
    pollinations: (path: string, init?: RequestInit) => Promise<Response>;
    mcp: (server: string, tool: string, args: unknown) => Promise<any>;
};

const PLAN_PROMPT = `You direct short narrated videos. Return JSON only:
{"title": string, "style": string, "cast": string, "voice": "alloy"|"echo"|"fable"|"onyx"|"nova"|"shimmer",
 "shots": [{"visual": string, "narration": string, "caption": string, "vf": string}]}
Exactly ${SHOTS} shots. "style" is one shared look for every image (medium, palette, lighting).
"cast" describes each recurring character once (age, face, hair, clothing) so every shot draws the same people; write "none" if there are no people.
"visual" describes one 16:9 frame, no text or letters in the image.
"narration" is one or two spoken sentences, 6 to 12 seconds read aloud, telling one story across the shots.
"caption" is the on-screen subtitle for that shot: the narration's key line in at most 80 characters.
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
    const shots: Shot[] = plan.shots.slice(0, SHOTS).map((s: any, i: number) => ({ id: i + 1, visual: s.visual, narration: s.narration, caption: s.caption || s.narration, vf: s.vf, log: [] }));
    report.plan = { title: plan.title, style: plan.style, cast: plan.cast, voice: plan.voice, shots: shots.map(({ id, visual, narration, caption, vf }) => ({ id, visual, narration, caption, vf })) };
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

    say("Drawing the title and subtitles…\n");
    const titlePng = await renderText(rt, twoLines(plan.title ?? "", TITLE_LINE_CHARS), 56, 180).catch((error) => {
        say(`Title card skipped: ${message(error).slice(0, 200)}\n`);
        return undefined;
    });
    await Promise.all(shots.map(async (shot) => {
        shot.subtitle = await renderText(rt, twoLines(shot.caption, SUBTITLE_LINE_CHARS), 30, 76).catch((error) => {
            shot.log.push(`subtitle skipped: ${message(error).slice(0, 200)}`);
            return undefined;
        });
    }));

    say("Rendering shots with FFmpeg…\n");
    await Promise.all(shots.map((shot) => renderShot(rt, shot)));
    let card: TitleCard | undefined;
    if (titlePng) {
        try {
            card = { video: await renderTitleCard(rt, titlePng), duration: TITLE_SECONDS };
        } catch (error) {
            say(`Title card render failed, continuing without it: ${message(error).slice(0, 200)}\n`);
        }
    }
    let final = await concat(rt, shots, card);

    const checks: unknown[] = [];
    for (let round = 0; ; round++) {
        say(`Checking the cut (round ${round + 1})…\n`);
        const check = await inspect(rt, final, shots, look, card?.duration ?? 0);
        checks.push(check);
        const failed = check.shots.filter((s: any) => !s.ok);
        if (!failed.length || round >= MAX_FIX_ROUNDS) break;
        const batch = failed.slice(0, MAX_FIX_SHOTS);
        say(`Fixing shot ${batch.map((s: any) => s.id).join(", ")}: ${batch.map((s: any) => s.problem).join("; ")}\n`);
        await Promise.all(batch.map(async (f: any) => {
            const shot = shots.find((s) => s.id === f.id)!;
            if (f.visualOk) {
                // Length-only failure (mechanical): re-render without paying for a new still.
                shot.log.push(`round ${round + 1}: ${f.problem} -> re-rendered without regenerating the still`);
            } else {
                shot.log.push(`round ${round + 1}: ${f.problem} -> regenerated with: ${f.fix}`);
                shot.visual = f.fix;
                shot.image = await image(rt, `${look}. ${f.fix}`);
                shot.clip = undefined;
                if (clips) shot.clip = await clip(rt, f.fix, shot.image).catch(() => undefined);
            }
            await renderShot(rt, shot);
        }));
        final = await concat(rt, shots, card);
    }

    report.titleCard = { image: titlePng, video: card?.video, duration: card?.duration ?? 0 };
    report.shots = shots.map(({ id, image, voice, clip, subtitle, video, duration, vf, log }) => ({ id, image, voice, clip, subtitle, video, duration, vf, log }));
    report.checks = checks;
    report.video = final;
    say(`\nFinished video: [${plan.title}](${final})\n\n<details><summary>Run report</summary>\n\n\`\`\`json\n${JSON.stringify(report, null, 1)}\n\`\`\`\n</details>\n`);
}

// One shot: the planner's vf over the looped still (or the clip, frozen on its
// last frame), cut to the narration's length. A subtitle PNG, when present, is
// a third input overlaid at the bottom with filter_complex. An FFmpeg error
// goes back to the planner once (rewriting only the vf part); a second failure
// falls back to a plain push-in.
async function renderShot(rt: Runtime, shot: Shot) {
    const base = (vf: string) => {
        const videoVf = shot.clip ? CLIP_VF : vf;
        if (shot.subtitle) {
            // renderChart draws at 2x on an opaque dark page: halve it and make the band 80% opaque.
            const graph = `[0:v]${videoVf}[b];[2:v]scale=iw/2:ih/2,format=rgba,colorchannelmixer=aa=0.8[s];[b][s]overlay=(W-w)/2:H-h-30[v]`;
            const lead = shot.clip ? ["-i", "input0"] : ["-loop", "1", "-framerate", String(FPS), "-i", "input0"];
            return {
                sources: [shot.clip ?? shot.image!, shot.voice!, shot.subtitle],
                args: [...lead, "-i", "input1", "-loop", "1", "-i", "input2", "-filter_complex", graph, ...encodeOverlay],
            };
        }
        return shot.clip
            ? { sources: [shot.clip, shot.voice!], args: ["-i", "input0", "-i", "input1", "-vf", CLIP_VF, ...encode] }
            : { sources: [shot.image!, shot.voice!], args: ["-loop", "1", "-framerate", String(FPS), "-i", "input0", "-i", "input1", "-vf", vf, ...encode] };
    };
    let vf = shot.vf;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            shot.video = await ffmpeg(rt, { ...base(vf), outputExtension: "mp4" });
            shot.vf = shot.clip ? CLIP_VF : vf;
            shot.duration = await probeDuration(rt, shot.video).catch((error) => {
                shot.log.push(`probe failed: ${message(error).slice(0, 200)}`);
                return 0;
            });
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

// All rendered parts share 44.1 kHz stereo audio so acrossfade accepts them.
const encoder = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2"];
const encode = ["-map", "0:v", "-map", "1:a", ...encoder, "-shortest"];
const encodeOverlay = ["-map", "[v]", "-map", "1:a", ...encoder, "-shortest"];

// 2.5 s black card with the title PNG centred and silent stereo audio.
async function renderTitleCard(rt: Runtime, titlePng: string) {
    return ffmpeg(rt, {
        sources: [titlePng],
        args: [
            "-f", "lavfi", "-i", `color=c=black:s=${SIZE.w}x${SIZE.h}:d=${TITLE_SECONDS}`,
            "-i", "input0",
            "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
            "-filter_complex", "[1:v]scale=iw/2:ih/2[t];[0:v][t]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]",
            "-map", "[v]", "-map", "2:a", "-t", String(TITLE_SECONDS),
            ...encoder,
        ],
        outputExtension: "mp4",
    });
}

// Join the title card (if any) and the shots with 0.6 s fade transitions. Each
// transition starts 0.6 s before the accumulated stream ends, so the final
// length is sum(durations) - 0.6 s * (parts - 1).
async function concat(rt: Runtime, shots: Shot[], card?: TitleCard) {
    const parts = [...(card ? [{ video: card.video, duration: card.duration }] : []), ...shots.map((s) => ({ video: s.video!, duration: Number(s.duration ?? 0) }))];
    if (parts.length === 1) {
        return ffmpeg(rt, { sources: [parts[0].video], args: ["-i", "input0", "-map", "0:v", "-map", "0:a", ...encoder], outputExtension: "mp4" });
    }
    const n = parts.length;
    const inputs = parts.flatMap((_, i) => ["-i", `input${i}`]);
    const graph: string[] = [];
    for (let i = 0; i < n; i++) {
        graph.push(`[${i}:v]fps=${FPS},scale=${SIZE.w}:${SIZE.h},format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[v${i}]`);
        graph.push(`[${i}:a]aresample=44100,asetpts=PTS-STARTPTS[a${i}]`);
    }
    let duration = parts[0].duration;
    let v = "v0";
    let a = "a0";
    for (let i = 1; i < n; i++) {
        const offset = Math.max(0, duration - XFADE_SECONDS).toFixed(3);
        graph.push(`[${v}][v${i}]xfade=transition=fade:duration=${XFADE_SECONDS}:offset=${offset}[vx${i}]`);
        graph.push(`[${a}][a${i}]acrossfade=d=${XFADE_SECONDS}[ax${i}]`);
        v = `vx${i}`;
        a = `ax${i}`;
        duration = duration + parts[i].duration - XFADE_SECONDS;
    }
    return ffmpeg(rt, { sources: parts.map((p) => p.video), args: [...inputs, "-filter_complex", graph.join(";"), "-map", `[${v}]`, "-map", `[${a}]`, ...encoder, "-movflags", "+faststart"], outputExtension: "mp4" });
}

// Mechanical checks from ffprobe (per-shot length, expected final length, audio
// stream), then a vision check of one frame per shot. Failed checks are merged
// per shot; visualOk tells the fix loop whether a still regeneration is needed.
async function inspect(rt: Runtime, final: string, shots: Shot[], style: string, titleSeconds = 0) {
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
    const shotMech = shots.map((s) => {
        const length = Number(s.duration ?? 0);
        const ok = length >= MIN_SHOT_SECONDS && length <= MAX_SHOT_SECONDS;
        return { id: s.id, duration: seconds(length), ok, problem: ok ? "" : `shot ${s.id} is ${length.toFixed(2)} s long (needs ${MIN_SHOT_SECONDS}-${MAX_SHOT_SECONDS} s)` };
    });
    const elements = shots.length + (titleSeconds > 0 ? 1 : 0);
    const overlap = Math.max(0, elements - 1) * XFADE_SECONDS;
    const expected = shots.reduce((sum, s) => sum + Number(s.duration ?? 0), 0) + titleSeconds - overlap;
    const drift = Math.abs(duration - expected);
    const lengthOk = drift <= 1;
    const mechanical = {
        duration: seconds(duration),
        hasAudio,
        expectedDuration: seconds(expected),
        drift: seconds(drift),
        lengthOk,
        ok: hasAudio && lengthOk && shotMech.every((s) => s.ok),
        problem: lengthOk ? "" : `final is ${duration.toFixed(2)} s, expected ${expected.toFixed(2)} s`,
        shots: shotMech,
    };
    const shotsChecked = shots.map((s) => {
        const mech = shotMech.find((m) => m.id === s.id)!;
        const v = vision.shots.find((x: any) => Number(x.id) === s.id) ?? { ok: true, problem: "", fix: s.visual };
        const visualOk = Boolean(v.ok);
        const problem = [mech.ok ? "" : mech.problem, visualOk ? "" : (v.problem ?? "")].filter(Boolean).join("; ");
        return { id: s.id, ok: mech.ok && visualOk, problem, fix: v.fix || s.visual, note: v.note ?? "", visualOk, duration: mech.duration };
    });
    return { mechanical, sheet, shots: shotsChecked };
}

const seconds = (n: number) => Number(n.toFixed(2));

// Wrap text onto at most two lines by words; a long remainder ends with an ellipsis.
function twoLines(text: string, maxChars: number) {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (clean.length <= maxChars) return clean;
    const words = clean.split(" ");
    const first: string[] = [];
    let i = 0;
    while (i < words.length) {
        const line = [...first, words[i]].join(" ");
        if (line.length > maxChars && first.length) break;
        first.push(words[i++]);
    }
    let second = words.slice(i).join(" ");
    if (second.length > maxChars) second = `${second.slice(0, maxChars - 1).trimEnd()}…`;
    if (!second) return clean.slice(0, maxChars - 1).trimEnd() + "…";
    return `${first.join(" ")}\n${second}`;
}

// Draw a text card with the hosted visuals MCP server (Vega-Lite, inline text →
// transparent PNG resource link), wrapped to two lines at most.
async function renderText(rt: Runtime, text: string, fontSize: number, height: number) {
    const spec = {
        width: 1000,
        height,
        background: "transparent",
        config: { view: { stroke: null } },
        data: { values: [{ t: text }] },
        // No stroke: at this size a black outline swallows the white letters.
        mark: { type: "text", fontSize, font: "Helvetica", fontWeight: "bold", color: "#ffffff", lineBreak: "\n" },
        encoding: { text: { field: "t" } },
    };
    return resourceLink(await rt.mcp("visuals", "renderChart", { spec }), "renderChart returned no file");
}

async function probeDuration(rt: Runtime, source: string) {
    const probe = JSON.parse(textOf(await rt.mcp("ffmpeg", "probeMedia", { source })));
    return Number(probe.format?.duration ?? 0);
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

function resourceLink(result: any, missing: string) {
    const link = (result?.content ?? []).find((c: any) => c.type === "resource_link")?.uri;
    if (result?.isError || !link) throw new Error(textOf(result) || missing);
    return link as string;
}

async function ffmpeg(rt: Runtime, args: { sources: string[]; args: string[]; outputExtension: string }) {
    return resourceLink(await rt.mcp("ffmpeg", "runFfmpeg", args), "runFfmpeg returned no file");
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
