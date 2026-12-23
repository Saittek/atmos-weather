import SwiftUI
import WidgetKit
import CoreLocation
#if canImport(ActivityKit)
import ActivityKit
#endif

struct SolaraEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot?
    let placeholder: Bool
}

struct SolaraProvider: TimelineProvider {
    func placeholder(in context: Context) -> SolaraEntry {
        SolaraEntry(date: Date(), snapshot: .preview, placeholder: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (SolaraEntry) -> Void) {
        if let snap = SolaraWidgetStore.loadSnapshot() {
            completion(SolaraEntry(date: Date(), snapshot: snap, placeholder: false))
            return
        }
        // Gallery / first paint: show preview sample rather than empty
        completion(SolaraEntry(date: Date(), snapshot: .preview, placeholder: true))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SolaraEntry>) -> Void) {
        let finish: (WidgetSnapshot?) -> Void = { snap in
            let entry = SolaraEntry(date: Date(), snapshot: snap, placeholder: false)
            let next = Date().addingTimeInterval(30 * 60)
            completion(Timeline(entries: [entry], policy: .after(next)))
        }

        // 1) Prefer snapshot written by the main app (App Group file / suite)
        if let existing = SolaraWidgetStore.loadSnapshot() {
            let age = Date().timeIntervalSince1970 - existing.updatedAt
            // Match SolaraWidgetStore.staleAfter (45 min) so tile doesn't thrash
            if age <= SolaraWidgetStore.staleAfter {
                finish(existing)
                return
            }
            // Stale — refresh via Open-Meteo using stored coords
            OpenMeteoWidgetFetch.refresh(
                lat: existing.lat,
                lon: existing.lon,
                units: existing.units,
                placeName: existing.placeName
            ) { fresh in
                finish(fresh ?? existing)
            }
            return
        }

        // 2) No app snapshot yet — fetch with device location (widget can still show weather)
        WidgetLocation.once { coord in
            guard let coord = coord else {
                finish(nil)
                return
            }
            OpenMeteoWidgetFetch.refresh(
                lat: coord.latitude,
                lon: coord.longitude,
                units: "metric",
                placeName: "My location"
            ) { fresh in
                finish(fresh)
            }
        }
    }
}

/// One-shot location for widget when the app has not written a snapshot yet.
private enum WidgetLocation {
    private static let manager = CLLocationManager()
    private static var delegateBox: LocDelegate?

    static func once(completion: @escaping (CLLocationCoordinate2D?) -> Void) {
        let status: CLAuthorizationStatus
        if #available(iOS 14.0, *) {
            status = manager.authorizationStatus
        } else {
            status = CLLocationManager.authorizationStatus()
        }

        // Widget cannot prompt for permission; only use if already authorized by main app
        let ok: Bool
        switch status {
        case .authorizedAlways, .authorizedWhenInUse:
            ok = true
        default:
            ok = false
        }
        guard ok else {
            completion(nil)
            return
        }

        let box = LocDelegate { coord in
            delegateBox = nil
            completion(coord)
        }
        delegateBox = box
        manager.delegate = box
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
        manager.requestLocation()

        // Timeout so WidgetKit is never left hanging
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
            if delegateBox != nil {
                delegateBox = nil
                completion(manager.location?.coordinate)
            }
        }
    }

    private final class LocDelegate: NSObject, CLLocationManagerDelegate {
        let handler: (CLLocationCoordinate2D?) -> Void
        private var done = false

        init(handler: @escaping (CLLocationCoordinate2D?) -> Void) {
            self.handler = handler
        }

        private func finish(_ c: CLLocationCoordinate2D?) {
            guard !done else { return }
            done = true
            handler(c)
        }

        func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
            finish(locations.last?.coordinate)
        }

        func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
            finish(nil)
        }
    }
}

struct SolaraHomeWidget: Widget {
    let kind: String = SolaraWidgetStore.widgetKind

    private static var families: [WidgetFamily] {
        var list: [WidgetFamily] = [.systemSmall, .systemMedium, .systemLarge]
        if #available(iOS 16.0, *) {
            list.append(contentsOf: [.accessoryCircular, .accessoryRectangular, .accessoryInline])
        }
        return list
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: SolaraProvider()) { entry in
            SolaraWidgetView(entry: entry)
                .modifier(SolaraWidgetBackground(snapshot: entry.snapshot))
        }
        .configurationDisplayName("Solara")
        .description("Your sky right now, the next few hours and the days ahead.")
        .supportedFamilies(Self.families)
    }
}

// MARK: - Sky (matches the app's living-sky scenes)

enum SkyScene {
    case clear, partly, cloudy, fog, rain, heavyrain, storm, severe, snow, heavysnow, blizzard, night, partlynight

    /// Same rules as the app: a severe storm warning wins; snow with wind of 40 km/h+ (or gusts 60+) is a blizzard
    static func of(code: Int, day: Bool, windKmh: Double? = nil, gustKmh: Double? = nil, severeWarning: Bool = false) -> SkyScene {
        if severeWarning { return .severe }
        let base = baseOf(code: code, day: day)
        if base == .snow || base == .heavysnow {
            if (windKmh ?? 0) >= 40 || (gustKmh ?? 0) >= 60 { return .blizzard }
        }
        return base
    }

    private static func baseOf(code: Int, day: Bool) -> SkyScene {
        switch code {
        case 0, 1: return day ? .clear : .night
        case 2: return day ? .partly : .partlynight
        case 3: return .cloudy
        case 44, 45, 48: return .fog
        case 51, 53, 55, 56, 57, 61, 63, 66, 80: return .rain
        case 65, 67, 81, 82: return .heavyrain
        case 71, 73, 77, 85: return .snow
        case 75, 86: return .heavysnow
        case 95, 96: return .storm
        case 99: return .severe
        default: return day ? .cloudy : .partlynight
        }
    }

