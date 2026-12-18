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
       ─► concat the shots
       ─► check: ffprobe (duration, audio) + one frame per shot on a contact sheet,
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
| Render, join, contact sheet, probe | hosted `ffmpeg` MCP (`runFfmpeg`, `probeMedia`) | quest |

Everything is in [`agent.ts`](agent.ts). It uses only the runtime's `pollinations()` and `mcp()` helpers and stays inside the code-agent limits (64 subrequests, 5 s CPU per call).

## Use it

Call it like any text model. Add `--clips` to animate the shots with a paid video model.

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

![Contact sheet of The Kite in the Flood, one frame per shot](screenshot.png)

| Video | Path | Hosted run | Cost |
|---|---|---|---|
| [The Last Turning](https://media.pollinations.ai/3c6796c1-330f-421f-a839-5c480cb09d2f) | stills + narration (quest credit) | 54 s | ≈ $0.02 quest credit |
| [The Kite in the Flood](https://media.pollinations.ai/3ca583dc-6950-4ee9-b767-f1d027a3e8fd) | four generated clips (`--clips`, paid) | 202 s | $0.20 paid + ≈ $0.05 quest |
| [The Last Loaf](https://media.pollinations.ai/8e18da37-8f57-47ad-b291-6384aaf49d57) | stills + narration (quest credit) | 91 s | ≈ $0.05 quest credit |

The self-checks and fixes are in [`runs/README.md`](runs/README.md): for example the check noticed the keeper was missing from a shot, regenerated it and re-checked.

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
