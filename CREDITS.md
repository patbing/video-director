# Credits

These skills are copied unchanged from their upstream repositories at the pinned commits below, with their licences, into `skills/vendor/<repo>/`. `UPSTREAM.lock.json` records the SHA-256 of every file; `node scripts/vendor.mjs --verify` downloads each file again from GitHub and checks it is byte-identical.

| Upstream | Commit | Licence | Files | Used for |
|---|---|---|---|---|
| [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill/tree/2ef3c9fa1e3f95d5ce3ffc7175b12fea5a429954) | `2ef3c9f` | MIT | 2 | Running FFmpeg and reading its errors |
| [pollinations/pollinations](https://github.com/pollinations/pollinations/tree/0541da3a4d677c6280c7356b9fd32ba908933c89) | `0541da3` | MIT | 2 | The polli skill: stills, narration, clips and vision checks |

No AGPL code and no Remotion are used. Manim and HyperFrames need Python or a browser, which the hosted agent runtime does not have, so they are not included. Ideas for shot planning and the visual check come from [ViMax](https://github.com/HKUDS/ViMax) and [Code2Video](https://github.com/showlab/Code2Video) (MIT); no code from them is included.

Our own code (`agent.ts`, `scripts/`, `skills/video-director/`) is MIT, see `LICENSE`.