    /// Top → bottom, same stops as SCENES in src/redesign/scene.ts
    var colors: [Color] {
        switch self {
        case .clear: return [Color(hex: 0x164784), Color(hex: 0x2361AC), Color(hex: 0x3874BC)]
        case .partly: return [Color(hex: 0x1C4C86), Color(hex: 0x2D65A8), Color(hex: 0x4479B8)]
        case .cloudy: return [Color(hex: 0x34445A), Color(hex: 0x4F6079), Color(hex: 0x62738E)]
        case .fog: return [Color(hex: 0x3C4554), Color(hex: 0x535D6D), Color(hex: 0x677080)]
        case .rain: return [Color(hex: 0x1D2A3C), Color(hex: 0x2F415A), Color(hex: 0x405474)]
        case .heavyrain: return [Color(hex: 0x121A27), Color(hex: 0x212E44), Color(hex: 0x2F3F59)]
        case .storm: return [Color(hex: 0x11131D), Color(hex: 0x22273C), Color(hex: 0x323855)]
        case .severe: return [Color(hex: 0x07100D), Color(hex: 0x17241F), Color(hex: 0x34463A)]
        case .blizzard: return [Color(hex: 0x566579), Color(hex: 0x7B8AA0), Color(hex: 0xAEBACA)]
        case .snow: return [Color(hex: 0x30415A), Color(hex: 0x475B79), Color(hex: 0x5C7090)]
        case .heavysnow: return [Color(hex: 0x36465C), Color(hex: 0x506384), Color(hex: 0x687B99)]
        case .night: return [Color(hex: 0x070B1F), Color(hex: 0x101A44), Color(hex: 0x1B295E)]
        case .partlynight: return [Color(hex: 0x0A0F24), Color(hex: 0x151F48), Color(hex: 0x22305F)]
        }
    }

    var hasSun: Bool { self == .clear || self == .partly }
    var hasMoon: Bool { self == .night || self == .partlynight }
    /// How bright the sun is: full when clear, faint behind the clouds when partly cloudy
    var sunStrength: Double { self == .partly ? 0.45 : 1 }
    var clouds: Int {
        switch self {
        case .clear, .night, .fog: return 0
        case .partlynight: return 2
        case .partly: return 5
        case .snow: return 4
        default: return 5
        }
    }
    /// A low grey ceiling across the top of the sky
    var overcast: Bool {
        switch self {
        case .cloudy, .rain, .heavyrain, .storm, .severe, .snow, .heavysnow, .blizzard: return true
        default: return false
        }
    }
    /// A solid bank of clouds across the top, so overcast reads as fully covered
    var deck: Bool { overcast }
    var darkClouds: Bool { self == .rain || self == .heavyrain || self == .storm || self == .severe }
    var cloudTone: Color {
        switch self {
        case .partly: return Color(hex: 0xFFFFFF, alpha: 0.7)
        case .partlynight: return Color(hex: 0x9AA4C8, alpha: 0.32)
        case .cloudy: return Color(hex: 0xC9D1DD, alpha: 0.78)
        case .snow, .heavysnow: return Color(hex: 0xD9E0EA, alpha: 0.7)
        case .blizzard: return Color(hex: 0xD3DAE5, alpha: 0.82)
        case .rain, .heavyrain, .storm: return Color(hex: 0x3A4458, alpha: 0.82)
        case .severe: return Color(hex: 0x26302D, alpha: 0.9)
        default: return Color(hex: 0xFFFFFF, alpha: 0.4)
        }
    }
    var rainDrops: Int {
        switch self {
        case .rain: return 42
        case .heavyrain: return 85
        case .storm: return 65
        case .severe: return 110
        default: return 0
        }
    }
    var snowFlakes: Int {
        switch self {
        case .snow: return 36
        case .heavysnow: return 75
        default: return 0
        }
    }
}

/// SF Symbol for a WMO code (multicolour where iOS has it)
func weatherSymbol(_ code: Int, day: Bool) -> String {
    switch code {
    case 0, 1: return day ? "sun.max.fill" : "moon.stars.fill"
    case 2: return day ? "cloud.sun.fill" : "cloud.moon.fill"
    case 3: return "cloud.fill"
    case 44: return "smoke.fill"
    case 45, 48: return "cloud.fog.fill"
    case 51, 53, 55: return "cloud.drizzle.fill"
    case 56, 57, 66, 67: return "cloud.sleet.fill"
    case 61, 63: return "cloud.rain.fill"
    case 65: return "cloud.heavyrain.fill"
    case 80, 81: return day ? "cloud.sun.rain.fill" : "cloud.moon.rain.fill"
    case 82: return "cloud.heavyrain.fill"
    case 71, 73, 77, 85: return "cloud.snow.fill"
    case 75, 86: return "snowflake"
    case 95, 96, 99: return "cloud.bolt.rain.fill"
    default: return "cloud.fill"
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: alpha
        )
    }
}

/// Tiny deterministic random so the sky doesn't reshuffle on every refresh
private struct SkyRandom {
    var state: UInt64
    /// 0…1 as CGFloat so the drawing math stays in one number type (fast to type-check)
    mutating func next() -> CGFloat {
        state = state &* 6364136223846793005 &+ 1442695040888963407
        return CGFloat((state >> 33) & 0xFFFFFF) / CGFloat(0xFFFFFF)
    }

    /// 0…1 as Double, for opacities
    mutating func unit() -> Double {
        Double(next())
    }
}

/// Static painting of the scene: sun glow, moon and stars, soft clouds, rain or snow.
struct SkyDecor: View {
    var scene: SkyScene
    var family: WidgetFamily = .systemSmall
    var night: Bool = false

    /// Where the sun or moon sits: middle-right on small, top-centre on wider tiles (clear of text)
    private func orb(_ w: CGFloat, _ h: CGFloat) -> CGPoint {
        family == .systemSmall ? CGPoint(x: w - 36, y: h * 0.44) : CGPoint(x: w * 0.56, y: 36)
    }

