---
name: video-director
description: Turn a prompt into a finished narrated MP4 by writing code - plan shots, generate stills, narration and optional clips with Pollinations, write FFmpeg for each shot, then check frames with a vision model and fix what fails. Use when asked to make a short video, explainer or story clip from an idea.
---

# Video Director

Make a short narrated video (about 30-45 seconds, four shots) from one idea. You act by writing code: the FFmpeg filters and the assembly commands are the edit.

## Tools

Install the two upstream skills it relies on: `npx skills add pollinations/pollinations --skill polli` and `npx skills add kajisho5/ffmpeg-skill`. Unchanged copies at pinned commits are in this repository under `skills/vendor/`.

- **polli** (`skills/vendor/pollinations/packages/polli-cli/SKILL.md`): stills (`polli gen image`), narration (`polli gen audio`), optional clips (`polli gen video`), vision checks (`polli gen text` with an image).
- **ffmpeg-skill** (`skills/vendor/ffmpeg-skill/skills/ffmpeg-skill/SKILL.md`): how to run FFmpeg safely and read its errors.

In the hosted agent (`agent.ts`) the same steps run against the Pollinations API and the hosted `ffmpeg` MCP server.

## Steps

1. **Plan.** Write JSON: a title, one shared visual style, a cast line describing each recurring character once (age, face, hair, clothing), a voice, and four shots. Each shot has a visual (one 16:9 frame, no text in the image), one or two narration sentences (6-12 s spoken), and the `-vf` filter you will use for it.
2. **Generate.** For every shot: a still from `style + cast + visual`, narration from the sentence. Quest credit covers both. With `--clips`, also animate each still into a 5 s clip with an image-to-video model (paid credit); if that fails, keep the still and log why.
3. **Edit in code.** Render each shot: the still looped at 25 fps through your `-vf` (push in, pull out or pan with `zoompan`), or the clip frozen on its last frame, cut to the narration with `-shortest`. Join the shots with the `concat` filter. If FFmpeg fails, read stderr, fix the filter, and try again.
4. **Check.** Probe the result: duration roughly matches the narration, an audio stream exists. Build one contact sheet with a frame from each shot (`xstack`) and ask a vision model, with the plan, which shots are blank, show garbled text, miss their subject, break the style or draw a character differently from the cast.
5. **Fix.** Regenerate only the failing shots with the corrected prompt, re-render, re-join and re-check (at most two rounds). Keep every failure and fix in the run log.
6. **Deliver.** The MP4 link, what each step cost, and the log.
