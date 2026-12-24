# Try on a gift: see your profile with any of your gifts before you wear it

Tap the collectible gift next to your name and a strip of liquid glass with your gifts flows out of it. Drag the lens
along the strip: the whole profile header takes the backdrop, the symbol and the badge of the gift under your finger, live.

[![The gifts tab, the strip flowing out of the gift, the header taking the colours of another gift](Media/preview.jpg)](Media/demo.mp4)

▶︎ [Media/demo.mp4](Media/demo.mp4): the concept (1080×1080, 60 fps, 11 s, loops)
▶︎ [Media/interface.mp4](Media/interface.mp4): the same interaction as a plain screen recording, without the 3D phone

## Why

Wearing a gift already exists, but you pick first and see the result later. Here you see the result while you are
picking, in one gesture, without leaving the profile.

* **Tap** the gift next to your name: a drop falls out of it and spreads into a strip.
* **Drag** the lens: the header follows the finger. **Release**: the choice stays.
* **Changed your mind?** Slide back to your own gift and tap it: the strip flows back into the badge.

## Try it

Download [prototype.html](prototype.html) and open it in Chrome or Edge, on a computer or on Android. One file, works offline.

Build it yourself (Node 18+):

```sh
npm install
node build.mjs      # dist/try-on-a-gift.html
```

## Status

This is a **working standalone prototype** in TypeScript: every gesture and animation in the videos runs from this code.
It is not wired into a Telegram client yet, that would be the next step.

## How it could plug into Telegram iOS

The prototype follows the metrics and behaviour of the official sources (`4334a025cfdf`, 30 Nov 2026).
As far as I can see, no server changes are needed:

| Step | What is already there |
|---|---|
| Tap on the gift next to the name | `PeerInfoHeaderNode.invokeDisplayGiftInfo()`, which opens the gift info today |
| List of the user's gifts | `payments.getSavedStarGifts`; every `starGiftUnique` carries its model, pattern and backdrop colours |
| Live header | `PeerInfoCoverComponent` already draws a backdrop and a pattern from these colours |
| Glass strip and lens | `GlassBackgroundComponent`, `LiquidLens` |
| Release | `account.updateEmojiStatus` with `inputEmojiStatusCollectible` |

## Repository

| Path | What |
|---|---|
| `src/main.ts` | The profile screen: collapsing header, the strip, the drop, tabs, gestures |
| `src/liquid.ts` | Liquid shapes: distance field, merging, outline, refraction map |
| `src/glass.ts` | Glass layers: refraction, tint, rim, shadow, finger glow |
| `src/lens.ts`, `src/flex.ts` | The lens: lift, drag, flight to a slot, stretching from acceleration |
| `src/motion.ts` | Exact springs, finger velocity, scrolling with inertia |
| `src/color.ts` | Gift backdrops, mixed in OKLab |
| `src/gifts.ts`, `assets/gifts.json` | Gifts used in the prototype |
| `fetch_gifts.py` | Downloads gift models and symbols, checks that the backdrop exists for that gift |

## Good to know

* No libraries. The render loop sleeps when nothing moves, and every animation can be interrupted.
* Refraction needs Chromium. Safari and Firefox show the same glass with blur only.
* In `demo.mp4` the strip lifts off the screen. That is a presentation effect: in the interface it lies on the screen.
* The interface is in Russian. Gifts in the grid are examples, only the rose is real.
* The lens flex is ported from Telegram iOS and the icons come from its resources, so the code is under
  [GPL-2.0](LICENSE). Gift artwork belongs to Telegram.

Concept and design: [@waxe07](https://t.me/waxe07)
