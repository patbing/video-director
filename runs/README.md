# Runs

Each folder holds the agent's full answer (plan, the FFmpeg filters it wrote, every check, every fix, all media links), and either `calls.json` (local runs: every API and MCP call with timing) or `hosted.json` (hosted runs: the streamed progress with timestamps). Costs come from the account balance before and after, so runs made back to back share one figure.

## Final runs (hosted on gen.pollinations.ai, code `c34d15b`)

Title card, subtitles drawn with the hosted `visuals` server, crossfades between shots, and per-shot length checks.

| Run | Prompt | Path | Time | Cost | Video |
|---|---|---|---|---|---|
| [v2-a-lighthouse](v2-a-lighthouse) | A lighthouse keeper's last night before the lamp is automated | stills + narration, quest credit | 110 s | quest credit only | [The Keeper's Last Night](https://media.pollinations.ai/c7fbc1a3-b36b-4e4e-a251-f8275133afca) |
| [v2-b-kite](v2-b-kite) | A girl and her old robot dog search a flooded city for her lost red kite `--clips` | four `alibaba/wan-2.2-fast` clips, paid credit | 146 s | **paid $0.20** + quest credit | [The Kite in the Flood](https://media.pollinations.ai/126c4f6d-563d-4f3e-b06b-a80992698627) |

Both passed the check in the first round; the final length matched the expected length within 0.05 s. The quest credit for these two runs and the polish runs below was $0.62 together (balance before and after); the paid charge for the four clips was exactly $0.20.

Earlier versions (code `7cd82d0`, `36c416a`, no subtitles or transitions): [final-a-lighthouse](final-a-lighthouse), [final-b-kite](final-b-kite), [final-c-baker](final-c-baker).

## Runs where the agent found and fixed its own mistakes

| Run | Where | Code | What the check found | What it did |
|---|---|---|---|---|
| [test2](test2) | local, same `agent.ts` with the runtime helpers | before `6e0f8d2` | Shot 3: "Elias is missing; the frame shows the lighthouse beam and a boat but not the keeper beside the lens." | Regenerated shot 3 with a corrected prompt, re-rendered, re-joined, re-checked. Compare [round 1](test2/contact-sheet-round1.png) and [round 2](test2/contact-sheet-round2.png): the keeper is now beside the lens. Round 2 then flagged shot 2's keeper as too young, which led to the cast line in the plan. |
| [polish3](polish3) | local | `c34d15b` (same as final) | Shot 3: "The hand-cranked honey extractor … missing"; shot 4: "Lina is shown without the mesh veil worn in the other shots" | Regenerated both shots, re-rendered, re-joined; round 2 passed. [Round 1](polish3/contact-sheet-round1.png), [round 2](polish3/contact-sheet-round2.png). |
| [polish1](polish1), [polish2](polish2) | local | drafts of `c34d15b` | "A large black caption band with dark, clipped text obscures the frame", then "unreadable, low-contrast caption" | The check caught our own subtitle bug (2x-scaled opaque PNG, black outline over white text). The fix loop only regenerates images, so it could not repair it; we fixed the overlay in code. |
| [hosted1](hosted1) | hosted | `6e0f8d2` | Three rounds of shot-level faults (wrong action, missing lens, wrong costume) | Regenerated 2-3 shots per round. The check was too strict here, failing on props and poses, so it was narrowed to faults a viewer would call mistakes (`7cd82d0`). |

## Other development runs

| Run | Note |
|---|---|
| [test1](test1) | First try: the image API returned base64, so FFmpeg got no source URL. Fixed with `response_format: "url"`. |
| [clips1](clips1) | First clip-path run (local): four `wan-2.2-fast` clips, paid $0.20, passed in round 1. [Contact sheet](clips1/contact-sheet.png). |
| [test3](test3) | Local run after narrowing the check: passed in round 1. |
| [final-b-paper-boat](final-b-paper-boat) | Hosted rerun of the clips1 prompt: every still and clip came back from cache at no charge, because image `seed: -1` is a fixed seed. Fixed in `36c416a` with a fresh seed per still. |