    /// One puffy cloud: three overlapping bumps on a flat base, centred on (cx, cy)
    private func cloudPuff(_ cx: CGFloat, _ cy: CGFloat, _ cw: CGFloat) -> Path {
        var p = Path()
        let r1: CGFloat = cw * 0.2
        let r2: CGFloat = cw * 0.28
        let r3: CGFloat = cw * 0.18
        p.addEllipse(in: CGRect(x: cx - cw * 0.3 - r1, y: cy - r1, width: r1 * 2, height: r1 * 2))
        p.addEllipse(in: CGRect(x: cx - r2, y: cy - cw * 0.12 - r2, width: r2 * 2, height: r2 * 2))
        p.addEllipse(in: CGRect(x: cx + cw * 0.28 - r3, y: cy + cw * 0.01 - r3, width: r3 * 2, height: r3 * 2))
        p.addRoundedRect(
            in: CGRect(x: cx - cw * 0.45, y: cy - cw * 0.02, width: cw * 0.9, height: cw * 0.2),
            cornerSize: CGSize(width: cw * 0.1, height: cw * 0.1)
        )
        return p
    }

    var body: some View {
        Canvas { ctx, size in
            var rng = SkyRandom(state: 0x5A17_A11E)
            let w: CGFloat = size.width
            let h: CGFloat = size.height

            if scene.hasSun {
                let c = orb(w, h)
                let glow = Path(ellipseIn: CGRect(x: c.x - 90, y: c.y - 90, width: 180, height: 180))
                ctx.fill(
                    glow,
                    with: .radialGradient(
                        Gradient(colors: [Color(hex: 0xFFD76A, alpha: 0.55 * scene.sunStrength), Color(hex: 0xFFB347, alpha: 0.18 * scene.sunStrength), .clear]),
                        center: c, startRadius: 0, endRadius: 90
                    )
                )
                ctx.fill(
                    Path(ellipseIn: CGRect(x: c.x - 15, y: c.y - 15, width: 30, height: 30)),
                    with: .color(Color(hex: 0xFFE9A8, alpha: 0.9 * scene.sunStrength))
                )
            }

            if scene.hasMoon {
                let starCount = Int(w * h / 900)
                for _ in 0 ..< starCount {
                    let x: CGFloat = rng.next() * w
                    let y: CGFloat = rng.next() * h * 0.75
                    let r: CGFloat = 0.5 + rng.next() * 1.1
                    let a: Double = 0.35 + rng.unit() * 0.5
                    ctx.fill(
                        Path(ellipseIn: CGRect(x: x, y: y, width: r, height: r)),
                        with: .color(Color.white.opacity(a))
                    )
                }
                let m = orb(w, h)
                ctx.fill(
                    Path(ellipseIn: CGRect(x: m.x - 40, y: m.y - 40, width: 80, height: 80)),
                    with: .radialGradient(
                        Gradient(colors: [Color(hex: 0xC9D6FF, alpha: 0.25), .clear]),
                        center: m, startRadius: 0, endRadius: 40
                    )
                )
                // Crescent: clip a second disc out of the moon (Path boolean ops need iOS 17)
                var moonCtx = ctx
                moonCtx.clip(
                    to: Path(ellipseIn: CGRect(x: m.x - 5, y: m.y - 15, width: 22, height: 22)),
                    options: .inverse
                )
                moonCtx.fill(
                    Path(ellipseIn: CGRect(x: m.x - 11, y: m.y - 11, width: 22, height: 22)),
                    with: .color(Color(hex: 0xEEF2FF, alpha: 0.92))
                )
            }

            if scene.overcast {
                var ceiling = ctx
                ceiling.addFilter(.blur(radius: 22))
                ceiling.fill(
                    Path(CGRect(x: -30, y: -30, width: w + 60, height: h * 0.5 + 30)),
                    with: .color(scene.cloudTone.opacity(0.55))
                )
            }

            if scene.deck {
                var bank = ctx
                bank.addFilter(.blur(radius: 3))
                let bw: CGFloat = max(w * 0.42, 120)
                for row in 0 ..< 2 {
                    for i in 0 ..< 5 {
                        let cx: CGFloat = (CGFloat(i) - 0.2 + CGFloat(row) * 0.5) / 4.0 * w
                        let cy: CGFloat = row == 0 ? h * 0.06 : h * 0.2
                        bank.fill(cloudPuff(cx, cy, bw * (0.85 + rng.next() * 0.3)), with: .color(scene.cloudTone))
                    }
                }
            }

            if scene.clouds > 0 {
                var layer = ctx
                layer.addFilter(.blur(radius: 4))
                let sun: CGPoint = orb(w, h)
                let base: CGFloat = min(w * 0.55, 190)
                for i in 0 ..< scene.clouds {
                    let cw: CGFloat = base * (0.75 + rng.next() * 0.45)
                    var cx: CGFloat = (CGFloat(i) + 0.5) / CGFloat(scene.clouds) * w + (rng.next() - 0.5) * 30
                    var cy: CGFloat = h * (0.12 + rng.next() * 0.22)
                    // Partly cloudy: park the first cloud over the sun so it peeks out from behind
                    if i == 0 && (scene.hasSun || scene.hasMoon) {
                        cx = sun.x - 6
                        cy = sun.y + 10
                    }
                    layer.fill(cloudPuff(cx, cy, cw), with: .color(scene.cloudTone))
                }
            }

            if scene.rainDrops > 0 {
                for _ in 0 ..< scene.rainDrops {
                    let x: CGFloat = rng.next() * (w + 30)
                    let y: CGFloat = h * 0.15 + rng.next() * h * 0.85
                    let len: CGFloat = 9 + rng.next() * 10
                    let a: Double = 0.3 + rng.unit() * 0.3
                    var p = Path()
                    p.move(to: CGPoint(x: x, y: y))
                    p.addLine(to: CGPoint(x: x - len * (scene == .severe ? 0.55 : 0.28), y: y + len))
                    ctx.stroke(p, with: .color(Color(hex: 0xBFD9FF, alpha: a)), lineWidth: 1.3)
                }
            }

            if scene == .storm || scene == .severe {
                let bx: CGFloat = w * 0.68
                let by: CGFloat = h * 0.22
                var bolt = Path()
                bolt.move(to: CGPoint(x: bx, y: by))
                bolt.addLine(to: CGPoint(x: bx - 12, y: by + 26))
                bolt.addLine(to: CGPoint(x: bx - 2, y: by + 26))
                bolt.addLine(to: CGPoint(x: bx - 14, y: by + 52))
                var glow = ctx
                glow.addFilter(.blur(radius: 6))
                glow.stroke(bolt, with: .color(Color(hex: 0xFFF3B0, alpha: 0.7)), lineWidth: 5)
                ctx.stroke(bolt, with: .color(Color(hex: 0xFFFBE0, alpha: 0.95)), lineWidth: 1.8)
            }

            if scene.snowFlakes > 0 {
                for _ in 0 ..< scene.snowFlakes {
                    let x: CGFloat = rng.next() * w
                    let y: CGFloat = h * 0.1 + rng.next() * h * 0.9
                    let r: CGFloat = 1.8 + rng.next() * 2.6
                    let a: Double = 0.5 + rng.unit() * 0.45
                    ctx.fill(
                        Path(ellipseIn: CGRect(x: x, y: y, width: r, height: r)),
                        with: .color(Color.white.opacity(a))
                    )
                }
            }

            if scene == .severe {
                // A second strike, and a red warning glow around the edges
                let bx: CGFloat = w * 0.26
                let by: CGFloat = h * 0.16
                var bolt = Path()
                bolt.move(to: CGPoint(x: bx, y: by))
                bolt.addLine(to: CGPoint(x: bx + 9, y: by + 20))
                bolt.addLine(to: CGPoint(x: bx + 1, y: by + 20))
                bolt.addLine(to: CGPoint(x: bx + 11, y: by + 42))
                var glow = ctx
                glow.addFilter(.blur(radius: 5))
                glow.stroke(bolt, with: .color(Color(hex: 0xFFF3B0, alpha: 0.6)), lineWidth: 4)
                ctx.stroke(bolt, with: .color(Color(hex: 0xFFFBE0, alpha: 0.9)), lineWidth: 1.5)
                var edge = ctx
                edge.addFilter(.blur(radius: 14))
                edge.stroke(Path(CGRect(x: 0, y: 0, width: w, height: h)), with: .color(Color(hex: 0xDC2828, alpha: 0.75)), lineWidth: 26)
            }

            if scene == .blizzard {
                // Snow driven sideways, streaks of blowing snow and a whiteout near the ground
                for _ in 0 ..< 120 {
                    let x: CGFloat = rng.next() * (w + 40) - 20
                    let y: CGFloat = rng.next() * h
                    let len: CGFloat = 4 + rng.next() * 7
                    let a: Double = 0.55 + rng.unit() * 0.4
                    var p = Path()
                    p.move(to: CGPoint(x: x, y: y))
                    p.addLine(to: CGPoint(x: x + len, y: y + len * 0.35))
                    ctx.stroke(p, with: .color(Color.white.opacity(a)), lineWidth: 1.8)
                }
                var gust = ctx
                gust.addFilter(.blur(radius: 9))
                for i in 0 ..< 3 {
                    let y: CGFloat = h * (0.3 + CGFloat(i) * 0.18)
                    gust.fill(Path(roundedRect: CGRect(x: -20 + CGFloat(i) * 30, y: y, width: w * 0.8, height: 16), cornerRadius: 8), with: .color(.white.opacity(0.3)))
                }
                ctx.fill(
                    Path(CGRect(x: 0, y: h * 0.5, width: w, height: h * 0.5)),
                    with: .linearGradient(
                        Gradient(colors: [.clear, Color(hex: 0xEEF2F8, alpha: 0.45)]),
                        startPoint: CGPoint(x: 0, y: h * 0.5), endPoint: CGPoint(x: 0, y: h)
                    )
                )
            }

            if scene == .fog {
                var layer = ctx
                layer.addFilter(.blur(radius: 10))
                for i in 0 ..< 3 {
                    let y: CGFloat = h * (0.35 + CGFloat(i) * 0.2)
                    layer.fill(
                        Path(roundedRect: CGRect(x: -20, y: y, width: w + 40, height: 22), cornerRadius: 11),
                        with: .color(.white.opacity(0.22))
                    )
                }
            }

            // Soft bottom shade so text stays readable
            ctx.fill(
                Path(CGRect(x: 0, y: h * 0.45, width: w, height: h * 0.55)),
                with: .linearGradient(
                    Gradient(colors: [.clear, .black.opacity(0.22)]),
                    startPoint: CGPoint(x: 0, y: h * 0.45), endPoint: CGPoint(x: 0, y: h)
                )
            )
        }
    }
}

