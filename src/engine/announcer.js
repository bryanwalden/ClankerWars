const PHRASES = {
  fight: ['Fight!', 'Clankers, engage!'],
  launch: ['Massive launch!', 'Up and away!'],
  pit: ['The pit is open!', 'Watch out, the pit is open!'],
  spindown: ['Spin-down!', 'Weapon stalled!'],
  knockout: ['Knockout!', 'Total destruction!'],
  crowd: ['Crowd interference!', 'The crowd fires a hazard!'],
  overtime: ['Overtime! Sudden death!', 'Sudden death activated!'],
  round2: ['Round two! Ready!'],
  finalRound: ['Final round!'],
  repair: ['Pit crew! Make your repairs!'],
  clash: ['Huge clash!'],
};

export class AnnouncerEngine {
  constructor() {
    this.enabled = true;
    this.muted = false;
    this.lastSpokenAt = new Map();
    this.preferredVoice = null;
    this._selectVoice();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.addEventListener?.('voiceschanged', () => this._selectVoice());
    }
  }

  _selectVoice() {
    if (typeof window === 'undefined' || !window.speechSynthesis?.getVoices) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;
    this.preferredVoice =
      voices.find((v) => /en[-_]US/i.test(v.lang) && /david|mark|alex|daniel|google us/i.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      voices[0];
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) this.cancel();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) this.cancel();
  }

  cancel() {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Safe ignore
    }
  }

  announce(key, customText = null, { priority = false, cooldownMs = 2600 } = {}) {
    if (!this.enabled || this.muted) return false;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      return false;
    }
    const now = Date.now();
    const last = this.lastSpokenAt.get(key) || 0;
    if (!priority && now - last < cooldownMs) return false;
    this.lastSpokenAt.set(key, now);

    const options = PHRASES[key];
    const line = customText || (options ? options[Math.floor(Math.random() * options.length)] : String(key));
    try {
      if (priority) window.speechSynthesis.cancel();
      else if (window.speechSynthesis.speaking) return false;

      const utt = new SpeechSynthesisUtterance(line);
      if (this.preferredVoice) utt.voice = this.preferredVoice;
      utt.rate = 1.12;
      utt.pitch = 0.9;
      utt.volume = 0.86;
      window.speechSynthesis.speak(utt);
      return true;
    } catch {
      return false;
    }
  }
}
