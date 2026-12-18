# Runs

Each folder holds the agent's full answer (plan, the FFmpeg filters it wrote, every check, every fix, all media links), and either `calls.json` (local runs: every API and MCP call with timing) or `hosted.json` (hosted runs: the streamed progress with timestamps). Costs come from the account balance before and after, so runs made back to back share one figure.

## Final runs (hosted on gen.pollinations.ai)

| Run | Prompt | Path | Code | Time | Cost | Video |
|---|---|---|---|---|---|---|
| [final-a-lighthouse](final-a-lighthouse) | A lighthouse keeper's last night before the lamp is automated | stills + narration, quest credit | `7cd82d0` | 54 s | quest ≈ $0.02 | [The Last Turning](https://media.pollinations.ai/3c6796c1-330f-421f-a839-5c480cb09d2f) |
| [final-b-kite](final-b-kite) | A girl and her old robot dog search a flooded city for her lost red kite `--clips` | four `alibaba/wan-2.2-fast` clips, paid credit | `36c416a` | 202 s | **paid $0.20** + quest ≈ $0.05 | [The Kite in the Flood](https://media.pollinations.ai/3ca583dc-6950-4ee9-b767-f1d027a3e8fd) |
| [final-c-baker](final-c-baker) | An old baker teaches her grandson to bake bread on the morning she retires | stills + narration, quest credit | `36c416a` | 91 s | quest ≈ $0.05 | [The Last Loaf](https://media.pollinations.ai/8e18da37-8f57-47ad-b291-6384aaf49d57) |

All three passed the check in the first round.

## Runs where the agent found and fixed its own mistakes

| Run | Where | Code | What the check found | What it did |
|---|---|---|---|---|
| [test2](test2) | local, same `agent.ts` with the runtime helpers | before `6e0f8d2` | Shot 3: "Elias is missing; the frame shows the lighthouse beam and a boat but not the keeper beside the lens." | Regenerated shot 3 with a corrected prompt, re-rendered, re-joined, re-checked. Compare [round 1](test2/contact-sheet-round1.png) and [round 2](test2/contact-sheet-round2.png): the keeper is now beside the lens. Round 2 then flagged shot 2's keeper as too young, which led to the cast line in the plan. |
| [hosted1](hosted1) | hosted | `6e0f8d2` | Three rounds of shot-level faults (wrong action, missing lens, wrong costume) | Regenerated 2-3 shots per round. The check was too strict here, failing on props and poses, so it was narrowed to faults a viewer would call mistakes (`7cd82d0`). |

## Other development runs

| Run | Note |
|---|---|
| [test1](test1) | First try: the image API returned base64, so FFmpeg got no source URL. Fixed with `response_format: "url"`. |
| [clips1](clips1) | First clip-path run (local): four `wan-2.2-fast` clips, paid $0.20, passed in round 1. [Contact sheet](clips1/contact-sheet.png). |
| [test3](test3) | Local run after narrowing the check: passed in round 1. |
| [final-b-paper-boat](final-b-paper-boat) | Hosted rerun of the clips1 prompt: every still and clip came back from cache at no charge, because image `seed: -1` is a fixed seed. Fixed in `36c416a` with a fresh seed per still. |