private struct SolaraWidgetBackground: ViewModifier {
    var snapshot: WidgetSnapshot?
    @Environment(\.widgetFamily) private var family

    private var isAccessory: Bool {
        if #available(iOS 16.0, *) {
            return family == .accessoryCircular || family == .accessoryRectangular || family == .accessoryInline
        }
        return false
    }

    private var scene: SkyScene {
        guard let s = snapshot else { return .night }
        return SkyScene.of(code: s.code, day: s.daytime, windKmh: s.windKmh, gustKmh: s.windGustKmh, severeWarning: (s.severe ?? 0) == 1)
    }

    /// Cloudy, rainy and snowy skies get darker after sunset instead of staying daytime grey
    private var nightDim: Bool {
        guard let s = snapshot else { return false }
        return !s.daytime && !scene.hasMoon
    }

    private var sky: some View {
        ZStack {
            LinearGradient(colors: scene.colors, startPoint: .top, endPoint: .bottom)
            SkyDecor(scene: scene, family: family, night: nightDim)
            // After dark the clouds dim too, not just the sky behind them
            if nightDim {
                LinearGradient(
                    colors: [Color(hex: 0x03060F, alpha: 0.6), Color(hex: 0x070C1F, alpha: 0.4)],
                    startPoint: .top, endPoint: .bottom
                )
            }
            // Cloudy night: the moon glows faintly through the overcast
            if nightDim && scene == .cloudy {
                MoonVeil(family: family)
            }
        }
    }

    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            if isAccessory {
                content.containerBackground(for: .widget) { Color.clear }
            } else {
                content.containerBackground(for: .widget) { sky }
            }
        } else if isAccessory {
            content
        } else {
            content.background(sky)
        }
    }
}

