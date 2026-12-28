import SwiftUI

struct Skeleton: View {
    let points: [JointPoint]
    let aspect: CGFloat
    var mirror = false
    var tint: Color = .lime
    var illustratedMove: Exercise?
    var highlightAlignment = false

    var body: some View {
        Canvas { context, size in
            let scale = min(size.width / aspect, size.height)
            let width = scale * aspect
            func position(_ i: Int) -> CGPoint? {
                guard points.indices.contains(i), points[i].visibility > 0.55 else { return nil }
                let p = points[i]
                return CGPoint(
                    x: size.width / 2 + (mirror ? 0.5 - p.x : p.x - 0.5) * width,
                    y: size.height / 2 + (p.y - 0.5) * scale)
            }
            let links = [
                (11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23),
                (12, 24), (23, 24), (23, 25), (25, 27), (24, 26), (26, 28),
            ]
            let stroke = max(2, min(4, size.width / 110))
            func segment(_ a: CGPoint, _ b: CGPoint, color: Color, weight: CGFloat) {
                var p = Path()
                p.move(to: a)
                p.addLine(to: b)
                context.stroke(p, with: .color(color), style: StrokeStyle(lineWidth: weight, lineCap: .round))
            }
            func dot(_ center: CGPoint, _ radius: CGFloat, _ color: Color) {
                let rect = CGRect(
                    x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2)
                context.fill(Path(ellipseIn: rect), with: .color(color))
            }
            if let move = illustratedMove, var shoulder = position(11), var hip = position(23) {
                // Head and limb silhouettes are confined to the illustrated example.
                if move == .press, let otherShoulder = position(12), let otherHip = position(24) {
                    shoulder = CGPoint(
                        x: (shoulder.x + otherShoulder.x) / 2, y: (shoulder.y + otherShoulder.y) / 2)
                    hip = CGPoint(x: (hip.x + otherHip.x) / 2, y: (hip.y + otherHip.y) / 2)
                }
                let head = CGPoint(
                    x: shoulder.x + 0.35 * (shoulder.x - hip.x),
                    y: shoulder.y + 0.35 * (shoulder.y - hip.y))
                segment(head, shoulder, color: .white.opacity(0.25), weight: 4 * stroke)
                dot(head, 4.3 * stroke, .white.opacity(0.85))
                // Extend the guide to the planted foot while keeping actual
                // measurement points limited to the tracked joints.
                for i in [27, 28] {
                    if let foot = position(i) {
                        let horizontal = move == .pushup
                        let direction: CGFloat = move == .press && i == 28 ? -1 : 1
                        let toe = CGPoint(
                            x: foot.x + (horizontal ? -3 : direction * 5) * stroke,
                            y: foot.y + (horizontal ? 5 : 1) * stroke)
                        segment(foot, toe, color: .white.opacity(0.38), weight: 2.8 * stroke)
                    }
                }
                if move == .pushup, let ankle = position(27) {
                    var line = Path()
                    line.move(to: ankle)
                    line.addLine(to: shoulder)
                    if highlightAlignment {
                        var gap = line
                        gap.addLine(to: hip)
                        gap.closeSubpath()
                        context.fill(gap, with: .color(tint.opacity(0.24)))
                        dot(hip, stroke * 5, tint.opacity(0.19))
                    }
                    context.stroke(
                        line, with: .color(.white.opacity(highlightAlignment ? 0.98 : 0.6)),
                        style: StrokeStyle(lineWidth: 1.5, dash: [5, 5]))
                }
            }
            for (i, j) in links {
                guard let a = position(i), let b = position(j) else { continue }
                if illustratedMove != nil {
                    let torso = i == 11 && j == 23 || i == 12 && j == 24
                    let fill = i % 2 == 0 ? 0.11 : 0.22
                    segment(
                        a, b, color: .white.opacity(fill),
                        weight: stroke * (torso ? 10 : i == 23 || i == 24 ? 6 : 4))
                }
                segment(a, b, color: .black.opacity(0.5), weight: stroke + 2)
                segment(a, b, color: tint, weight: stroke)
            }
            for i in [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] {
                guard let center = position(i) else { continue }
                dot(center, stroke * 1.9, .ink)
                dot(center, stroke * 1.25, i == 23 || i == 24 ? tint : .white)
            }
        }.clipped().accessibilityHidden(true)
    }
}

