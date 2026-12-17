/**
 * Camera access for live try-on. The camera starts only when the shopper presses Start,
 * frames stay in the browser (never recorded or uploaded), and every track is stopped on leave.
 */
export type CameraProblem = 'unsupported' | 'insecure' | 'denied' | 'no_camera' | 'busy' | 'error';
export type Facing = 'user' | 'environment';

export const CAMERA_PROBLEM_TEXT: Record<CameraProblem, string> = {
  unsupported: 'This browser cannot use the camera. You can try on with a photo instead.',
  insecure: 'The camera only works on a secure (https) page. You can try on with a photo instead.',
  denied: 'Camera permission was not given. You can allow it in your browser settings, or try on with a photo.',
  no_camera: 'No camera was found on this device. You can try on with a photo instead.',
  busy: 'The camera is being used by another app. Close it and try again, or use a photo.',
  error: 'The camera could not be started. You can try on with a photo instead.',
};

export class CameraError extends Error {
  problem: CameraProblem;
  constructor(problem: CameraProblem) {
    super(CAMERA_PROBLEM_TEXT[problem]);
    this.problem = problem;
  }
}

/** Smaller frames on modest phones keep tracking smooth. */
export function preferredResolution(): { width: number; height: number } {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const modest = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  return modest ? { width: 640, height: 480 } : { width: 1280, height: 720 };
}

export class CameraController {
  private stream: MediaStream | null = null;
  facing: Facing = 'user';

  static check(): CameraProblem | null {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'unsupported';
    if (!window.isSecureContext) return 'insecure';
    return null;
  }

  get active() {
    return !!this.stream?.getVideoTracks().some((t) => t.readyState === 'live');
  }

  /** Must be called from a click or tap. */
  async start(video: HTMLVideoElement, facing: Facing = this.facing): Promise<void> {
    const problem = CameraController.check();
    if (problem) throw new CameraError(problem);
    this.stop(video);
    const { width, height } = preferredResolution();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30, max: 30 } },
      });
    } catch (e) {
      const name = (e as DOMException).name;
      throw new CameraError(
        name === 'NotAllowedError' || name === 'SecurityError' ? 'denied'
          : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'no_camera'
            : name === 'NotReadableError' || name === 'AbortError' ? 'busy' : 'error');
    }
    this.facing = facing;
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play().catch(() => {});
    if (!video.videoWidth) await new Promise<void>((r) => video.addEventListener('loadedmetadata', () => r(), { once: true }));
  }

  async switchCamera(video: HTMLVideoElement) {
    await this.start(video, this.facing === 'user' ? 'environment' : 'user');
  }

  /** True when the device reports more than one camera (front and back). */
  static async hasSeveral(): Promise<boolean> {
    try {
      return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length > 1;
    } catch {
      return false;
    }
  }

  stop(video?: HTMLVideoElement | null) {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (video) video.srcObject = null;
  }
}