// MARK: - Views

/// The Solara eclipse mark, tiny
struct SolaraMark: View {
    var size: CGFloat = 13

    var body: some View {
        ZStack {
            Circle()
                .fill(
                    RadialGradient(
                        colors: [Color(hex: 0xFFE7A3, alpha: 0.9), Color(hex: 0xFFB347, alpha: 0.0)],
                        center: .center, startRadius: size * 0.3, endRadius: size * 0.85
                    )
                )
                .frame(width: size * 1.7, height: size * 1.7)
            Circle()
                .fill(Color(hex: 0x060A22))
                .frame(width: size, height: size)
            Circle()
                .stroke(
                    AngularGradient(
                        colors: [Color(hex: 0xFFE7A3), Color(hex: 0xFFB347), Color(hex: 0xFFF4D6), Color(hex: 0xFFE7A3)],
                        center: .center
                    ),
                    lineWidth: max(1, size * 0.12)
                )
                .frame(width: size, height: size)
        }
        .frame(width: size * 1.2, height: size * 1.2)
    }
}

private extension View {
    /// iOS 17+ adds its own widget margins; older iOS needs ours
    @ViewBuilder func legacyPadding() -> some View {
        if #available(iOS 17.0, *) {
            self
        } else {
            self.padding(16)
        }
    }

    func soft(_ opacity: Double = 1) -> some View {
        self.foregroundColor(.white.opacity(opacity))
    }
}

struct WeatherGlyph: View {
    var code: Int
    var day: Bool
    var size: CGFloat

    var body: some View {
        Image(systemName: weatherSymbol(code, day: day))
            .symbolRenderingMode(.multicolor)
            .font(.system(size: size, weight: .regular))
            .shadow(color: .black.opacity(0.18), radius: 2, x: 0, y: 1)
    }
}

struct SolaraWidgetView: View {
    var entry: SolaraEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        content
            .widgetURL(URL(string: entry.snapshot?.deepLink ?? "solara://home"))
    }

    private var isAccessory: Bool {
        if #available(iOS 16.0, *) {
            return family == .accessoryCircular || family == .accessoryRectangular || family == .accessoryInline
        }
        return false
    }

    @ViewBuilder
    private func accessory(_ snap: WidgetSnapshot) -> some View {
        if #available(iOS 16.0, *) {
            AccessoryView(snap: snap, family: family)
        }
    }

    @ViewBuilder
    private var content: some View {
        if let snap = entry.snapshot {
            if isAccessory {
                accessory(snap)
            } else {
                switch family {
                case .systemLarge:
                    LargeWidget(snap: snap, now: entry.date).legacyPadding()
                case .systemMedium:
                    MediumWidget(snap: snap, now: entry.date).legacyPadding()
                default:
                    SmallWidget(snap: snap).legacyPadding()
                }
            }
        } else {
            EmptyWidget().legacyPadding()
        }
    }
}

private let cyan = Color(hex: 0x7DD3FC)

/// Place name with the Solara mark
private struct PlaceRow: View {
    var name: String
    var font: CGFloat = 13

    var body: some View {
        HStack(spacing: 4) {
            Text(name)
                .font(.system(size: font, weight: .semibold))
                .soft()
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Image(systemName: "location.fill")
                .font(.system(size: font * 0.62, weight: .semibold))
                .soft(0.75)
            Spacer(minLength: 2)
        }
    }
}

private struct HiLo: View {
    var snap: WidgetSnapshot
    var size: CGFloat = 12

    var body: some View {
        if let hi = snap.highLabel, let lo = snap.lowLabel {
            Text("H:\(hi)  L:\(lo)")
                .font(.system(size: size, weight: .semibold))
                .soft(0.85)
                .lineLimit(1)
        }
    }
}

/// A soft, blurry moon showing through the clouds on cloudy nights
private struct MoonVeil: View {
    var family: WidgetFamily

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            let c = family == .systemSmall ? CGPoint(x: w - 36, y: h * 0.44) : CGPoint(x: w * 0.56, y: 36)
            ZStack {
                Circle()
                    .fill(RadialGradient(colors: [Color(hex: 0xEBEEE1, alpha: 0.3), Color(hex: 0xD2DCF0, alpha: 0.1), .clear], center: .center, startRadius: 0, endRadius: 46))
                    .frame(width: 92, height: 92)
                Circle()
                    .fill(Color(hex: 0xF4EFD8, alpha: 0.38))
                    .frame(width: 26, height: 26)
                    .blur(radius: 2.5)
            }
            .position(c)
        }
    }
}

/// The big temperature: extruded like the app, coloured icy blue → white → gold → orange by °C
private func tempTint(_ c: Double) -> (r: Double, g: Double, b: Double) {
    let stops: [(Double, Double, Double, Double)] = [
        (-30, 120, 190, 255), (-10, 176, 222, 255), (0, 232, 246, 255),
        (12, 255, 226, 140), (22, 255, 176, 70), (35, 255, 104, 64),
    ]
    var i = 0
    while i < stops.count - 2 && c > stops[i + 1].0 { i += 1 }
    let a = stops[i]
    let b = stops[i + 1]
    let k = max(0, min(1, (c - a.0) / (b.0 - a.0)))
    return (a.1 + (b.1 - a.1) * k, a.2 + (b.2 - a.2) * k, a.3 + (b.3 - a.3) * k)
}

private struct BigTemp: View {
    var text: String
    var size: CGFloat
    var celsius: Double = 0
    var coloured: Bool = true

