type AudioStateListener = (activePath: string | null) => void;

class AudioPlayerService {
  private audio: HTMLAudioElement | null = null;
  private activePath: string | null = null;
  private listeners = new Set<AudioStateListener>();

  subscribe(listener: AudioStateListener): () => void {
    this.listeners.add(listener);
    listener(this.activePath);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) {
      fn(this.activePath);
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    this.activePath = null;
    this.notify();
  }

  async play(relativePath: string, fallbackText?: string): Promise<void> {
    if (!relativePath) return;

    this.stop();
    const base = (import.meta.env?.BASE_URL as string | undefined) || './';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const cleanRel = relativePath.replace(/^\/+/, '');
    const src = `${normalizedBase}${cleanRel}`;

    this.activePath = relativePath;
    this.notify();

    try {
      const el = new Audio(src);
      this.audio = el;

      el.addEventListener('ended', () => {
        if (this.audio === el) {
          this.activePath = null;
          this.audio = null;
          this.notify();
        }
      });

      el.addEventListener('error', () => {
        if (this.audio === el) {
          this.activePath = null;
          this.audio = null;
          this.notify();
          if (fallbackText) {
            this.speakFallback(fallbackText);
          }
        }
      });

      await el.play();
    } catch {
      this.activePath = null;
      this.audio = null;
      this.notify();
      if (fallbackText) {
        this.speakFallback(fallbackText);
      }
    }
  }

  private speakFallback(text: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 0.9;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore fallback failures
    }
  }
}

export const audioPlayer = new AudioPlayerService();
