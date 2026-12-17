// Puts the browser AI files where the website serves them (public/mediapipe, public/models).
// - WASM runtime: copied from the official @mediapipe/tasks-vision npm package.
// - Models: if missing, downloaded from Google's official MediaPipe model storage.
// Every model is checked against a pinned SHA-256; the build stops if a file differs.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = [
  { file: 'face_landmarker.task', sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' },
  { file: 'hand_landmarker.task', sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task' },
  { file: 'pose_landmarker_lite.task', sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
    url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' },
];
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

// 1. WASM runtime
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDst = join(root, 'public/mediapipe/wasm');
mkdirSync(wasmDst, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(join(wasmSrc, f), join(wasmDst, f));
copyFileSync(join(root, 'node_modules/@mediapipe/tasks-vision/LICENSE'), join(wasmDst, 'LICENSE.txt'));

// 2. Models
const modelDst = join(root, 'public/models');
mkdirSync(modelDst, { recursive: true });
for (const m of MODELS) {
  const path = join(modelDst, m.file);
  if (!existsSync(path)) {
    console.log(`Downloading ${m.file} from Google MediaPipe model storage…`);
    const res = await fetch(m.url);
    if (!res.ok) throw new Error(`Could not download ${m.url}: HTTP ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const got = sha(readFileSync(path));
  if (got !== m.sha256) throw new Error(`${m.file}: SHA-256 ${got} does not match the pinned ${m.sha256}. Refusing to build.`);
  console.log(`${m.file} verified (${got.slice(0, 12)}…)`);
}