    private var face: Color {
        guard coloured else { return .white }
        let t = tempTint(celsius)
        return Color(.sRGB, red: t.r / 255, green: t.g / 255, blue: t.b / 255, opacity: 1)
    }

    private var side: Color {
        guard coloured else { return Color(hex: 0x8092B3) }
        let t = tempTint(celsius)
        let f = 0.55
        return Color(.sRGB, red: (t.r * f + 30 * (1 - f)) / 255, green: (t.g * f + 40 * (1 - f)) / 255, blue: (t.b * f + 70 * (1 - f)) / 255, opacity: 1)
    }

    var body: some View {
        Text(text)
            .font(.system(size: size, weight: .semibold, design: .rounded))
            .foregroundColor(face)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .shadow(color: side, radius: 0, x: 0, y: 1)
            .shadow(color: side, radius: 0, x: 0, y: 1)
            .shadow(color: side, radius: 0, x: 0, y: 1)
            .shadow(color: .black.opacity(0.3), radius: 4, x: 0, y: 4)
    }
}

private struct SmallWidget: View {
    var snap: WidgetSnapshot

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            PlaceRow(name: snap.placeName)
            BigTemp(text: snap.tempLabel, size: 46, celsius: snap.tempC, coloured: snap.tempColour ?? true)
                .padding(.top, -2)
            Spacer(minLength: 0)
            WeatherGlyph(code: snap.code, day: snap.daytime, size: 17)
                .padding(.bottom, 3)
            Text(snap.condition)
                .font(.system(size: 13, weight: .semibold))
                .soft()
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            HiLo(snap: snap)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// One column in the hourly strip
private struct HourCell: View {
    var hour: WidgetHour
    var first: Bool
    var snap: WidgetSnapshot

    var body: some View {
        VStack(spacing: 4) {
            Text(first ? "Now" : hour.l)
                .font(.system(size: 11, weight: .semibold))
                .soft(first ? 1 : 0.72)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            WeatherGlyph(code: hour.code, day: (hour.isDay ?? 1) != 0, size: 16)
                .frame(height: 18)
            Text(first ? snap.tempLabel : snap.displayTemp(hour.tempC))
                .font(.system(size: 13, weight: .semibold))
                .soft()
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct HourStrip: View {
    var snap: WidgetSnapshot
    var now: Date
    var count: Int

    var body: some View {
        let hours = snap.upcomingHours(count, at: now)
        HStack(spacing: 0) {
            ForEach(Array(hours.enumerated()), id: \.offset) { pair in
                HourCell(hour: pair.element, first: pair.offset == 0, snap: snap)
            }
        }
    }
}

/// Day-relevant chips (fallback when an older app hasn't sent hours yet)
private struct ChipRow: View {
    var snap: WidgetSnapshot

    var body: some View {
        HStack(spacing: 5) {
            if let pop = snap.pop, pop > 0 { chip("drop.fill", "\(pop)%", cyan) }
            if let w = snap.windFullLabel { chip("wind", w, .white) }
            if let uv = snap.uvLabel { chip("sun.max.fill", uv.replacingOccurrences(of: "UV ", with: ""), Color(hex: 0xFFD76A)) }
        }
    }

    private func chip(_ icon: String, _ text: String, _ tint: Color) -> some View {
        HStack(spacing: 3) {
            Image(systemName: icon).font(.system(size: 9, weight: .bold)).foregroundColor(tint)
            Text(text).font(.system(size: 11, weight: .semibold)).soft(0.9).lineLimit(1)
        }
        .padding(.horizontal, 7)
        .padding(.vertical, 3)
        .background(Color.white.opacity(0.14))
        .clipShape(Capsule())
    }
}

private struct HintLine: View {
    var text: String
    var size: CGFloat = 12

    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: "sparkles")
                .font(.system(size: size - 2, weight: .bold))
                .foregroundColor(Color(hex: 0xFFE7A3))
            Text(text)
                .font(.system(size: size, weight: .semibold))
                .soft(0.92)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
    }
}

private struct MediumWidget: View {
    var snap: WidgetSnapshot
    var now: Date

    var body: some View {
        let hasHours = !snap.upcomingHours(2, at: now).isEmpty
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 0) {
                    PlaceRow(name: snap.placeName, font: 14)
                    BigTemp(text: snap.tempLabel, size: 42, celsius: snap.tempC, coloured: snap.tempColour ?? true)
                }
                Spacer(minLength: 4)
                VStack(alignment: .trailing, spacing: 2) {
                    WeatherGlyph(code: snap.code, day: snap.daytime, size: 19)
                        .padding(.top, 2)
                    Text(snap.condition)
                        .font(.system(size: 13, weight: .semibold))
                        .soft()
                        .lineLimit(1)
                    HiLo(snap: snap)
                }
                .frame(maxWidth: 150, alignment: .trailing)
            }
            Spacer(minLength: 4)
            if hasHours {
                HourStrip(snap: snap, now: now, count: 6)
            } else {
                if let hint = snap.dayHint, !hint.isEmpty {
                    HintLine(text: hint).padding(.bottom, 6)
                }
                ChipRow(snap: snap)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// Rounded frosted panel like the app's cards
private struct Panel<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(.vertical, 8)
            .padding(.horizontal, 8)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(Color.white.opacity(0.11))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.white.opacity(0.12), lineWidth: 0.5)
            )
    }
}

/// Coloured temperature range bar, like the app's forecast rows
private struct RangeBar: View {
    var lo: Double
    var hi: Double
    var minAll: Double
    var maxAll: Double
    var dot: Double?

    private static func tint(_ c: Double) -> Color {
        switch c {
        case ..<(-15): return Color(hex: 0xA5B4FC)
        case ..<(-2): return Color(hex: 0x7DD3FC)
        case ..<8: return Color(hex: 0x5EEAD4)
        case ..<18: return Color(hex: 0xA3E635)
        case ..<26: return Color(hex: 0xFACC15)
        case ..<32: return Color(hex: 0xFB923C)
        default: return Color(hex: 0xF87171)
        }
    }

