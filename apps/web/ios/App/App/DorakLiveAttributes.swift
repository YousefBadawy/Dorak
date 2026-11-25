import ActivityKit
import Foundation

/// Shared by the app (starts and updates the activity) and the DorakLive widget extension (draws it).
/// Add this file to BOTH targets. ContentState matches the server's LiveContent JSON field for field,
/// so APNs `content-state` pushes decode straight into it.
@available(iOS 16.1, *)
public struct DorakLiveAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var ticket: Int
        public var position: Int          // 1 = next in line, 0 = with the doctor
        public var patientsAhead: Int
        public var minutesLeft: Int
        public var etaEpoch: Double       // ms since 1970
        public var leaveInMin: Int?       // nil once the patient is on the way or at the clinic
        public var stage: String          // "waiting" | "next" | "ready"
        public var step: Int              // 0 booked · 1 checked in · 2 doctor
        public var doctorName: String
        public var room: String
        public var floor: String
        public var clinicName: String
        public var updatedAt: Double

        public var eta: Date { Date(timeIntervalSince1970: etaEpoch / 1000) }
        /// After this the system dims the activity until the next update.
        public var staleDate: Date { eta.addingTimeInterval(15 * 60) }
    }

    /// One activity per booking.
    public var entryId: String
}
