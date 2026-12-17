/**
 * Browser AI models (MediaPipe Tasks Vision), loaded only when try-on is opened.
 * Everything runs on the shopper's device: no frame or photo leaves the browser.
 * The WASM runtime and models are served from this website (see scripts/prepare-ai-assets.mjs).
 */
import type { FaceLandmarker, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';

export type VisionTaskRunner = FaceLandmarker | HandLandmarker | PoseLandmarker;

export type TrackerKind = 'face' | 'hands' | 'pose';
export type RunMode = 'VIDEO' | 'IMAGE';
const base = () => `${import.meta.env.BASE_URL}`.replace(/\/?$/, '/');
const MODEL_FILE: Record<TrackerKind, string> = { face: 'face_landmarker.task', hands: 'hand_landmarker.task', pose: 'pose_landmarker_lite.task' };

type Lib = typeof import('@mediapipe/tasks-vision');
let lib: Promise<Lib> | null = null;
let fileset: Promise<Awaited<ReturnType<Lib['FilesetResolver']['forVisionTasks']>>> | null = null;
const loading: Partial<Record<TrackerKind, Promise<VisionTaskRunner>>> = {};
const current: Partial<Record<TrackerKind, RunMode>> = {};
/** which processor each model ended up on, for the performance report */
export const delegateUsed: Partial<Record<TrackerKind, 'GPU' | 'CPU'>> = {};

export class AiUnavailableError extends Error {}

/** True when this browser can run the models at all (WebAssembly with SIMD). */
export function aiSupported(): boolean {
  try {
    // smallest module using a SIMD instruction: v128.const
    const simd = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
    return typeof WebAssembly === 'object' && WebAssembly.validate(simd);
  } catch {
    return false;
  }
}

/**
 * MediaPipe's web library reports usage counts to Google (odml.pa.googleapis.com) once a minute.
 * Nothing about the shopper should leave the device, so those requests are answered locally and never sent
 * (the site's Content-Security-Policy would also block them).
 */
const USAGE_LOG = /^https:\/\/odml\.pa\.googleapis\.com\//;
export function blockUsageLogging() {
  const w = window as Window & { __rjFetchGuard?: boolean };
  if (w.__rjFetchGuard) return;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return USAGE_LOG.test(url) ? Promise.resolve(new Response(null, { status: 204 })) : original(input, init);
  };
  w.__rjFetchGuard = true;
}

async function create(kind: TrackerKind, mode: RunMode): Promise<VisionTaskRunner> {
  if (!aiSupported()) throw new AiUnavailableError('This browser cannot run the try-on models');
  blockUsageLogging();
  lib ??= import('@mediapipe/tasks-vision');
  const L = await lib;
  fileset ??= L.FilesetResolver.forVisionTasks(`${base()}mediapipe/wasm`);
  const fs = await fileset;
  const modelAssetPath = `${base()}models/${MODEL_FILE[kind]}`;
  const make = (delegate: 'GPU' | 'CPU') => {
    const baseOptions = { modelAssetPath, delegate };
    if (kind === 'face') {
      return L.FaceLandmarker.createFromOptions(fs, {
        baseOptions, runningMode: mode, numFaces: 1, outputFacialTransformationMatrixes: true, outputFaceBlendshapes: false,
        minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
    }
    if (kind === 'hands') {
      return L.HandLandmarker.createFromOptions(fs, { baseOptions, runningMode: mode, numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    }
    return L.PoseLandmarker.createFromOptions(fs, { baseOptions, runningMode: mode, numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  };
  // the GPU is much faster where it works; some phones and headless browsers only have the CPU
  try {
    const t = await make('GPU');
    delegateUsed[kind] = 'GPU';
    return t;
  } catch {
    const t = await make('CPU');
    delegateUsed[kind] = 'CPU';
    return t;
  }
}

/** Loads (once) and returns a model in the wanted running mode. */
export async function getTracker(kind: 'face', mode: RunMode): Promise<FaceLandmarker>;
export async function getTracker(kind: 'hands', mode: RunMode): Promise<HandLandmarker>;
export async function getTracker(kind: 'pose', mode: RunMode): Promise<PoseLandmarker>;
export async function getTracker(kind: TrackerKind, mode: RunMode): Promise<VisionTaskRunner> {
  loading[kind] ??= create(kind, mode).then((t) => {
    current[kind] = mode;
    return t;
  }).catch((e) => {
    delete loading[kind];
    throw e instanceof AiUnavailableError ? e : new AiUnavailableError(`Could not load the ${kind} model: ${(e as Error).message}`);
  });
  const t = await loading[kind]!;
  if (current[kind] !== mode) {
    await t.setOptions({ runningMode: mode });
    current[kind] = mode;
  }
  return t;
}

/** Frees the models' memory (called when the shopper leaves try-on). */
export async function disposeTrackers() {
  for (const k of Object.keys(loading) as TrackerKind[]) {
    try {
      (await loading[k])?.close();
    } catch {
      /* already closed */
    }
    delete loading[k];
    delete current[k];
  }
}
