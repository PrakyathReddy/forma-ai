import SwiftUI

extension Color {
    static let lime = Color(red: 211 / 255, green: 250 / 255, blue: 88 / 255)
    static let ink = Color(red: 0.045, green: 0.055, blue: 0.050)
    static let surface = Color(white: 0.112)
    static let soft = Color(white: 0.72)
}

struct PrimaryButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline.weight(.bold))
            .lineLimit(1).minimumScaleFactor(0.55)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 60)
            .contentShape(Capsule())
            .background(Color.lime, in: Capsule())
            .foregroundStyle(Color.ink)
            .opacity(configuration.isPressed ? 0.82 : 1)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.13), value: configuration.isPressed)
    }
}

struct Overline: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased()).font(.caption2.bold()).tracking(1.6)
    }
}

struct Brand: View {
    var body: some View {
        HStack(spacing: 7) {
            Canvas { context, size in
                context.scaleBy(x: size.width / 40, y: size.height / 40)
                var p = Path()
                p.move(to: CGPoint(x: 1, y: 36))
                p.addLine(to: CGPoint(x: 12.5, y: 7))
                p.addQuadCurve(to: CGPoint(x: 17, y: 4), control: CGPoint(x: 13.6, y: 4))
                for point in [(40.0, 4.0), (36.6, 12.4), (20, 12.4), (10.6, 36)] {
                    p.addLine(to: CGPoint(x: point.0, y: point.1))
                }
                p.closeSubpath()
                p.move(to: CGPoint(x: 14.5, y: 36))
                for point in [(22.0, 16.5), (35, 16.5), (31.7, 25), (27, 25), (22.8, 36)] {
                    p.addLine(to: CGPoint(x: point.0, y: point.1))
                }
                p.closeSubpath()
                context.fill(p, with: .color(.lime))
            }.frame(width: 29, height: 29)
            HStack(spacing: 0) {
                Text("Forma").foregroundStyle(.white)
                Text("AI").foregroundStyle(Color.lime)
            }.font(.title2.weight(.heavy)).tracking(-1)
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .lineLimit(1).fixedSize()
        .accessibilityElement(children: .ignore).accessibilityLabel("Forma AI")
    }
}

@main
struct FormaApp: App {
    @Environment(\.scenePhase) private var phase
    @State private var session = Workout()
    @State private var options = SetOptions.initial
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color.ink.ignoresSafeArea()
                switch session.stage {
                case .home: Studio(session: session, options: $options)
                case .review: SetReview(session: session)
                default: LiveSet(session: session)
                }
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: session.stage == .review)
            .preferredColorScheme(.dark)
            .tint(.lime)
            .onChange(of: phase) { _, phase in
                if phase == .background { session.background() }
            }
        }
    }
}

struct Help: View {
    var body: some View {
        List {
            Section("Setup") {
                Text(
                    "Prop your phone upright. Make sure only you are in view. Choose an exercise and check the camera angle. Wait for Tracking before your first rep. Each full cycle counts once."
                )
                Text(
                    "Live camera tracking is experimental. A poor view can miss reps. If tracking drops, return to the start position."
                )
            }
            Section("Hold for about a second") {
                Label("V sign to check in, or pause with voice off", systemImage: "hand.raised.fingers.spread")
                Label("Thumbs up to resume", systemImage: "hand.thumbsup")
                Label("Thumbs down to end the set", systemImage: "hand.thumbsdown")
                Text(
                    "Release between signals. While Listening, ask “Why did you say that?”, “Was that better?” or “How many left?” Say “continue” to resume or “stop” to finish."
                )
            }
            Section("Your data") {
                Text(
                    "MediaPipe processes your movements on this iPhone. Joint positions and rep details stay in memory for this set. Video stays on this device. MediaPipe may send performance and diagnostic data to Google. Voice uses Sarvam through Forma’s server. You can switch voice off in the studio."
                )
                Text(
                    "This iPhone build keeps your settings. Workout results are cleared when you leave the review. Use Forma on the web for synced plans and history."
                )
                Link("Open Forma on the web", destination: URL(string: "https://forma.beyondmatter.ai/")!)
            }
        }
    }
}
struct SetOptions {
    var exercise: Exercise = .pushup
    var reps = 3
    var language = "en-IN"
    var voice = true
    var simulated = true
    var guided = false

