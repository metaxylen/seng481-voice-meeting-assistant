# Camera check (T-51)

Date of the automated run: 2026-12-18. This file separates what was **run** from what was **not**. Everything marked `PASS (headless)` ran in headless Chrome 159 on one MacBook (Apple M4 Pro, macOS 27.2.1) with Chrome's fake camera (a moving test pattern) and a mock backend (`MOCK_MODELS=1`): several tabs of one browser on one machine, driven through the real UI and the Chrome DevTools protocol. That proves the code paths; it does **not** prove anything about real cameras, phones, Wi-Fi, NAT or a projector (`docs/PLAN.md`, T-51, "Common mistakes": tabs share the network). Every scenario that needs hardware is `NOT TESTED`, with what it needs. Nobody has run the physical-device part yet: the task is **not done** until a person has (section "What Alp must do by hand").

## Devices

| Device | Owner | OS | Browser | Camera | Network | Role in this run |
| --- | --- | --- | --- | --- | --- | --- |
| MacBook Pro M4 Pro (this machine) | Alp | macOS 27.2.1 | Chrome 159.0.8154.108, headless, two instances (one profile with fake devices and auto-granted permission, one fresh profile without the auto-grant) | Chrome fake device (test pattern) | localhost only | all `PASS (headless)` rows |
| A second laptop | ____ | ____ | ____ | ____ | ____ | NOT TESTED: nobody has run it |
| iPhone | ____ | iOS ____ | Safari ____ | ____ | ____ | NOT TESTED |
| Android phone | ____ | Android ____ | Chrome ____ | ____ | ____ | NOT TESTED |
| Projector or external screen | ____ | ____ | ____ | none (stage only receives) | ____ | NOT TESTED |

## Networks

| Network | Used | Notes |
| --- | --- | --- |
| localhost (one machine) | yes | `host` candidates; two Chrome instances reached each other, so even separate browser processes connect |
| Same Wi-Fi, several devices | NOT TESTED | needs the devices above |
| T-33 https tunnel (`*.trycloudflare.com`) | NOT TESTED | needed for any phone camera (phones need https) |
| Mobile data against Wi-Fi | NOT TESTED | needs a phone; expected to need TURN |
| TURN | NOT TESTED | no TURN account was created (see `docs/MULTI-DEVICE.md`) |

## Scenarios

`PASS (headless)` = ran as described in headless Chrome with fake cameras, dated 2026-12-18. `NOT TESTED` = see the reason.

| ID | Result | Notes |
| --- | --- | --- |
| M-1 Two laptops, same Wi-Fi, stage on a third screen | NOT TESTED: needs two laptops and a third screen. Headless stand-in `PASS (headless)`: two speaker tabs plus a stage tab on one machine, first video on the stage 216 ms after the camera click, the other speaker's tile with video 208 ms after the click, candidate type `host` | the stand-in says nothing about Wi-Fi |
| M-2 iPhone Safari through the tunnel | NOT TESTED: needs an iPhone and the tunnel | |
| M-3 Android Chrome | NOT TESTED: needs an Android phone | |
| M-4 Mobile data, no TURN | NOT TESTED: needs a phone on mobile data | |
| M-5 Mobile data with TURN | NOT TESTED: needs a phone and a TURN account | |
| M-6 Three speakers in turn, stage on a fourth screen | NOT TESTED on four screens. `PASS (headless)` stand-in: three speaker tabs with cameras and a stage tab; sequence A, B (blip of C 200 ms), no-camera speaker, C with caption, B and A at once, B/A stop. 4 switches in about 26 s, none within 1.5 s of the previous one, 0 of 1381 samples (25 ms apart) with the box shown and no front layer (no black frame) | frame-by-frame recording was not made |
| M-7 Fifth speaker, limit | NOT TESTED in this run (the limit logic is T-49/T-50 and has its own tests) | |
| M-8 Audience phones | `PASS (headless)` stand-in: three phone-sized (390 px, touch emulation) `/listen` tabs in a fresh profile while two cameras ran: no `getUserMedia` call, no `RTCPeerConnection`, camera permission still `prompt`, WS frames received `joined audience translation`, sent `join react`, captions read, reactions floated on the stage. NOT TESTED on real phones | prompt and address-bar icon cannot be seen headless |
| M-9 Permission denied | NOT TESTED | covered by T-50 fake tests |
| M-10 Camera busy or unplugged | NOT TESTED: needs a real camera to unplug | |
| M-11 Network blip | NOT TESTED: needs a real Wi-Fi to switch off | |
| M-12 Soak, 15 minutes | NOT TESTED | |
| M-13 Glass-to-glass latency | NOT TESTED: needs a stopwatch on a phone and a second camera | |
| M-14 Translation unaffected | `PASS (headless)` with mock models only: captions arrived instantly with cameras on. Real-model timing NOT TESTED | |
| M-15 Leave and end | NOT TESTED as written. Related `PASS (headless)`: when the featured speaker turned the camera off, the stage switched to the next person 38 ms later, and when the last camera went off the box faded out and the element was removed (`.st-video` is `null`) within about 1.6 s | |

## Measurements

All from the headless run; fake 20 fps test pattern, localhost.

