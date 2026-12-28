import SwiftUI

struct SetReview: View {
    let session: Workout
    @State private var selection: Int?
    @State private var expanded: Bool?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var rep: MeasuredRep? {
        session.reps.first { $0.number == selection } ?? session.reps.last
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button {
                    session.home()
                } label: {
                    Brand()
                }
                Spacer()
                Button("Done") { session.home() }
                    .font(.headline).frame(minWidth: 54, minHeight: 44)
                    .accessibilityIdentifier("home")
            }.padding(.horizontal, 22).padding(.bottom, 4)
            ScrollView {
                VStack(alignment: .leading, spacing: session.showcase ? 14 : 22) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(session.reps.count == session.goal ? "Set complete" : "Set ended")
                            .font(.largeTitle.bold()).tracking(-0.9).accessibilityIdentifier("setTitle")
                        let count = session.goal == 1 ? "1 rep" : "\(session.reps.count) of \(session.goal) reps"
                        Text(
                            "\(session.demo ? "Simulated " : "")\(session.exercise.name.lowercased())  ·  \(count)"
                        )
                        .font(.subheadline).foregroundStyle(Color.soft)
                    }
                    if session.showcase && session.goal < session.originalGoal && session.showcaseBanked > 0 {
                        VStack(alignment: .leading, spacing: 3) {
                            Label("\(session.originalGoal) → \(session.goal) reps", systemImage: "timer")
                                .font(.headline)
                            Text(
                                "\(session.showcaseSeconds)s requested  ·  \(session.showcaseBanked) reps kept"
                            )
                            .font(.subheadline).foregroundStyle(Color.soft)
                        }
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("agreedPlan")
                    }
                    if let rep {
                        if session.reps.count > 1 { tabs(rep) }
                        details(rep)
                    }
                    if session.showcase {
                        DisclosureGroup {
                            Text(
                                "Sarvam Bulbul voiced the example conversation. Saaras transcribed the athlete and Sarvam 105B interpreted the time limit in advance. During playback, Forma measures the simulated motion, checks the shorter plan and verifies the reply on this device. No camera, microphone, uploads or saved workout."
                            )
                            .font(.footnote).foregroundStyle(Color.soft)
                            .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4)
                        } label: {
                            Text("How this demo works").font(.subheadline).frame(minHeight: 44)
                        }
                        .tint(.soft).foregroundStyle(Color.soft)
                        .accessibilityIdentifier("showcaseInfo")
                    }
                }.padding(22)
            }.scrollBounceBehavior(.basedOnSize)
            Button {
                session.demo ? session.repeatSet() : session.home()
            } label: {
                Label(
                    session.demo ? "Run again" : "Back to studio",
                    systemImage: session.demo ? "arrow.clockwise" : "house")
            }
            .buttonStyle(PrimaryButton())
            .padding(.horizontal, 22).padding(.vertical, 12)
            .accessibilityIdentifier(session.demo ? "repeatSet" : "studio")
        }
    }

    private func tabs(_ rep: MeasuredRep) -> some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(session.reps) { item in
                        Button {
                            selection = item.number
                            expanded = nil
                            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.15)) {
                                reader.scrollTo(item.id, anchor: .center)
                            }
                        } label: {
                            Text("Rep \(item.number)").font(.subheadline.bold())
                                .foregroundStyle(item.id == rep.id ? Color.ink : .white)
                                .padding(.horizontal, 18).frame(minHeight: 44)
                                .background(item.id == rep.id ? Color.lime : .surface, in: Capsule())
                        }.id(item.id)
                            .accessibilityIdentifier("review-\(item.number)")
                            .accessibilityAddTraits(item.id == rep.id ? .isSelected : [])
                    }
                }
            }.onAppear { reader.scrollTo(rep.id, anchor: .trailing) }
        }
    }

    @ViewBuilder private func details(_ rep: MeasuredRep) -> some View {
        let accent: Color = rep.change == "repeated" ? .orange : .lime
        if let label = rep.label, let before = rep.before, let after = rep.after {
            let prior = session.reps.first { $0.id == rep.id - 1 }
            let paired = rep.change == "improved" && prior?.label == label
            let comparison = "\(Int(before.rounded()))° → \(Int(after.rounded()))°"
            VStack(alignment: .leading, spacing: 8) {
                let heading = VStack(alignment: .leading, spacing: 3) {
                    Overline(label).foregroundStyle(Color.soft)
                    Text(comparison)
                        .font(.system(.title, design: .rounded, weight: .bold))
                        .foregroundStyle(accent).accessibilityIdentifier("comparison")
                }
                if session.showcase, paired, let prior, let reference = prior.evidence, let points = rep.evidence,
                    let first = session.replayFrames[prior.number], let second = session.replayFrames[rep.number],
                    !first.isEmpty, !second.isEmpty
                {
                    RepComparison(
                        number: rep.number, aspect: session.aspect, before: first, after: second,
                        beforeStill: reference, afterStill: points, heading: heading
                    ).id(rep.number)
                } else {
                    heading
                    if let points = rep.evidence {
                        // Never fill a missing comparison with an unrelated frame.
                        HStack(spacing: 6) {
                            if paired, let prior, let reference = prior.evidence {
                                evidence(reference, number: prior.number, color: .orange)
                            }
                            evidence(points, number: rep.number, color: accent)
                        }
                    }
                    Text(rep.change == "improved" ? "Improved on this rep" : "Seen on two consecutive reps")
                        .font(.subheadline.bold()).foregroundStyle(accent)
                }
            }.padding(18).background(Color.surface, in: RoundedRectangle(cornerRadius: 22))
        }
        if let text = rep.cue ?? rep.why {
            Text(text).font(.title3.weight(.semibold)).accessibilityIdentifier("summaryCue")
        }
        DisclosureGroup(isExpanded: Binding(get: { expanded ?? (rep.label == nil) }, set: { expanded = $0 })) {
            VStack(alignment: .leading, spacing: 14) {
                if rep.cue != nil, let why = rep.why, why != rep.cue {
                    Text(why).foregroundStyle(Color.soft)
                }
                if let score = rep.score, let lift = rep.lift, let hold = rep.hold, let lower = rep.lower {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 72))], spacing: 12) {
                        metric("Path", "\(Int(score.rounded()))/100")
                        metric("Lift", time(lift))
                        metric("Hold", time(hold))
                        metric("Lower", time(lower))
                    }.padding(.vertical, 14).background(Color.surface, in: RoundedRectangle(cornerRadius: 18))
                    Text("Path measures joint smoothness in 2D. It can’t tell whether a lift was safe.")
                        .font(.footnote).foregroundStyle(Color.soft)
                } else {
                    Text("Counted without a score. The view wasn’t clear enough for timing and path analysis.")
                        .foregroundStyle(Color.soft)
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.top, 12)
        } label: {
            Text(rep.cue == nil ? "Rep details" : (session.showcase ? "Cue, timing & path" : "Why this cue?"))
                .font(.headline).frame(minHeight: 44)
        }
    }

    private func evidence(_ points: [JointPoint], number: Int, color: Color) -> some View {
        VStack(spacing: 3) {
            ZStack {
                StudyGrid()
                Skeleton(points: points, aspect: session.aspect, tint: color)
            }
            .frame(height: session.demo ? 96 : 184)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            Text("Rep \(number)").font(.caption.weight(.medium)).foregroundStyle(Color.soft)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Joint positions on rep \(number)")
    }

    private func time(_ seconds: Double) -> String {
        seconds.formatted(.number.precision(.fractionLength(1...2))) + "s"
    }

    private func metric(_ label: String, _ value: String) -> some View {
        VStack(spacing: 5) {
            Text(label).font(.caption).foregroundStyle(Color.soft)
            Text(value).font(.subheadline.bold()).monospacedDigit().minimumScaleFactor(0.7)
        }.frame(maxWidth: .infinity)
    }
}