    // The simulator is a zero-setup test environment. Its transient choices
    // never replace the person's live workout preferences.
    static var initial: Self {
        #if targetEnvironment(simulator)
            return Self(guided: true)
        #else
            let stored = UserDefaults.standard
            return Self(
                exercise: Exercise(rawValue: stored.integer(forKey: "exercise")) ?? .squat,
                reps: min(30, max(1, stored.object(forKey: "reps") as? Int ?? 10)),
                language: stored.string(forKey: "language") ?? "en-IN",
                voice: stored.object(forKey: "voice") as? Bool ?? true,
                simulated: false
            )
        #endif
    }

    func save() {
        guard !simulated else { return }
        let stored = UserDefaults.standard
        stored.set(exercise.id, forKey: "exercise")
        stored.set(reps, forKey: "reps")
        stored.set(language, forKey: "language")
        stored.set(voice, forKey: "voice")
    }

    var target: String { reps == 1 ? "1 rep" : "\(reps) reps" }

    var description: String {
        if guided { return "English + తెలుగు  ·  About 45 sec" }
        return simulated
            ? "\(target)  ·  About \(Int((Double(reps) * 3.72).rounded())) sec" : "\(target)  ·  \(exercise.view)"
    }
}

struct Studio: View {
    let session: Workout
    @Binding var options: SetOptions
    @State private var editing = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        GeometryReader { bounds in
            VStack(spacing: 0) {
                HStack {
                    Brand()
                    Spacer()
                    Button {
                        editing = true
                    } label: {
                        Label("Edit set", systemImage: "slider.horizontal.3")
                            .font(.subheadline.weight(.semibold))
                            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                            .lineLimit(1).minimumScaleFactor(0.7)
                            .padding(.horizontal, 15)
                            .frame(minHeight: 44)
                            .background(Color.white.opacity(0.08), in: Capsule())
                    }.foregroundStyle(.white).accessibilityIdentifier("editSet")
                }.padding(.horizontal, 22).padding(.vertical, 6)
                GeometryReader { body in
                    ScrollView {
                        VStack(spacing: 0) {
                            Spacer(minLength: 0)
                            guide(size: body.size)
                            VStack(spacing: 8) {
                                Text(options.guided ? "Push-up coaching" : options.exercise.name)
                                    .font(.system(.largeTitle, design: .default, weight: .bold))
                                    .tracking(-0.95)
                                    .multilineTextAlignment(.center)
                                    .lineLimit(2).minimumScaleFactor(0.62)
                                    .accessibilityIdentifier("exerciseName")
                                Text(
                                    textSize.isAccessibilitySize && options.simulated && !options.guided
                                        ? options.target : options.description
                                )
                                .font(.body.weight(.medium))
                                .multilineTextAlignment(.center)
                                .foregroundStyle(Color.soft)
                                .accessibilityIdentifier("setTarget")
                                if !options.simulated {
                                    Text(options.exercise.setup)
                                        .multilineTextAlignment(.center)
                                        .font(.footnote).foregroundStyle(Color.soft)
                                        .padding(.top, 6)
                                }
                            }
                            .padding(.horizontal, 22)
                            .padding(.top, 10)
                            Spacer(minLength: 16)
                        }
                        .frame(minHeight: body.size.height)
                    }
                    .scrollBounceBehavior(.basedOnSize)
                }
                VStack(spacing: 15) {
                    Button {
                        if options.guided {
                            session.startShowcase()
                        } else {
                            session.start(
                                options.exercise, target: options.reps, language: options.language,
                                voiceOn: options.voice, simulated: options.simulated)
                        }
                    } label: {
                        Label(
                            options.guided
                                ? "Start test workout"
                                : (options.simulated ? "Start test set" : "Start hands-free workout"),
                            systemImage: "play.fill")
                    }.buttonStyle(PrimaryButton()).accessibilityIdentifier("startWorkout")
                    Text(
                        options.guided
                            ? "Simulated workout with audio. No camera or mic."
                            : options.simulated
                                ? "Runs automatically. No camera or mic needed."
                                : "Wait for Tracking before your first rep."
                    )
                    .multilineTextAlignment(.center).font(.footnote).foregroundStyle(Color.soft)
                }
                .padding(.horizontal, 22).padding(.top, 6).padding(.bottom, bounds.size.height < 670 ? 6 : 20)
            }
        }
        .sheet(isPresented: $editing) {
            EditSet(draft: options) { choice in
                choice.save()
                options = choice
            }
        }
    }

    private func guide(size: CGSize) -> some View {
        let scale: CGFloat = textSize.isAccessibilitySize ? 0.44 : (options.simulated ? 0.69 : 0.56)
        let height = min(size.height * scale, size.width * 1.08)
        return ZStack {
            RadialGradient(
                colors: [
                    Color(red: 0.18, green: 0.23, blue: 0.145),
                    Color(red: 0.105, green: 0.133, blue: 0.101),
                    .ink,
                ], center: .center, startRadius: 0, endRadius: size.width * 0.65
            )
            .frame(width: size.width * 1.4, height: size.width * 1.4)
            Image("move\(options.exercise.id)")
                .resizable().scaledToFit()
                .frame(width: size.width, height: height)
                .scaleEffect(options.exercise == .pushup ? 1.16 : 1)
                .offset(y: options.exercise == .pushup ? -height * 0.09 : -height * 0.035)
                .id(options.exercise)
                .transition(.opacity)
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.22), value: options.exercise)
        .frame(width: size.width, height: height)
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }
}