struct StudyGrid: View {
    var body: some View {
        Canvas { context, size in
            var path = Path()
            for x in stride(from: 0.0, through: size.width, by: 24.0) {
                path.move(to: CGPoint(x: x, y: 0))
                path.addLine(to: CGPoint(x: x, y: size.height))
            }
            for y in stride(from: 0.0, through: size.height, by: 24.0) {
                path.move(to: CGPoint(x: 0, y: y))
                path.addLine(to: CGPoint(x: size.width, y: y))
            }
            context.stroke(path, with: .color(.white.opacity(0.06)), lineWidth: 0.7)
        }
        .background(
            RadialGradient(
                colors: [Color.lime.opacity(0.12), .clear], center: .center,
                startRadius: 0, endRadius: 220)
        )
        .accessibilityHidden(true)
    }
}

struct AngleTrace: View {
    let values: [Double]
    var body: some View {
        Canvas { context, size in
            guard values.count > 1 else { return }
            var path = Path()
            for (index, value) in values.enumerated() {
                let p = CGPoint(x: size.width * Double(index) / 109, y: size.height * (1 - value / 180))
                if index == 0 { path.move(to: p) } else { path.addLine(to: p) }
            }
            context.stroke(path, with: .color(.lime), lineWidth: 2)
        }.frame(height: 36).accessibilityHidden(true)
    }
}

struct LiveSet: View {
    let session: Workout
    @Environment(\.dynamicTypeSize) private var textSize
    private var paused: Bool { session.stage == .paused || session.stage == .checkIn }
    private var waiting: Bool { session.stage == .suspended }
    private var showingEvidence: Bool { paused && session.reps.last?.evidence != nil && !session.demo }
    private var status: String {
        if session.listening { return "Listening" }
        switch session.stage {
        case .checkIn: return session.isAnswering ? "Coach" : "Check-in"
        case .starting: return "Starting"
        case .suspended: return session.demo ? "Test paused" : "Camera off"
        case .paused: return "Paused"
        default:
            if session.demo { return "Simulated" }
            return session.reading?.ready == true ? "Tracking" : "Setup"
        }
    }

    var body: some View {
        GeometryReader { bounds in
            let scale: CGFloat = textSize.isAccessibilitySize ? 0.39 : (session.demo ? 0.48 : 0.51)
            VStack(spacing: 12) {
                header
                if let guide = session.guide, !waiting {
                    GuidedStage(session: session, guide: guide)
                } else {
                    ScrollView {
                        VStack(spacing: 16) {
                            stage
                                .frame(height: max(240, bounds.size.height * scale))
                                .clipShape(RoundedRectangle(cornerRadius: 24))
                            AngleTrace(values: session.angles).padding(.horizontal, 6)
                            Text(session.message)
                                .font(.title3.weight(.semibold)).multilineTextAlignment(.center)
                                .frame(maxWidth: .infinity, minHeight: 56)
                                .accessibilityIdentifier("cue")
                            if !session.demo {
                                Text(instructions).font(.footnote).foregroundStyle(Color.soft)
                                    .multilineTextAlignment(.center)
                            }
                        }
                    }.scrollBounceBehavior(.basedOnSize)
                }
                controls
            }.padding(.horizontal, 20).padding(.bottom, 12)
        }
        .sensoryFeedback(.impact(weight: .light), trigger: session.reps.count) { _, current in
            !session.demo && current > 0
        }
    }

