import Foundation
import Capacitor
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

/**
 * Writes weather JSON into the App Group for SolaraWidgetExtension.
 * Primary store: App Group container file (shared reliably).
 * Secondary: UserDefaults suite.
 */
@objc(SolaraWidgetPlugin)
public class SolaraWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SolaraWidgetPlugin"
    public let jsName = "SolaraWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reload", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startPrecipActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endPrecipActivity", returnType: CAPPluginReturnPromise),
    ]

    private static let appGroupId = "group.com.solara.weather"
    private static let snapshotKey = "widget.snapshot"
    private static let fileName = "widget-snapshot.json"
    private static let widgetKind = "SolaraHomeWidget"

    @objc public func setSnapshot(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), !json.isEmpty else {
            call.reject("json required")
            return
        }

        var wroteFile = false
        var wroteDefaults = false
        var groupError: String?

        if let dir = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: Self.appGroupId
        ) {
            let file = dir.appendingPathComponent(Self.fileName)
            do {
                try json.write(to: file, atomically: true, encoding: .utf8)
                wroteFile = true
            } catch {
                groupError = "file write failed: \(error.localizedDescription)"
            }
        } else {
            groupError = "App Group container nil — enable group.com.solara.weather on both App IDs and re-sign"
        }

        if let defaults = UserDefaults(suiteName: Self.appGroupId) {
            defaults.set(json, forKey: Self.snapshotKey)
            defaults.synchronize()
            wroteDefaults = true
        }

        // File is the reliable cross-process store; require it
        if !wroteFile {
            call.reject(groupError ?? "App Group unavailable")
            return
        }

        Self.reloadTimelines()
        call.resolve([
            "ok": true,
            "file": wroteFile,
            "defaults": wroteDefaults,
        ])
    }

    @objc public func reload(_ call: CAPPluginCall) {
        Self.reloadTimelines()
        call.resolve(["ok": true])
    }

    @objc public func getSnapshot(_ call: CAPPluginCall) {
        call.resolve(["json": Self.loadSnapshotJSON() as Any])
    }

    public static func loadSnapshotJSON() -> String? {
        if let dir = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: appGroupId
        ) {
            let file = dir.appendingPathComponent(fileName)
            if let raw = try? String(contentsOf: file, encoding: .utf8), !raw.isEmpty {
                return raw
            }
        }
        if let defaults = UserDefaults(suiteName: appGroupId),
           let raw = defaults.string(forKey: snapshotKey),
           !raw.isEmpty
        {
            return raw
        }
        return nil
    }

    public static func reloadTimelines() {
        if #available(iOS 14.0, *) {
            DispatchQueue.main.async {
                WidgetCenter.shared.reloadTimelines(ofKind: widgetKind)
                WidgetCenter.shared.reloadAllTimelines()
            }
        }
    }

    // MARK: - Snow / rain countdown Live Activity

    @objc public func startPrecipActivity(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                call.resolve(["ok": false, "reason": "Live Activities are off for Solara"])
                return
            }
            let kind = call.getString("kind") ?? "rain"
            let place = call.getString("place") ?? ""
            let startsAt = Date(timeIntervalSince1970: (call.getDouble("startsAt") ?? Date().timeIntervalSince1970 * 1000) / 1000)
            let endsAt = Date(timeIntervalSince1970: (call.getDouble("endsAt") ?? Date().timeIntervalSince1970 * 1000 + 7_200_000) / 1000)
            let state = SolaraPrecipAttributes.ContentState(
                kind: kind,
                startsAt: startsAt,
                endsAt: endsAt,
                headline: call.getString("headline") ?? "",
                detail: call.getString("detail") ?? ""
            )
            let content = ActivityContent(state: state, staleDate: endsAt.addingTimeInterval(15 * 60))
            Task {
                // One that has ended can stay listed for a while, and updating it shows nothing
                let live = Activity<SolaraPrecipAttributes>.activities.filter {
                    $0.activityState == .active || $0.activityState == .stale
                }
                if let current = live.first {
                    await current.update(content)
                    // Only one countdown at a time, so none is left behind for another place
                    for extra in live.dropFirst() {
                        await extra.end(nil, dismissalPolicy: .immediate)
                    }
                } else {
                    do {
                        _ = try Activity.request(
                            attributes: SolaraPrecipAttributes(place: place),
                            content: content,
                            pushType: nil
                        )
                    } catch {
                        call.resolve(["ok": false, "reason": error.localizedDescription])
                        return
                    }
                }
                call.resolve(["ok": true])
            }
            return
        }
        #endif
        call.resolve(["ok": false, "reason": "Needs iOS 16.2 or later"])
    }

    @objc public func endPrecipActivity(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task {
                for activity in Activity<SolaraPrecipAttributes>.activities {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }
}

#if canImport(ActivityKit)
/// Keep identical to SolaraPrecipAttributes in the widget extension (SolaraHomeWidget.swift).
@available(iOS 16.1, *)
public struct SolaraPrecipAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var kind: String
        public var startsAt: Date
        public var endsAt: Date
        public var headline: String
        public var detail: String
    }

    public var place: String
}
#endif
