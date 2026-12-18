# Video Director

[![Made with pollinations.ai](badge-made-with.svg)](https://pollinations.ai)

A hosted [Pollinations](https://pollinations.ai) code agent that turns one prompt into a finished, narrated MP4 by writing code. It plans the shots, generates stills, narration and (optionally) video clips, writes the FFmpeg for every shot, renders it on the hosted `ffmpeg` MCP server, then looks at its own frames with a vision model and regenerates what is wrong.

Built for quest [#22497](https://github.com/pollinations/pollinations/issues/22497).

## How it works

```
prompt ─► plan (JSON: style, cast, 4 shots, narration, FFmpeg -vf per shot)
       ─► generate stills + narration          quest credit
       ─► --clips: animate stills into clips   paid credit, optional
       ─► render each shot with the planner's FFmpeg code
            └─ FFmpeg error → stderr back to the planner → rewritten filter
       ─► title card and subtitles drawn on the hosted visuals server (Vega-Lite text)
       ─► join with crossfades (xfade + acrossfade), lengths from probeMedia
       ─► check: ffprobe (shot lengths, total length, audio) + one frame per shot on a contact sheet,
                 judged by a vision model against the plan and the cast
       ─► fix: regenerate only the failing shots, re-render, re-check (≤ 2 rounds)
       ─► MP4 link + run report (plan, generated FFmpeg, checks, fixes)
```

| Step | Model or tool | Credit |
|---|---|---|
| Plan, write FFmpeg filters, vision check | `openai/gpt-6-luna` | quest |
| Stills | `tongyi-mai/z-image-turbo` | quest |
| Narration | `openai/tts-1` | quest |
| Clips (`--clips`) | `alibaba/wan-2.2-fast`, image-to-video, 5 s | paid |
| Render, crossfade, contact sheet, probe | hosted `ffmpeg` MCP (`runFfmpeg`, `probeMedia`) | quest |
| Title card and subtitles | hosted `visuals` MCP (`renderChart`, Vega-Lite text) | quest |

Everything is in [`agent.ts`](agent.ts). It uses only the runtime's `pollinations()` and `mcp()` helpers and stays inside the code-agent limits (64 subrequests, 5 s CPU per call).

## Use it

It is a hosted agent, not a web app: it runs on Pollinations and is called like any other model, from any Pollinations app or SDK where the user is signed in with Pollinations ("Bring your own pollen"), so each run is billed to whoever calls it. The agent never asks for, sees or stores a key; the runtime calls models and MCP servers with the caller's own permissions. Add `--clips` to animate the shots with a paid video model.

From a script, with your own Pollinations key:

```bash
curl https://gen.pollinations.ai/v1/responses \
  -H "Authorization: Bearer $POLLINATIONS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "community/patbing/video-director", "input": "A paper boat from a rainy gutter to the sea --clips", "stream": true}'
```

The answer streams progress lines, then the video link and a JSON run report.

As a skill bundle for a coding harness: `npx skills add patbing/video-director` installs [`skills/video-director/SKILL.md`](skills/video-director/SKILL.md), which drives the same steps with the polli CLI.

## Runs

See [`runs/`](runs). Each run folder has the full response (plan, generated FFmpeg filters, checks, fixes, media links), every API and MCP call with timing, and the cost.

![Contact sheet of The Kite in the Flood, one frame per shot with its subtitle](screenshot.png)

| Video | Path | Hosted run | Cost |
|---|---|---|---|
| [The Keeper's Last Night](https://media.pollinations.ai/c7fbc1a3-b36b-4e4e-a251-f8275133afca) | stills + narration (quest credit) | 110 s | quest credit only |
| [The Kite in the Flood](https://media.pollinations.ai/126c4f6d-563d-4f3e-b06b-a80992698627) | four generated clips (`--clips`, paid) | 146 s | $0.20 paid + quest credit |

Each video has a title card, subtitles, crossfades and narration. The self-checks and fixes are in [`runs/README.md`](runs/README.md): with the final code the check noticed a missing honey extractor and a granddaughter without her veil, regenerated those two shots and passed on the next round.

## Skills and credits

The polli skill and [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) are copied unchanged at pinned commits with their licences; `node scripts/vendor.mjs --verify` checks they are byte-identical to upstream. See [CREDITS.md](CREDITS.md).

## Develop

```bash
# Run agent.ts locally with the same helpers the hosted runtime gives it
POLLINATIONS_API_KEY=sk_... node scripts/run-local.mjs my-run "your idea"
# Call the deployed agent and record the streamed run
POLLINATIONS_API_KEY=sk_... node scripts/run-hosted.mjs my-run "your idea --clips"
```

MIT licence.
