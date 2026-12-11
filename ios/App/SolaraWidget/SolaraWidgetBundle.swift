import SwiftUI
import WidgetKit

@main
struct SolaraWidgetBundle: WidgetBundle {
    var body: some Widget {
        SolaraHomeWidget()
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            PrecipLiveActivity()
        }
        #endif
    }
}
