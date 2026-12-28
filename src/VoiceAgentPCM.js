// The AudioContext provides 16 kHz mono input. Post a 16 or 40 ms packet at a
// time without routing the microphone to the user's speakers.
class VoiceAgentPCM extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.size = options?.processorOptions?.live ? 512 : 1280;
    this.packet = new ArrayBuffer(this.size);
    this.view = new DataView(this.packet);
    this.offset = 0;
  }
  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;
    for (const sample of channel) {
      const clipped = Math.min(1, Math.max(-1, sample));
      this.view.setInt16(
        this.offset,
        clipped * (clipped < 0 ? 32768 : 32767),
        true,
      );
      this.offset += 2;
      if (this.offset === this.packet.byteLength) {
        this.port.postMessage(this.packet, [this.packet]);
        this.packet = new ArrayBuffer(this.size);
        this.view = new DataView(this.packet);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("forma-voice-pcm", VoiceAgentPCM);