    var body: some View {
        GeometryReader { geo in
            let span = max(1, maxAll - minAll)
            let x0 = CGFloat((lo - minAll) / span) * geo.size.width
            let x1 = CGFloat((hi - minAll) / span) * geo.size.width
            ZStack(alignment: .leading) {
                Capsule().fill(Color.black.opacity(0.22))
                Capsule()
                    .fill(LinearGradient(colors: [Self.tint(lo), Self.tint(hi)], startPoint: .leading, endPoint: .trailing))
                    .frame(width: max(6, x1 - x0))
                    .offset(x: x0)
                if let d = dot {
                    Circle()
                        .fill(Color.white)
                        .overlay(Circle().stroke(Color.black.opacity(0.35), lineWidth: 1.2))
                        .frame(width: 6, height: 6)
                        .offset(x: min(max(0, CGFloat((d - minAll) / span) * geo.size.width - 3), geo.size.width - 6))
                }
            }
        }
        .frame(height: 4)
    }
}

private struct DayRow: View {
    var day: WidgetDay
    var snap: WidgetSnapshot
    var minAll: Double
    var maxAll: Double
    var today: Bool

    var body: some View {
        HStack(spacing: 8) {
            Text(day.l)
                .font(.system(size: 13, weight: .semibold))
                .soft()
                .frame(width: 46, alignment: .leading)
                .lineLimit(1)
            VStack(spacing: 0) {
                WeatherGlyph(code: day.code, day: true, size: 15)
                if let p = snap.pct(day.pop), (day.pop ?? 0) >= 30 {
                    Text(p)
                        .font(.system(size: 8, weight: .bold))
                        .foregroundColor(cyan)
                }
            }
            .frame(width: 26)
            Text(snap.displayTemp(day.loC))
                .font(.system(size: 13, weight: .semibold))
                .soft(0.65)
                .frame(width: 34, alignment: .trailing)
            RangeBar(lo: day.loC, hi: day.hiC, minAll: minAll, maxAll: maxAll, dot: today ? snap.tempC : nil)
            Text(snap.displayTemp(day.hiC))
                .font(.system(size: 13, weight: .semibold))
                .soft()
                .frame(width: 34, alignment: .leading)
        }
        // Rows share whatever height the large widget has, so the list fills the tile
        .frame(minHeight: 22, maxHeight: .infinity)
    }
}

/// Today's numbers as tiles; fills the large widget when there are no forecast days yet
private struct MetricGrid: View {
    var snap: WidgetSnapshot

    private var items: [(String, String, String)] {
        var list: [(String, String, String)] = []
        if let f = snap.feelsLabel { list.append(("thermometer.medium", "Feels like", f)) }
        if let w = snap.windFullLabel { list.append(("wind", "Wind", w)) }
        if let p = snap.pop { list.append(("drop.fill", "Precip chance", "\(p)%")) }
        if let h = snap.humidity { list.append(("humidity.fill", "Humidity", "\(h)%")) }
        if let u = snap.uvLabel { list.append(("sun.max.fill", "UV index", u.replacingOccurrences(of: "UV ", with: ""))) }
        if let r = snap.sunriseLabel, let st = snap.sunsetLabel { list.append(("sunrise.fill", "Sun", "\(r) – \(st)")) }
        return Array(list.prefix(6))
    }

    var body: some View {
        let rows: [[(String, String, String)]] = stride(from: 0, to: items.count, by: 2).map { i in
            Array(items[i ..< min(i + 2, items.count)])
        }
        VStack(spacing: 8) {
            ForEach(Array(rows.enumerated()), id: \.offset) { row in
                HStack(spacing: 8) {
                    ForEach(Array(row.element.enumerated()), id: \.offset) { cell in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 4) {
                                Image(systemName: cell.element.0).font(.system(size: 10, weight: .semibold))
                                Text(cell.element.1.uppercased()).font(.system(size: 9, weight: .bold)).tracking(0.4)
                            }
                            .soft(0.65)
                            Text(cell.element.2)
                                .font(.system(size: 15, weight: .semibold))
                                .soft()
                                .lineLimit(1)
                                .minimumScaleFactor(0.75)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                        .padding(.horizontal, 10)
                        .background(
                            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white.opacity(0.11))
                        )
                    }
                }
            }
        }
        .frame(maxHeight: .infinity)
    }
}

private struct LargeWidget: View {
    var snap: WidgetSnapshot
    var now: Date

    var body: some View {
        let hasHours = !snap.upcomingHours(2, at: now).isEmpty
        let days = Array((snap.days ?? []).prefix(5))
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 0) {
                    PlaceRow(name: snap.placeName, font: 16)
                    BigTemp(text: snap.tempLabel, size: 50, celsius: snap.tempC, coloured: snap.tempColour ?? true)
                }
                Spacer(minLength: 4)
                VStack(alignment: .trailing, spacing: 2) {
                    WeatherGlyph(code: snap.code, day: snap.daytime, size: 22)
                        .padding(.top, 4)
                    Text(snap.condition)
                        .font(.system(size: 14, weight: .semibold))
                        .soft()
                        .lineLimit(1)
                    HiLo(snap: snap, size: 13)
                }
                .frame(maxWidth: 170, alignment: .trailing)
            }

            if let hint = snap.dayHint, !hint.isEmpty {
                HintLine(text: hint, size: 12)
            }

            if hasHours {
                Panel { HourStrip(snap: snap, now: now, count: 6) }
            }

            if days.count >= 3 {
                let minAll = days.map { $0.loC }.min() ?? 0
                let maxAll = days.map { $0.hiC }.max() ?? 1
                Panel {
                    VStack(spacing: 2) {
                        ForEach(Array(days.enumerated()), id: \.offset) { pair in
                            DayRow(day: pair.element, snap: snap, minAll: minAll, maxAll: maxAll, today: pair.offset == 0)
                        }
                    }
                    .frame(maxHeight: .infinity)
                }
            } else {
                MetricGrid(snap: snap)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

// MARK: - Lock Screen

@available(iOS 16.0, *)
private struct AccessoryView: View {
    var snap: WidgetSnapshot
    var family: WidgetFamily

    var body: some View {
        switch family {
        case .accessoryCircular:
            CircularAccessory(snap: snap)
        case .accessoryRectangular:
            RectangularAccessory(snap: snap)
        default:
            InlineAccessory(snap: snap)
        }
    }
}

@available(iOS 16.0, *)
private struct CircularAccessory: View {
    var snap: WidgetSnapshot

    var body: some View {
        if let lo = snap.lowC, let hi = snap.highC, hi > lo {
            Gauge(value: min(max(snap.tempC, lo), hi), in: lo ... hi) {
                Image(systemName: weatherSymbol(snap.code, day: snap.daytime))
            } currentValueLabel: {
                Text(snap.tempLabel)
            } minimumValueLabel: {
                Text(snap.lowLabel ?? "")
            } maximumValueLabel: {
                Text(snap.highLabel ?? "")
            }
            .gaugeStyle(.accessoryCircular)
        } else {
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: weatherSymbol(snap.code, day: snap.daytime))
                        .font(.system(size: 13))
                    Text(snap.tempLabel)
                        .font(.system(size: 17, weight: .semibold, design: .rounded))
                }
            }
        }
    }
}