private struct EditSet: View {
    @State var draft: SetOptions
    let save: (SetOptions) -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                #if !targetEnvironment(simulator)
                    Picker("Mode", selection: $draft.simulated) {
                        Text("Camera").tag(false)
                        Text("Test set").tag(true)
                    }.pickerStyle(.segmented)
                #endif
                #if targetEnvironment(simulator)
                    Section {
                        Button {
                            draft.guided = true
                            draft.exercise = .pushup
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "waveform").font(.title2).frame(width: 54)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text("Guided workout").foregroundStyle(.white).bold()
                                    Text("English + తెలుగు  ·  45 sec").font(.caption).foregroundStyle(Color.soft)
                                }
                                Spacer()
                                if draft.guided {
                                    Image(systemName: "checkmark.circle.fill").font(.title3)
                                }
                            }.frame(minHeight: 50).contentShape(Rectangle())
                        }.accessibilityIdentifier("guidedWorkout")
                            .accessibilityAddTraits(draft.guided ? .isSelected : [])
                    }
                #endif
                Section(draft.simulated ? "Custom set" : "Exercise") {
                    ForEach(Exercise.allCases) { exercise in
                        Button {
                            draft.guided = false
                            draft.exercise = exercise
                        } label: {
                            HStack(spacing: 12) {
                                Image("move\(exercise.id)").resizable().scaledToFit()
                                    .frame(width: 54, height: 52).accessibilityHidden(true)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(exercise.name).foregroundStyle(.white)
                                    if !draft.simulated {
                                        Text(exercise.view + "  ·  " + exercise.gear)
                                            .font(.caption).foregroundStyle(Color.soft)
                                    }
                                }
                                Spacer(minLength: 0)
                                if !draft.guided && draft.exercise == exercise {
                                    Image(systemName: "checkmark.circle.fill").font(.title3)
                                }
                            }.frame(minHeight: 52).contentShape(Rectangle())
                        }.accessibilityIdentifier("move-\(exercise.id)")
                            .accessibilityAddTraits(
                                !draft.guided && exercise == draft.exercise ? .isSelected : [])
                    }
                }
                if !draft.guided {
                    Section {
                        HStack {
                            Text("Reps")
                            Spacer()
                            Button {
                                draft.reps = max(1, draft.reps - 1)
                            } label: {
                                Image(systemName: "minus").frame(width: 44, height: 44)
                            }.accessibilityLabel("Decrease reps").disabled(draft.reps <= 1)
                            Text("\(draft.reps)").font(.title3.bold()).monospacedDigit()
                                .frame(minWidth: 34).accessibilityIdentifier("repTarget")
                            Button {
                                draft.reps = min(30, draft.reps + 1)
                            } label: {
                                Image(systemName: "plus").frame(width: 44, height: 44)
                            }.accessibilityLabel("Increase reps").disabled(draft.reps >= 30)
                        }.buttonStyle(.borderless)
                        if !draft.simulated { Toggle("Voice coach", isOn: $draft.voice) }
                        Picker("Coaching language", selection: $draft.language) {
                            ForEach(CoachingLanguage.options) { language in
                                Text(language.name).tag(language.id)
                            }
                        }.accessibilityIdentifier("language")
                    } footer: {
                        if !draft.simulated && draft.voice {
                            Text(
                                "Spoken cues use Sarvam. A V sign or Ask starts a short reply window. Only sound during that window is sent for transcription."
                            )
                        }
                    }
                }
                if !draft.simulated {
                    NavigationLink("How to use hands-free controls") { Help().navigationTitle("Hands-free") }
                }
            }
            .navigationTitle("Edit set")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.accessibilityIdentifier("cancelChanges")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        save(draft)
                        dismiss()
                    }.accessibilityIdentifier("applyChanges")
                }
            }
        }
    }
}
