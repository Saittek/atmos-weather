import UIKit
import Capacitor
import WidgetKit

/// UIScene lifecycle (required for apps built with the iOS 27 SDK — without it
/// UIKit traps at launch in _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption).
/// The window and CAPBridgeViewController come from Main.storyboard via
/// UISceneStoryboardFile in Info.plist; this delegate forwards URLs and activities
/// to Capacitor the same way AppDelegate did before.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard scene is UIWindowScene else { return }
        // Cold launch from a deep link / universal link
        if let url = connectionOptions.urlContexts.first?.url {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
        if let activity = connectionOptions.userActivities.first {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: [:])
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        // Was applicationDidBecomeActive — app-level callbacks don't fire under scenes
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadTimelines(ofKind: "SolaraHomeWidget")
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