@available(iOS 16.0, *)
private struct RectangularAccessory: View {
    var snap: WidgetSnapshot

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Image(systemName: weatherSymbol(snap.code, day: snap.daytime))
                    .font(.system(size: 13, weight: .semibold))
                Text(snap.placeName)
                    .font(.system(size: 13, weight: .semibold))
                    .lineLimit(1)
            }
            .widgetAccentable()
            Text("\(snap.tempLabel) \(snap.condition)")
                .font(.system(size: 15, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            if let hi = snap.highLabel, let lo = snap.lowLabel {
                Text("H:\(hi) L:\(lo)")
                    .font(.system(size: 13))
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

@available(iOS 16.0, *)
private struct InlineAccessory: View {
    var snap: WidgetSnapshot

    var body: some View {
        Label("\(snap.tempLabel) \(snap.condition)", systemImage: weatherSymbol(snap.code, day: snap.daytime))
    }
}

private struct EmptyWidget: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                SolaraMark(size: 14)
                Text("Solara")
                    .font(.system(size: 15, weight: .semibold))
                    .soft()
            }
            Spacer(minLength: 0)
            Text("Open Solara once and your weather will show up here.")
                .font(.system(size: 12, weight: .medium))
                .soft(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

// MARK: - Snow / rain countdown Live Activity

#if canImport(ActivityKit)
/// Keep identical to SolaraPrecipAttributes in the SolaraWidget Capacitor plugin.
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

@available(iOS 16.1, *)
private func precipSymbol(_ kind: String) -> String {
    switch kind {
    case "snow": return "cloud.snow.fill"
    case "mix": return "cloud.sleet.fill"
    default: return "cloud.rain.fill"
    }
}

@available(iOS 16.1, *)
private func precipWord(_ kind: String) -> String {
    switch kind {
    case "snow": return "Snow"
    case "mix": return "Freezing rain"
    default: return "Rain"
    }
}

/// "in 12 min" counting down, or "until 3:40 PM" once it has started
@available(iOS 16.1, *)
private struct PrecipTimer: View {
    var state: SolaraPrecipAttributes.ContentState
    var size: CGFloat = 15

    var body: some View {
        if state.startsAt > Date() {
            HStack(spacing: 3) {
                Text("in")
                Text(timerInterval: Date() ... state.startsAt, countsDown: true)
                    .monospacedDigit()
                    .frame(maxWidth: 64, alignment: .leading)
            }
            .font(.system(size: size, weight: .semibold, design: .rounded))
        } else {
            Text("until \(state.endsAt, style: .time)")
                .font(.system(size: size, weight: .semibold, design: .rounded))
        }
    }
}

@available(iOS 16.1, *)
struct PrecipLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SolaraPrecipAttributes.self) { context in
            // Lock Screen / banner
            HStack(spacing: 12) {
                Image(systemName: precipSymbol(context.state.kind))
                    .symbolRenderingMode(.multicolor)
                    .font(.system(size: 30))
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.state.headline)
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundColor(.white)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        PrecipTimer(state: context.state, size: 14)
                            .foregroundColor(Color(red: 0.62, green: 0.85, blue: 1.0))
                        if !context.state.detail.isEmpty {
                            Text(context.state.detail)
                                .font(.system(size: 13))
                                .foregroundColor(.white.opacity(0.75))
                                .lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .activityBackgroundTint(Color(red: 0.12, green: 0.17, blue: 0.27).opacity(0.92))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: precipSymbol(context.state.kind))
                        .symbolRenderingMode(.multicolor)
                        .font(.system(size: 26))
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PrecipTimer(state: context.state, size: 15)
                        .foregroundColor(Color(red: 0.62, green: 0.85, blue: 1.0))
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(context.state.headline).font(.system(size: 15, weight: .semibold))
                        if !context.state.detail.isEmpty {
                            Text(context.state.detail).font(.system(size: 13)).foregroundColor(.white.opacity(0.75))
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } compactLeading: {
                Image(systemName: precipSymbol(context.state.kind))
                    .symbolRenderingMode(.multicolor)
            } compactTrailing: {
                if context.state.startsAt > Date() {
                    Text(timerInterval: Date() ... context.state.startsAt, countsDown: true)
                        .monospacedDigit()
                        .frame(maxWidth: 44)
                        .font(.system(size: 13, weight: .semibold))
                } else {
                    Text(precipWord(context.state.kind))
                        .font(.system(size: 13, weight: .semibold))
                }
            } minimal: {
                Image(systemName: precipSymbol(context.state.kind))
                    .symbolRenderingMode(.multicolor)
            }
            .widgetURL(URL(string: "solara://home"))
        }
    }
}
#endif
