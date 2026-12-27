/**
 * Audio Recording Engine for ALEXFITNESSHUB Community Voice Notes
 * Provides MediaRecorder lifecycle, audio level metering for waveforms, and clean cleanup.
 */

export interface AudioRecordingResult {
  blob: Blob;
  durationSec: number;
  previewUrl: string;
  mimeType: string;
  fileName: string;
}

export type AudioRecorderState = "inactive" | "recording" | "paused";

export class AudioRecorderManager {
  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private animationFrameId: number | null = null;
  private timerIntervalId: number | null = null;
  
  private startTime = 0;
  private elapsedSeconds = 0;
  private maxDurationSeconds = 180; // 3 minutes max
  private resolvedMimeType = "audio/webm";

  public state: AudioRecorderState = "inactive";

  public onVolumeChange?: (volume: number) => void;
  public onTimeUpdate?: (elapsedSeconds: number, remainingSeconds: number) => void;
  public onMaxDurationReached?: () => void;

  public static isSupported(): boolean {
    return (
      typeof window !== "undefined" &&
      !!(navigator?.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined"
    );
  }

  private static getBestSupportedMimeType(): string {
    if (typeof MediaRecorder === "undefined") return "audio/webm";
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/aac",
      "audio/ogg;codecs=opus",
      "audio/wav",
    ];
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return "";
  }

  public async start(): Promise<void> {
    if (!AudioRecorderManager.isSupported()) {
      throw new Error("Voice recording is not supported in this browser environment.");
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch (err: any) {
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        throw new Error("Microphone permission denied. Please allow microphone access in your browser settings.");
      }
      if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        throw new Error("No microphone found on your device.");
      }
      throw new Error(`Microphone access error: ${err.message || "Unknown error"}`);
    }

    this.audioChunks = [];
    this.elapsedSeconds = 0;
    this.startTime = Date.now();
    this.resolvedMimeType = AudioRecorderManager.getBestSupportedMimeType() || "audio/webm";

    try {
      this.mediaRecorder = this.resolvedMimeType
        ? new MediaRecorder(this.mediaStream, { mimeType: this.resolvedMimeType })
        : new MediaRecorder(this.mediaStream);
    } catch {
      this.mediaRecorder = new MediaRecorder(this.mediaStream);
    }

    this.mediaRecorder.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) {
        this.audioChunks.push(e.data);
      }
    };

    // Setup AudioContext for waveform / volume metering
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
        const source = this.audioContext.createMediaStreamSource(this.mediaStream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 64;
        source.connect(this.analyser);
        this.startMeterLoop();
      }
    } catch (e) {
      console.warn("[AudioRecorder] Audio metering init notice:", e);
    }

    this.mediaRecorder.start(250); // Slice data every 250ms
    this.state = "recording";

    // Duration timer loop
    this.timerIntervalId = window.setInterval(() => {
      if (this.state === "recording") {
        this.elapsedSeconds += 1;
        const remaining = Math.max(0, this.maxDurationSeconds - this.elapsedSeconds);
        this.onTimeUpdate?.(this.elapsedSeconds, remaining);

        if (this.elapsedSeconds >= this.maxDurationSeconds) {
          this.onMaxDurationReached?.();
        }
      }
    }, 1000);
  }

  private startMeterLoop(): void {
    if (!this.analyser) return;
    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);

    const update = () => {
      if (this.state === "recording" && this.analyser) {
        this.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        const normalized = Math.min(1, Math.max(0, avg / 128));
        this.onVolumeChange?.(normalized);
        this.animationFrameId = requestAnimationFrame(update);
      }
    };

    this.animationFrameId = requestAnimationFrame(update);
  }

  public pause(): void {
    if (this.mediaRecorder && this.state === "recording") {
      this.mediaRecorder.pause();
      this.state = "paused";
      this.onVolumeChange?.(0);
    }
  }

  public resume(): void {
    if (this.mediaRecorder && this.state === "paused") {
      this.mediaRecorder.resume();
      this.state = "recording";
      this.startMeterLoop();
    }
  }

  public async stop(): Promise<AudioRecordingResult> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        return reject(new Error("No active recording found to stop."));
      }

      this.mediaRecorder.onstop = () => {
        try {
          const finalMime = this.mediaRecorder?.mimeType || this.resolvedMimeType || "audio/webm";
          const blob = new Blob(this.audioChunks, { type: finalMime });
          const previewUrl = URL.createObjectURL(blob);
          const ext = finalMime.includes("mp4") ? "m4a" : finalMime.includes("ogg") ? "ogg" : finalMime.includes("wav") ? "wav" : "webm";
          const fileName = `voice_note_${Date.now()}.${ext}`;

          const result: AudioRecordingResult = {
            blob,
            durationSec: Math.max(1, this.elapsedSeconds),
            previewUrl,
            mimeType: finalMime,
            fileName,
          };

          this.cleanup();
          resolve(result);
        } catch (err) {
          this.cleanup();
          reject(err);
        }
      };

      try {
        this.mediaRecorder.stop();
      } catch (err) {
        this.cleanup();
        reject(err);
      }
    });
  }

  public cancel(): void {
    if (this.mediaRecorder && this.state !== "inactive") {
      try {
        this.mediaRecorder.stop();
      } catch {}
    }
    this.cleanup();
  }

  private cleanup(): void {
    this.state = "inactive";
    if (this.timerIntervalId) {
      clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }
    this.analyser = null;
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.onVolumeChange?.(0);
  }
}
