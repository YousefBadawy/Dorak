import ActivityKit
import SwiftUI
import WidgetKit

/// Widget extension "DorakLive": the patient's place in line on the lock screen and in the Dynamic Island.
/// Mirrors the in-app island: black "D" tile, #position, a countdown, three bars. White = waiting,
/// orange #FF9500 = you're next, green #34C759 = your turn. No gradients. RTL follows the locale.
@main
struct DorakLiveBundle: WidgetBundle {
    var body: some Widget { DorakLiveWidget() }
}

typealias LiveState = DorakLiveAttributes.ContentState

private let green = Color(red: 52 / 255, green: 199 / 255, blue: 89 / 255)
private let orange = Color(red: 1, green: 149 / 255, blue: 0)
private let track = Color(red: 58 / 255, green: 58 / 255, blue: 60 / 255)

private extension LiveState {
    var ready: Bool { stage == "ready" }
    /// On the black island: white while waiting.
    var islandTone: Color { stage == "ready" ? green : stage == "next" ? orange : .white }
    /// On the white lock screen: black while waiting.
    var lockTone: Color { stage == "ready" ? green : stage == "next" ? orange : .black }
    var place: String { floor.isEmpty ? room : "\(room) · \(floor)" }
}

struct DorakLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DorakLiveAttributes.self) { context in
            LockScreen(s: context.state)
                .activityBackgroundTint(.white)
                .activitySystemActionForegroundColor(.black)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        Logo(size: 24)
                        Text(s.room).font(.system(size: 13, weight: .semibold)).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if !s.ready {
                        Text("live.inLine \(s.position)").font(.system(size: 13, weight: .semibold)).monospacedDigit().foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    Countdown(s: s).font(.system(size: 34, weight: .bold)).foregroundStyle(s.islandTone)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    // the name has its own line so it can never run into the big number
                    VStack(alignment: .leading, spacing: 8) {
                        Steps(step: s.step, tone: s.islandTone, off: track)
                        Text(s.doctorName).font(.system(size: 13)).foregroundStyle(.secondary).lineLimit(1).truncationMode(.tail)
                    }
                }
            } compactLeading: {
                HStack(spacing: 4) {
                    Logo(size: 20)
                    if !s.ready { Text("#\(s.position)").font(.system(size: 13, weight: .semibold)).monospacedDigit() }
                }
            } compactTrailing: {
                Countdown(s: s).font(.system(size: 13, weight: .semibold)).foregroundStyle(s.islandTone).frame(maxWidth: 56)
            } minimal: {
                if s.ready { Text("live.now").font(.system(size: 11, weight: .bold)).foregroundStyle(green) } else { Logo(size: 20) }
            }
            .keylineTint(s.islandTone)
        }
    }
}

/// The lock screen: the same hero as the in-app sheet.
struct LockScreen: View {
    let s: LiveState
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(LocalizedStringKey(s.ready ? "live.ready" : s.stage == "next" ? "live.next" : "live.turnIn"))
                        .font(.system(size: 15)).foregroundStyle(Color(white: 0.42))
                    Countdown(s: s).font(.system(size: 40, weight: .bold)).foregroundStyle(s.lockTone)
                }
                Spacer(minLength: 8)
                VStack(spacing: 2) {
                    Text(s.ready ? s.room : "#\(s.position)").font(.system(size: 22, weight: .bold)).monospacedDigit().lineLimit(1)
                    if !s.ready { Text("live.inLineShort").font(.system(size: 11)).foregroundStyle(Color(white: 0.63)) }
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(.black, in: RoundedRectangle(cornerRadius: 14))
            }
            if let leave = s.leaveInMin, !s.ready {
                Group { if leave > 0 { Text("live.leave \(leave)") } else { Text("live.leaveNow") } }
                    .font(.system(size: 15, weight: .semibold)).foregroundStyle(.black)
            } else {
                Text(s.place).font(.system(size: 15)).foregroundStyle(Color(white: 0.42)).lineLimit(1)
            }
            Steps(step: s.step, tone: s.lockTone, off: Color(white: 0.91))
            HStack {
                Text("live.step.booked"); Spacer(); Text("live.step.in"); Spacer(); Text("live.step.doctor")
            }
            .font(.system(size: 11)).foregroundStyle(Color(white: 0.56))
            Text(s.doctorName).font(.system(size: 13, weight: .medium)).foregroundStyle(.black).lineLimit(1).truncationMode(.tail)
        }
        .padding(16)
    }
}

/// Counts down by itself between pushes; "Now" in green once it's your turn.
struct Countdown: View {
    let s: LiveState
    var body: some View {
        if s.ready {
            Text("live.now")
        } else if s.eta > Date() {
            Text(timerInterval: Date()...s.eta, countsDown: true, showsHours: true).monospacedDigit().multilineTextAlignment(.leading)
        } else {
            Text("live.min \(s.minutesLeft)").monospacedDigit()
        }
    }
}

struct Steps: View {
    let step: Int
    let tone: Color
    let off: Color
    var body: some View {
        HStack(spacing: 4) {
            ForEach(0..<3, id: \.self) { i in
                Capsule().fill(i <= step ? tone : off).frame(height: 4)
            }
        }
    }
}

/// The black "D" tile on a white square (white tile on the island, as in the app).
struct Logo: View {
    var size: CGFloat
    var body: some View {
        Text("D")
            .font(.system(size: size * 0.5, weight: .heavy))
            .foregroundStyle(.black)
            .frame(width: size, height: size)
            .background(.white, in: RoundedRectangle(cornerRadius: size * 0.28))
            .accessibilityLabel("Dorak")
    }
}