| What | Value | Method |
| --- | --- | --- |
| First frame on the stage after a speaker's camera click | 216 ms | script timestamps, click to `.st-video[data-shown="true"]` |
| Second speaker's tile with video on the first speaker's room | 208 ms | click to `videoWidth > 0` on both tiles |
| Stage video frames in 3 s | 60 (20 fps) | `getVideoPlaybackQuality().totalVideoFrames` twice |
| New speaker to stage switch | 557 ms and 567 ms (rule: 350 ms debounce, polled every 250 ms) | 25 ms sampler on the stage, `speaking` sent from the speaker page |
| Double talk (B first, A 400 ms later) | the later starter (A) taken after 808 ms; B never shown | same |
| 200 ms blip of another speaker | no switch | same |
| Current video disappears (camera off) | switch 38 ms | same |
| Black frames while switching | 0 of 1381 samples | same |
| `__cameraDebug()` on the stage, two speakers | `p_1 connected host rtt 1 ms 640x360 20 fps lost 0`, `p_2 connected host rtt 0 ms 320x180 20 fps lost 0` | `?camdebug=1`; bitrate field was `null` |
| Glass-to-glass latency, CPU, memory, TURN bitrate | NOT MEASURED | needs hardware |

Layout (`S-2`, the console line of the plan), stage at 1920x1080 with video and two long captions: `[1080,1080,[40,336],[362,798],[798,1036]]` (page height equals window height, no scrollbar; video box bottom 336 is above the captions top 362, which is above the footer top 798). At 1280x720: `[720,720,[27,225],[242,531],[531,691]]`. With no camera on (`S-4`): `document.querySelector('.st-video')` is `null` and the captions area is `[88,798]` at 1080p, the same as before the change.

Audience (`S-6`, fresh profile, three phone-sized tabs): `{"gum":0,"rtc":0,"perm":"prompt","in":["joined","audience","translation"],"out":["join","react"]}` on each. The JavaScript files the `/listen` page loaded (7 files, 471 KB) contain no `RTCPeerConnection` and no `getUserMedia`; the stage page (control) loads one file that contains `RTCPeerConnection`. Stage in the fresh profile (`S-5`): `getUserMedia` calls 0, camera permission `prompt`, 2 peer connections receiving video.

## Problems found

| Problem | What was done |
| --- | --- |
| The QR card did not scale with the screen (a fixed 200 px tile), so on a 1280x720 projector it took 31 percent of the height and the captions had no room | The tile now scales with `--px` like everything else (200 px at 1080p), in `stage.css` |
| A long live caption could run under the top bar (or be clipped at the bottom) when history lines and the "is speaking" line were also shown | The stage shrinks the live caption in steps (down to 60 percent) and drops history lines first, measured in `StageScreen.tsx` (`lib/stageFit.ts`) |
| In a three-language room the language switch showed only `TR ⇄ EN` | It lists every room language, the pair in use highlighted |
| "1 people reading live" and a total that repeated the one language count | Singular/plural fixed, total shown only for more than one language |
| The stage at 390 px was unusable (columns, huge QR card) | Narrow window layout: scales from 760 px, languages stack, QR card hidden |
| Room screenshots taken from a background headless tab showed empty captions (CSS animations do not run in a hidden tab) | Not a bug; screenshots are taken from the foreground tab. The same stage tab throttling is a known hazard: keep the stage window visible on the projector |
| A permission query on the stage reports `granted` in a Chrome started with `--use-fake-ui-for-media-stream` | Test artifact; the `S-5`/`S-6` checks use a Chrome without that flag |

No bug was found in the T-49 engine or the T-50 room UI, so no issue was opened.

## Verdict

Not decided: the physical-device scenarios have not been run. What is known: the stage code path works end to end with fake cameras (feature rule, debounce, dwell, cross-fade, fallbacks, no black frames, audience pages free of camera code). Can the demo use the camera: **unknown until M-1, M-2 or M-3, and M-6 pass on real devices**. Until then, treat the camera as a bonus and rehearse the "camera dies live" drop-out in `docs/DEMO.md`. Known risk to check first: both demo windows on one laptop share one webcam (a normal and a private window).

## What Alp must do by hand before the presentation

Use `?camdebug=1` on every page, write the date, device and the `__cameraDebug()` output next to each result above, and take a screenshot.

- [ ] Fill the Devices table with real names, OS and browser versions.
- [ ] M-1: two laptops on the same Wi-Fi as speakers, stage on a third screen; both cameras on; check each laptop shows both tiles within 3 s and the stage shows the speaker. If it fails, retry on one phone hotspot before blaming the code (client isolation on public Wi-Fi).
- [ ] M-2 and S-9: an iPhone on Wi-Fi through the https tunnel (`docs/MULTI-DEVICE.md`); take a screenshot of the phone with the `https://` address visible; the phone's microphone must still make captions after the camera starts.
- [ ] M-3: the same with an Android phone, if one is at hand.
- [ ] M-6: three speakers in turn plus two at once; count stage switches in 60 s; watch for black frames (a screen recording helps).
- [ ] M-8: three phones on `/listen/<room>` during M-6: no camera prompt, no camera icon in the address bar, a reaction shows on the stage.
- [ ] M-12: 15 minutes with three cameras and the stage open, one sentence a minute; write CPU, memory, any freeze.
- [ ] M-13: median of five glass-to-glass latency samples (stopwatch on a phone, filmed by device A, screen of device B filmed by a third camera).
- [ ] M-4 and M-5 only if a speaker will join from mobile data: otherwise write in the Verdict that all speakers use one Wi-Fi or one hotspot.
- [ ] Open the stage page on the real projector at its real resolution; look at the box, the captions and the QR card.
- [ ] Rehearse the demo twice with a stopwatch and fill the log in `docs/DEMO.md`; do the "camera dies live" drill once.
- [ ] Optional: create a throw-away TURN account, run the Trickle ICE check in `docs/MULTI-DEVICE.md`, write the result there.
- [ ] Write `Watched by <name> on <date> on <devices>` in the PR after M-1 and M-6.