// Both examples share the same source cadence and exercise phase. Play only
// the captured overlap, then hold the exact pair selected by the analyzer.
private struct RepComparison<Heading: View>: View {
    let number: Int
    let aspect: CGFloat
    let before, after: [[JointPoint]]
    let beforeStill, afterStill: [JointPoint]
    let heading: Heading
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.scenePhase) private var scenePhase
    @State private var playing = false
    @State private var sample = 0

    var body: some View {
        let layout =
            textSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        layout {
            heading.frame(maxWidth: .infinity, alignment: .leading)
            Button {
                sample = 0
                playing.toggle()
            } label: {
                Label(playing ? "Key frames" : "Replay ½×", systemImage: playing ? "viewfinder" : "play.fill")
                    .font(.footnote.weight(.semibold)).padding(.horizontal, 12).frame(minHeight: 44)
                    .background(.white.opacity(0.09), in: Capsule())
            }
            .foregroundStyle(.white)
            .accessibilityLabel(playing ? "Show measured frames" : "Replay both reps at half speed")
            .accessibilityIdentifier("replayComparison")
        }
        HStack(spacing: 8) {
            panel(playing ? before[sample] : beforeStill, "Rep \(number - 1) · Before", .orange)
            panel(playing ? after[sample] : afterStill, "Rep \(number) · After", .lime)
        }
        .onAppear { playing = !reduceMotion && scenePhase == .active }
        .onChange(of: scenePhase) { _, phase in if phase != .active { playing = false } }
        .onChange(of: reduceMotion) { _, reduced in if reduced { playing = false } }
        .task(id: playing) {
            guard playing else { return }
            // A 40 ms captured frame lasts 80 ms at half speed.
            var next = ContinuousClock.now
            for index in 0..<min(before.count, after.count) {
                guard !Task.isCancelled else { return }
                sample = index
                next += .milliseconds(80)
                do { try await Task.sleep(until: next, clock: .continuous) } catch { return }
            }
            playing = false
        }
    }

    private func panel(_ points: [JointPoint], _ title: String, _ tint: Color) -> some View {
        VStack(spacing: 6) {
            ZStack {
                StudyGrid()
                Skeleton(points: points, aspect: aspect, tint: tint, illustratedMove: .pushup)
                    .offset(y: -8)
            }
            .frame(height: 100)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            Text(title).font(.caption.bold()).foregroundStyle(tint)
        }
    }
}
