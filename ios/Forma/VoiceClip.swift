import Foundation

/// A single reply. Match the web coach's 40 ms energy windows and adaptive
/// pause regardless of how the audio driver divides up its buffers.
struct VoiceClip {
    let rate: Int
    private var samples: [Int16] = []
    private var sum: Float = 0
    private var loudWindows = 0
    private var quietWindows = 0
    private var heardSound = false
    private var speechStart = 0
    private var trailingWindows = 12
    var complete: Bool { samples.count >= rate * 8 || (heardSound && quietWindows >= trailingWindows) }

    init?(sampleRate: Double) {
        guard (8000...96000).contains(sampleRate) else { return nil }
        rate = Int(sampleRate.rounded())
        samples.reserveCapacity(rate * 8)
    }

    mutating func append(_ input: UnsafeBufferPointer<Float>) {
        let window = rate / 25
        for sample in input {
            if complete { break }
            let value = sample.isFinite ? min(1, max(-1, sample)) : 0
            samples.append(Int16(value * 32767).littleEndian)
            sum += value * value
            if samples.count.isMultiple(of: window) {
                if sum >= Float(window) * 0.012 * 0.012 {
                    loudWindows += 1
                    quietWindows = 0
                    if !heardSound && loudWindows >= 3 {
                        heardSound = true
                        speechStart = samples.count - 3 * window
                    }
                    if heardSound && samples.count - speechStart - window >= rate * 9 / 10 {
                        trailingWindows = 17
                    }
                } else {
                    loudWindows = 0
                    quietWindows += 1
                }
                sum = 0
            }
        }
    }

    /// PCM16 mono WAV, assembled in memory only when sound was sustained.
    func wav() -> Data? {
        guard heardSound else { return nil }
        let byteCount = samples.count * 2
        var data = Data(capacity: 44 + byteCount)
        func number<T: FixedWidthInteger>(_ value: T) {
            withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) }
        }
        data.append(contentsOf: "RIFF".utf8)
        number(UInt32(36 + byteCount))
        data.append(contentsOf: "WAVEfmt ".utf8)
        number(UInt32(16))
        number(UInt16(1))
        number(UInt16(1))
        number(UInt32(rate))
        number(UInt32(rate * 2))
        number(UInt16(2))
        number(UInt16(16))
        data.append(contentsOf: "data".utf8)
        number(UInt32(byteCount))
        samples.withUnsafeBytes { data.append(contentsOf: $0) }
        return data
    }
}
