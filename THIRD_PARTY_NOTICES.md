# Third-party notices

GLYPHFORGE bundles the following third-party components.

## MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)

- Used for: AI subject detection ("Subject only → AI: detect people").
- Bundled files: the JavaScript API and the WebAssembly runtime (`vision_wasm_internal.*`).
- Copyright: The MediaPipe Authors (Google LLC).
- License: Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0
  (full text and NOTICE in `node_modules/@mediapipe/tasks-vision/LICENSE` / `NOTICE`).

## MediaPipe Selfie Segmenter model (`src/subject/selfie_segmenter.tflite`)

- Source: `https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`
  (downloaded 2026-12-21, SHA-256 `191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b`).
- Copyright: Google LLC.
- License: Apache License 2.0 (see the MediaPipe model card for the Selfie Segmentation model).
- Runs fully offline inside the app; no images are sent anywhere.

## UTIF.js (`utif`) and pako

- Used for: opening TIFF images. Loaded only when a TIFF file is opened.
- Copyright: Photopea (Ivan Kutskir); pako: Andrei Tuputcyn, Vitaly Puzrin.
- License: MIT (UTIF.js); MIT AND Zlib (pako).

## ag-psd

- Used for: opening Photoshop (PSD) files (the flattened composite image). Loaded only when a PSD
  file is opened.
- Copyright: Agamnentzar.
- License: MIT.

## gifenc

- Used for: GIF export (colour quantisation and GIF encoding). Loaded only when a GIF is exported.
- Copyright: Matt DesLauriers; the quantiser is modified from PnnQuant.js (Miller Cy Chan, Mark Tyler,
  Dmitry Groshev).
- License: MIT.
