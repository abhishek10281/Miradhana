# 0014. Voice questions: speech becomes text on the device

- Status: Proposed
- Date: 2026-12-22

## Context

Questions can be spoken as well as typed. The usual browser speech API sends
audio to a server by default in some browsers
([MDN](https://developer.mozilla.org/docs/Web/API/SpeechRecognition)). A voice
recording is personal, and here it is about money.

What browsers offer, checked December 2026:

| Where | On-device recognition for web pages |
| --- | --- |
| Chrome on Windows, Mac, Linux | Yes, with `processLocally` and a language pack of about 60 MB ([intent](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM)); quality levels announced for Chrome 150 ([intent](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I)) |
| Firefox desktop | Announced for Firefox 161, on-device only ([intent](https://groups.google.com/a/mozilla.org/g/dev-platform/c/6f4l8P9hO6o)); release not confirmed |
| Chrome on Android | Not supported on-device |
| Safari on iPhone | No on-device switch for web pages. The API is missing from home-screen apps ([WebKit 225298](https://bugs.webkit.org/show_bug.cgi?id=225298)) and can go silent in Safari ([WebKit 321436](https://bugs.webkit.org/show_bug.cgi?id=321436), open) |

## Decision

- The microphone button uses the browser's recognition **only** with
  `processLocally = true`. If the device can't, there is no silent fallback to
  a server.
- Where it can't, which today includes phones, the button focuses the question
  box and points to the **keyboard's own microphone**. That works in every text
  field, including the home-screen app, and Miradhana never receives audio.
- The words land in the question box to be read and corrected. Nothing is sent
  until the person presses Ask.
- Miradhana has no route that accepts audio, and keeps none.

## Alternatives considered

- Browser recognition with its default server: works on more devices, but
  sends audio to the browser vendor without saying so.
- A cloud speech API. Sarvam handles Indian languages at ₹0.49 a minute
  ([pricing](https://docs.sarvam.ai/api-reference-docs/getting-started/pricing)),
  but audio would leave the device, with a second key and bill. Worth another
  look if Hindi or mixed speech fails on-device.
- Whisper inside the page: private and works offline, but the base model is
  about 210 MB to download
  ([comparison](https://offlinetts.com/blog/browser-speech-recognition-whisper-comparison/),
  a blog's figure) and needs WebAssembly allowed in the security policy. An
  experiment for later.

## Consequences

- Speaking works differently on a phone and a desktop; the button's help text
  has to say so.
- The keyboard's dictation follows the phone's settings: it may run on the
  device or at Apple or Google. Miradhana can't see or control which, and says so.
- Indian English, Hindi and fund names on-device are untested. The voice slice
  measures them before it ships.
