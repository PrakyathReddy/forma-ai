import SwiftUI

/// All dialogue is captioned. The chart, held frames, and proposed target
/// come from the current run, never from a screenshot of a successful one.
struct GuidedStage: View {
    let session: Workout
    let guide: GuidedSet
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var moment: GuidedMoment { guide.moment }
    private var rep: MeasuredRep? { session.reps.last }
    private var planning: Bool { [.limit, .offer, .yes].contains(moment) }
    private var comparing: Bool { [.better, .progress, .finish].contains(moment) }
    private var dataOnly: Bool { moment == .retry || (moment == .welcome && rep != nil) }
    private var accent: Color { moment.athlete ? .cyan : .lime }
    private var paused: Bool { session.stage == .paused }
    private var phase: String {
        switch session.reading?.phase {
        case "lower": "Lowering"
        case "lift": "Lifting"
        case "ready": "Ready"
        default: "Checking view"
        }
    }

    var body: some View {
        GeometryReader { bounds in
            let short = bounds.size.height < 555 || textSize.isAccessibilitySize
            ScrollView {
                VStack(spacing: short ? 12 : 20) {
                    ZStack {
                        Color(white: 0.083)
                        StudyGrid()
                        if planning {
                            plan
                        } else {
                            movement
                        }
                    }
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .frame(height: max(238, bounds.size.height * (short ? 0.49 : 0.57)))
                    .clipShape(RoundedRectangle(cornerRadius: 24))
                    .animation(reduceMotion ? nil : .easeOut(duration: 0.22), value: planning)
                    transcript
                    Spacer(minLength: 0)
                }
                .frame(minHeight: bounds.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        ProgressView(value: guide.progress).tint(.lime)
            .accessibilityLabel("Demo progress")
    }

    private var callout: String {
        if paused { return "Paused" }
        if moment.moving { return phase }
        if comparing { return "Rep 3  ·  Follow-up" }
        if replaying { return "Rep 2  ·  Replay ½×" }
        return "Rep 2  ·  Key frame"
    }

    private var replaying: Bool {
        !reduceMotion && moment == .evidence && guide.elapsed <= 108
    }

    private var pose: [JointPoint] {
        if moment.moving { return session.points }
        if replaying, let frames = guide.replay[2], frames.indices.contains(guide.elapsed / 2) {
            return frames[guide.elapsed / 2]
        }
        return rep?.evidence ?? []
    }

    private var movement: some View {
        let tint: Color = moment.moving || comparing ? .lime : .orange
        return ZStack {
            if comparing, session.reps.count == 3, let previous = session.reps[1].evidence {
                Skeleton(points: previous, aspect: session.aspect, tint: .orange)
                    .opacity(0.52).offset(y: -36)
            }
            Skeleton(
                points: pose, aspect: session.aspect, tint: tint, illustratedMove: .pushup,
                highlightAlignment: !moment.moving
            )
            .offset(y: -36)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Label(callout, systemImage: paused ? "pause.fill" : (moment.moving ? "viewfinder" : "scope"))
                        .foregroundStyle(tint)
                    Spacer()
                    if guide.banked > 0 && moment == .retry {
                        Text("New goal  ·  \(guide.remainingTime)s left").foregroundStyle(Color.lime)
                    }
                }.font(.subheadline.bold())
                Spacer()
                HStack(alignment: .bottom) {
                    HStack(alignment: .lastTextBaseline, spacing: 4) {
                        Text("\(session.reps.count)").font(.system(size: 54, weight: .black, design: .rounded))
                            .foregroundStyle(Color.lime).accessibilityIdentifier("count")
                        Text("/ \(session.goal)").font(.title2.bold())
                            .accessibilityIdentifier("target")
                    }.monospacedDigit()
                    Spacer()
                    if moment.moving {
                        if let angle = session.reading?.angle {
                            measure("Elbow", "\(Int(angle.rounded()))°", .white)
                        }
                    } else if let current = rep?.after, let before = rep?.before {
                        let change =
                            comparing
                            ? "\(Int(before.rounded()))° → \(Int(current.rounded()))°"
                            : "\(Int(current.rounded()))°"
                        measure("Body-line shift", change, tint)
                    }
                }
                if moment.moving {
                    AngleTrace(values: session.angles)
                } else if comparing {
                    HStack {
                        Label("Rep 2", systemImage: "circle.fill").foregroundStyle(.orange)
                        Label("Rep 3", systemImage: "circle.fill").foregroundStyle(Color.lime)
                    }.font(.caption.bold())
                } else {
                    Text("Same shift on both reps").font(.subheadline.weight(.medium)).foregroundStyle(Color.soft)
                }
            }
            .padding(18)
            .shadow(color: .black, radius: 4)
        }
    }

    private func measure(_ title: String, _ value: String, _ color: Color) -> some View {
        VStack(alignment: .trailing, spacing: 2) {
            Overline(title).foregroundStyle(Color.soft)
            Text(value).font(.title.bold()).foregroundStyle(color).monospacedDigit()
        }
    }

    private var plan: some View {
        let offer = guide.proposal
        let count = session.reps.count
        return VStack(alignment: .leading, spacing: 16) {
            HStack {
                Label(
                    paused ? "Paused" : (offer == nil ? "Time request" : "Proposed finish"),
                    systemImage: paused ? "pause.fill" : "timer"
                ).foregroundStyle(Color.lime)
                Spacer()
                Text("\(guide.remainingTime)s").monospacedDigit()
            }.font(.subheadline.bold())
            Spacer(minLength: 0)
            HStack(alignment: .lastTextBaseline, spacing: 8) {
                Text("\(session.originalGoal)")
                    .foregroundStyle(offer == nil ? Color.white : Color.soft)
                if let offer {
                    Text("→ \(offer.target)").foregroundStyle(Color.lime)
                }
                Text("reps").font(.title3.bold())
            }.font(.system(size: 52, weight: .bold, design: .rounded))
                .accessibilityIdentifier("proposedGoal")
            HStack(spacing: 6) {
                ForEach(1...session.originalGoal, id: \.self) { i in
                    let done = i <= count
                    let next = i > count && i <= (offer?.target ?? count)
                    ZStack {
                        Circle().fill(done ? Color.lime : .white.opacity(0.08))
                        Circle().stroke(next ? Color.lime : .clear, lineWidth: 2)
                        if done {
                            Image(systemName: "checkmark").font(.caption.bold()).foregroundStyle(Color.ink)
                        } else {
                            Text("\(i)").font(.caption.bold()).foregroundStyle(next ? Color.lime : Color.soft)
                        }
                    }.aspectRatio(1, contentMode: .fit).opacity(offer != nil && !done && !next ? 0.36 : 1)
                }
            }.accessibilityHidden(true)
            Text(
                offer.map { "\($0.banked) kept  ·  \($0.remaining) more proposed" }
                    ?? "\(count) done  ·  \(session.goal - count) left"
            )
            .font(.headline).accessibilityIdentifier("banked")
            Spacer(minLength: 0)
            Text(
                offer == nil
                    ? "Counting paused" : (moment == .yes ? "Athlete’s reply" : "Awaiting athlete’s reply")
            )
            .font(.subheadline.weight(.medium)).foregroundStyle(Color.soft)
        }.padding(20)
    }

    private var transcript: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 7) {
                Image(
                    systemName: dataOnly ? "chart.xyaxis.line" : (moment.athlete ? "person.wave.2" : "waveform"))
                Text(moment.athlete ? "Athlete" : "Forma")
                Spacer()
                Text(dataOnly ? "On device" : (guide.captionsOnly ? "Captions only" : "Recorded · Sarvam"))
                    .font(.caption.weight(.medium)).foregroundStyle(Color.soft)
            }.font(.subheadline.bold()).foregroundStyle(accent).dynamicTypeSize(...DynamicTypeSize.xxLarge)
            Text(caption)
                .font(.title3.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("line-" + moment.rawValue)
            if let translation {
                Text(translation).font(.body).foregroundStyle(Color.soft)
                    .accessibilityIdentifier("translation")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 4)
    }

    private var caption: String {
        switch moment {
        case .welcome:
            if let rep = session.reps.first, let lower = rep.lower, let lift = rep.lift {
                return "Rep \(rep.number)  ·  \(lower.formatted())s down, \(lift.formatted())s up."
            }
            return "Eight push-ups. I’ll watch your form."
        case .cue: return rep?.cue ?? ""
        case .why: return guide.replies.why
        case .evidence:
            guard let shift = rep?.after else { return "" }
            return
                "On both reps, your body line shifted by \(Int(shift.rounded()))°. Watch the line from shoulder to ankle."
        case .limit: return guide.replies.limit
        case .offer: return "Two reps already count. Shall we finish with just one more?"
        case .yes: return guide.replies.yes
        case .retry: return "Agreed. \(guide.banked) reps kept, one more to go."
        case .better: return guide.replies.better
        case .progress: return rep?.progress ?? ""
        case .finish: return "Three push-ups complete. That’s your shorter set."
        }
    }

    private var translation: String? {
        switch moment {
        case .why: "Why did you say that?"
        case .limit: "I only have \(guide.replies.seconds) seconds left."
        case .yes: "Okay."
        case .better: "Was that better?"
        default: nil
        }
    }
}
