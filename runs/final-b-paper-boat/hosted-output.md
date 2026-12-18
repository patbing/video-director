Planning 4 shots…
"The Little Paper Boat" — Handcrafted cinematic paper-collage animation, soft gouache textures, cool blue-gray rain tones gradually warming to sea greens and gold, gentle natural light.
Generating stills and narration…
Animating stills with the clip model (paid credit)…
Rendering shots with FFmpeg…
Checking the cut (round 1)…

Finished video: [The Little Paper Boat](https://media.pollinations.ai/d13ad7a5-1141-4df6-999b-49ec2c7154e0)

<details><summary>Run report</summary>

```json
{
 "topic": "A paper boat's journey from a rainy city gutter to the open sea",
 "clips": true,
 "models": {
  "PLANNER": "openai/gpt-6-luna",
  "IMAGE_MODEL": "tongyi-mai/z-image-turbo",
  "VOICE_MODEL": "openai/tts-1",
  "CLIP_MODEL": "alibaba/wan-2.2-fast"
 },
 "plan": {
  "title": "The Little Paper Boat",
  "style": "Handcrafted cinematic paper-collage animation, soft gouache textures, cool blue-gray rain tones gradually warming to sea greens and gold, gentle natural light.",
  "cast": "none",
  "voice": "fable",
  "shots": [
   {
    "id": 1,
    "visual": "One small folded white paper boat rests in a rain-filled city gutter, surrounded by rippling puddles, wet cobblestones, and blurred building reflections; close, low-angle 16:9 frame.",
    "narration": "In a rainy city, a little paper boat slipped from the curb and found itself sailing the gutter. Each raindrop nudged it farther from home.",
    "vf": "scale=2560:-2,zoompan=z='min(zoom+0.0008,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=25,format=yuv420p"
   },
   {
    "id": 2,
    "visual": "The same white paper boat drifts beneath a stone street bridge into a narrow urban stream, with rain rings on the water and small leaves swirling alongside; wide 16:9 frame.",
    "narration": "The gutter carried it beneath a bridge and into a stream. The city’s hard edges softened as the little boat followed the current onward.",
    "vf": "scale=2560:-2,zoompan=z='1.12':x='(iw-iw/zoom)*min(on/250,1)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=25,format=yuv420p"
   },
   {
    "id": 3,
    "visual": "The same white paper boat travels along a broad river past green banks and reeds, with distant rooftops fading behind it beneath clearing clouds; calm 16:9 frame.",
    "narration": "The stream widened into a river, where reeds bowed and the clouds began to break. For the first time, the boat could see the far horizon.",
    "vf": "scale=2560:-2,zoompan=z='max(1,1.22-on*0.00088)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=25,format=yuv420p"
   },
   {
    "id": 4,
    "visual": "The same white paper boat floats on the open sea beneath a glowing sunset, gentle waves stretching toward a vast horizon, with a few seabirds far overhead; expansive 16:9 frame.",
    "narration": "At last, the river released it into the open sea. The little boat rocked beneath the sunset, carrying its quiet city journey into the endless blue.",
    "vf": "scale=2560:-2,zoompan=z='min(zoom+0.0006,1.15)':x='(iw-iw/zoom)*min(on/250,1)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=25,format=yuv420p"
   }
  ]
 },
 "shots": [
  {
   "id": 1,
   "image": "https://media.pollinations.ai/010e3e9d153545bf4b1efda852115d2565782c49e09d1bfc5ddfca82568f950a",
   "voice": "https://media.pollinations.ai/743cc8a9ab09156d3a5cf2c6eed10dde5b211b918447e2385ff0502d86dcb17c",
   "clip": "https://media.pollinations.ai/d65cb6d8e38fa8ee8954d16d2ea2a3d410c2c852675e007a815e385849fe2eb2",
   "video": "https://media.pollinations.ai/2d4e5ca1-86ef-4c2a-80c4-92964e3ea95e",
   "vf": "setpts=1.6*PTS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=25,tpad=stop_mode=clone:stop_duration=30,format=yuv420p",
   "log": []
  },
  {
   "id": 2,
   "image": "https://media.pollinations.ai/96095d709f66dbeebb7259135617cd49d92e61ba7cacfae32d3496d63967669d",
   "voice": "https://media.pollinations.ai/65c1feab850c8e50594f3dfe2dcfbb7da6195d6e4f41fccf34d6195d962aa4b5",
   "clip": "https://media.pollinations.ai/0cf8c77ea17e7a5296a4c24615f9ee4d379ce268b1c2f55eb79b7a61aca1fa68",
   "video": "https://media.pollinations.ai/33030057-d0a7-42b4-b388-33a460aa5b15",
   "vf": "setpts=1.6*PTS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=25,tpad=stop_mode=clone:stop_duration=30,format=yuv420p",
   "log": []
  },
  {
   "id": 3,
   "image": "https://media.pollinations.ai/0e527ad00f5fc298e83684469626c9b3d7b790a3272d611280d27b7e80a77972",
   "voice": "https://media.pollinations.ai/b26743ccea5c0aab6e7d438b3aa154b6dbab48221f3c5979b12a9df9779f8fa4",
   "clip": "https://media.pollinations.ai/f1b7bac465bc772554e9ab3c34a712f957eceecc4ec484725e0f1331b95d4020",
   "video": "https://media.pollinations.ai/3d46520d-bc5c-42ca-bf39-56bb80f21792",
   "vf": "setpts=1.6*PTS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=25,tpad=stop_mode=clone:stop_duration=30,format=yuv420p",
   "log": []
  },
  {
   "id": 4,
   "image": "https://media.pollinations.ai/ae68f163d0dd57a726ad88eb839505677a07654df2791977f4640d624b036b6a",
   "voice": "https://media.pollinations.ai/5910e40961ed064a538bf9ba468ee572cc41ac13b7551b0f7a9b9f609f313c04",
   "clip": "https://media.pollinations.ai/ca2c1a4dc4bde4314840e20d2d259c6b2a701b396c29670b151346345103b85d",
   "video": "https://media.pollinations.ai/0c9f206f-e2e5-4f7c-ab31-0ba3f4873931",
   "vf": "setpts=1.6*PTS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=25,tpad=stop_mode=clone:stop_duration=30,format=yuv420p",
   "log": []
  }
 ],
 "checks": [
  {
   "mechanical": {
    "duration": 35.2,
    "hasAudio": true,
    "ok": true
   },
   "sheet": "https://media.pollinations.ai/61666904-44db-4782-96c1-88a834aec385",
   "shots": [
    {
     "id": 1,
     "ok": true,
     "problem": "",
     "fix": "One small folded white paper boat rests in a rain-filled city gutter, surrounded by rippling puddles, wet cobblestones, and blurred building reflections; close, low-angle 16:9 frame.",
     "note": "The white paper boat is present in the rain-filled city gutter; its folded shape appears slightly doubled, but remains readable as a boat."
    },
    {
     "id": 2,
     "ok": true,
     "problem": "",
     "fix": "The same white paper boat drifts beneath a stone street bridge into a narrow urban stream, with rain rings on the water and small leaves swirling alongside; wide 16:9 frame.",
     "note": "The boat drifts beneath the stone bridge in a narrow urban stream, with rain rings and leaves."
    },
    {
     "id": 3,
     "ok": true,
     "problem": "",
     "fix": "The same white paper boat travels along a broad river past green banks and reeds, with distant rooftops fading behind it beneath clearing clouds; calm 16:9 frame.",
     "note": "The boat travels along a broad river with green banks, reeds, and distant rooftops."
    },
    {
     "id": 4,
     "ok": true,
     "problem": "",
     "fix": "The same white paper boat floats on the open sea beneath a glowing sunset, gentle waves stretching toward a vast horizon, with a few seabirds far overhead; expansive 16:9 frame.",
     "note": "The boat floats on the open sea at sunset, with seabirds overhead; the collage style is consistent."
    }
   ]
  }
 ],
 "video": "https://media.pollinations.ai/d13ad7a5-1141-4df6-999b-49ec2c7154e0"
}
```
</details>
