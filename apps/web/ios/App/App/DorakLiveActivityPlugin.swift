import ActivityKit
import Capacitor
import Foundation

/// The live queue on the lock screen and in the Dynamic Island (ActivityKit). JS calls start / update / end;
/// the activity's push token is sent to the API (`liveToken` event) so the server can update it with
/// APNs `liveactivity` pushes while the app is closed.
@objc(DorakLiveActivityPlugin)
public class DorakLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DorakLiveActivityPlugin"
    public let jsName = "DorakLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setEnabled", returnType: CAPPluginReturnPromise),
    ]
    private var watching = Set<String>()

    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled, "platform": "ios"])
        } else {
            call.resolve(["available": false, "platform": "ios"])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve(["started": false]) }
        guard let entryId = call.getString("entryId"), let state = Self.decode(call.getObject("state")) else { return call.reject("bad_state") }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return call.resolve(["started": false]) }
        Task {
            let content = ActivityContent(state: state, staleDate: state.staleDate)
            // one activity per booking: reuse it when the visit screen opens again
            if let running = Activity<DorakLiveAttributes>.activities.first(where: { $0.attributes.entryId == entryId }) {
                await running.update(content)
                self.watchToken(running)
                return call.resolve(["started": true, "id": running.id])
            }
            do {
                let activity = try Activity.request(attributes: DorakLiveAttributes(entryId: entryId), content: content, pushType: .token)
                self.watchToken(activity)
                call.resolve(["started": true, "id": activity.id])
            } catch {
                call.reject("start_failed", nil, error)
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        guard let entryId = call.getString("entryId"), let state = Self.decode(call.getObject("state")) else { return call.reject("bad_state") }
        let alert = call.getBool("alert") ?? false
        Task {
            for a in Activity<DorakLiveAttributes>.activities where a.attributes.entryId == entryId {
                let content = ActivityContent(state: state, staleDate: state.staleDate)
                if alert {
                    await a.update(content, alertConfiguration: AlertConfiguration(title: "\(state.clinicName)", body: "\(state.room)", sound: .default))
                } else {
                    await a.update(content)
                }
            }
            call.resolve()
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        let entryId = call.getString("entryId")
        let final = Self.decode(call.getObject("state"))
        let after = call.getDouble("dismissAfterSeconds") ?? 0
        Task {
            for a in Activity<DorakLiveAttributes>.activities where entryId == nil || a.attributes.entryId == entryId {
                let content = final.map { ActivityContent(state: $0, staleDate: nil) }
                await a.end(content, dismissalPolicy: after > 0 ? .after(Date().addingTimeInterval(after)) : .immediate)
            }
            call.resolve()
        }
    }

    /// The "Show my turn on the lock screen" setting lives in the web app; turning it off ends everything.
    @objc func setEnabled(_ call: CAPPluginCall) {
        if call.getBool("enabled") == false, #available(iOS 16.2, *) {
            Task {
                for a in Activity<DorakLiveAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
                call.resolve()
            }
        } else {
            call.resolve()
        }
    }

    @available(iOS 16.2, *)
    private func watchToken(_ activity: Activity<DorakLiveAttributes>) {
        guard !watching.contains(activity.id) else { return }
        watching.insert(activity.id)
        Task {
            for await data in activity.pushTokenUpdates {
                let token = data.map { String(format: "%02x", $0) }.joined()
                self.notifyListeners("liveToken", data: ["token": token, "entryId": activity.attributes.entryId, "platform": "ios"])
            }
        }
    }

    @available(iOS 16.1, *)
    private static func decode(_ obj: JSObject?) -> DorakLiveAttributes.ContentState? {
        guard let obj, JSONSerialization.isValidJSONObject(obj), let data = try? JSONSerialization.data(withJSONObject: obj) else { return nil }
        return try? JSONDecoder().decode(DorakLiveAttributes.ContentState.self, from: data)
    }
}

/// Registers the app's own plugin; SceneDelegate uses this instead of the stock bridge controller.
public class DorakBridgeViewController: CAPBridgeViewController {
    override public func capacitorDidLoad() {
        bridge?.registerPluginInstance(DorakLiveActivityPlugin())
    }
}