    private var header: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                Overline(
                    session.showcase ? "Simulated workout" : (session.demo ? "Test set" : session.exercise.view)
                ).foregroundStyle(
                    Color.lime)
                Text(session.exercise.name).font(.title2.bold()).lineLimit(2)
            }
            Spacer()
            if let guide = session.guide, !waiting, !guide.captionsOnly {
                Button {
                    guide.toggleSound(paused: paused)
                } label: {
                    Image(systemName: guide.muted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                        .frame(width: 44, height: 44).background(Color.surface, in: Circle())
                }
                .foregroundStyle(.white)
                .accessibilityLabel(guide.muted ? "Unmute demo" : "Mute demo")
                .accessibilityIdentifier("demoSound")
            }
            if session.audio {
                Button {
                    session.mute()
                } label: {
                    Image(systemName: "speaker.wave.2.fill").frame(width: 44, height: 44)
                }.accessibilityLabel("Mute coach and microphone")
            }
            Button {
                session.finish()
            } label: {
                Image(systemName: "xmark").font(.headline)
                    .frame(width: 44, height: 44).background(Color.surface, in: Circle())
            }.foregroundStyle(.white).accessibilityLabel("End set").accessibilityIdentifier("endSet")
        }
    }
    private var stage: some View {
        ZStack {
            Color(white: 0.083)
            if session.demo || waiting || showingEvidence {
                StudyGrid()
            } else {
                CameraPreview(session: session.camera.session)
            }
            if waiting {
                Image(systemName: session.demo ? "pause.circle" : "camera.fill")
                    .font(.largeTitle).foregroundStyle(Color.soft)
            } else if showingEvidence, let rep = session.reps.last, let evidence = rep.evidence {
                Skeleton(
                    points: evidence, aspect: session.aspect,
                    tint: rep.change == "improved" ? .lime : .orange
                )
                .padding(.vertical, 30)
            } else {
                Skeleton(
                    points: session.points, aspect: session.aspect, mirror: !session.demo,
                    illustratedMove: session.demo ? session.exercise : nil
                )
                .offset(y: session.demo && session.exercise == .pushup ? -24 : 0)
            }
            VStack {
                HStack {
                    Label(status, systemImage: session.listening ? "mic.fill" : "circle.fill")
                        .foregroundStyle(session.listening ? Color.orange : .lime)
                        .font(.caption.bold())
                        .padding(10).background(.black.opacity(0.72), in: Capsule())
                    Spacer()
                    if showingEvidence {
                        Text("Rep \(session.reps.count)  ·  Replay").font(.caption.bold())
                    }
                }
                Spacer()
                HStack(alignment: .bottom) {
                    HStack(alignment: .lastTextBaseline, spacing: 4) {
                        Text("\(session.reps.count)").font(
                            .system(size: 58, weight: .black, design: .rounded)
                        )
                        .foregroundStyle(Color.lime).contentTransition(.numericText()).animation(
                            .easeOut(duration: 0.15), value: session.reps.count
                        ).accessibilityIdentifier("count")
                        Text("/ \(session.goal)").font(.title2.bold())
                    }.monospacedDigit()
                    Spacer()
                    if let angle = session.reading?.angle {
                        VStack(alignment: .trailing) {
                            Overline(session.exercise.joint)
                            Text("\(Int(angle.rounded()))°").font(.title.bold()).monospacedDigit()
                        }
                    }
                }
                .shadow(color: .black, radius: 4)
            }.padding(16).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        }
    }
    private var instructions: String {
        if waiting { return session.reps.isEmpty ? "" : "Reps already counted are kept." }
        if session.audio && !session.canAnswer && session.stage == .active {
            return "Check-ins need microphone access in Settings. V sign to pause."
        }
        if session.stage == .checkIn { return "Ask about the last rep, say “continue” or say “stop”." }
        if paused { return session.demo ? "Resume to continue the set" : "Thumbs up to resume  ·  Thumbs down to finish" }
        if session.canAnswer { return session.listening ? "Ask a question or say “stop”." : "Speak when Listening appears." }
        if session.demo { return "Simulated movement" }
        if session.reading?.ready != true {
            return "Stay alone in frame. Wait for Tracking before the first rep."
        }
        return (session.canAnswer ? "V sign to ask" : "V sign to pause") + "  ·  Thumbs down to finish"
    }

    @ViewBuilder private var controls: some View {
        if waiting && session.demo {
            Button("Back to studio") { session.home() }.buttonStyle(PrimaryButton())
        } else if waiting {
            HStack {
                Button("Try again") { session.resume() }.buttonStyle(PrimaryButton())
                if session.reps.isEmpty {
                    Button("Back to studio") { session.home() }.frame(minHeight: 50)
                } else {
                    Button("Review set") { session.finish() }.frame(minHeight: 50)
                }
            }
            if session.message.contains("Settings") {
                Link("Open Settings", destination: URL(string: UIApplication.openSettingsURLString)!)
            }
        } else if session.stage == .starting {
            ProgressView().frame(height: 56)
        } else {
            HStack(spacing: 12) {
                Button {
                    paused ? session.resume() : session.pause()
                } label: {
                    Label(paused ? "Resume" : "Pause", systemImage: paused ? "play.fill" : "pause.fill")
                }.buttonStyle(PrimaryButton()).accessibilityIdentifier("pauseResume")
                if session.canAnswer && session.stage != .checkIn {
                    Button {
                        session.ask()
                    } label: {
                        Label("Ask", systemImage: "waveform")
                            .font(.headline).frame(maxWidth: .infinity, minHeight: 56)
                            .background(Color.surface, in: Capsule())
                    }
                }
            }
        }
    }
}
