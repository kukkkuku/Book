import SwiftUI
import SwiftData

@main
struct AtlasApp: App {
    var body: some Scene {
        WindowGroup {
            LibraryView()
                .tint(Theme.forest)
        }
        .modelContainer(for: [Shelf.self, Book.self, BookPhoto.self, Excerpt.self])
    }
}

/// 웹 버전(독서 아틀라스 PWA)과 같은 색
enum Theme {
    /// 강조 글자 · 아이콘
    static let forest = adaptive((0.176, 0.290, 0.357), dark: (0.588, 0.773, 0.871))
    /// 흰 글자를 올리는 강조 배경(버튼)
    static let forestFill = adaptive((0.176, 0.290, 0.357), dark: (0.243, 0.412, 0.506))
    static let forestSoft = adaptive((0.867, 0.906, 0.933), dark: (0.149, 0.212, 0.251))
    static let bg = adaptive((0.961, 0.953, 0.933), dark: (0.071, 0.078, 0.086))
    static let paper = adaptive((1.0, 0.988, 0.957), dark: (0.122, 0.133, 0.145))
    /// 보조 버튼 배경
    static let soft = adaptive((0.92, 0.91, 0.86), dark: (0.196, 0.212, 0.231))
    static let ink = adaptive((0.118, 0.169, 0.204), dark: (0.925, 0.918, 0.894))
    static let ink2 = adaptive((0.420, 0.447, 0.502), dark: (0.639, 0.659, 0.694))
    static let line = adaptive((0.898, 0.886, 0.855), dark: (0.216, 0.231, 0.251))
    static let danger = adaptive((0.725, 0.110, 0.110), dark: (0.957, 0.478, 0.459))

    /// 표지가 없는 책의 바탕색
    static let pastels: [Color] = [
        adaptive((0.84, 0.89, 0.92), dark: (0.20, 0.28, 0.33)), adaptive((0.90, 0.86, 0.80), dark: (0.32, 0.27, 0.21)),
        adaptive((0.86, 0.90, 0.84), dark: (0.22, 0.30, 0.22)), adaptive((0.93, 0.84, 0.84), dark: (0.35, 0.23, 0.24)),
        adaptive((0.89, 0.86, 0.94), dark: (0.27, 0.24, 0.35)), adaptive((0.94, 0.90, 0.75), dark: (0.33, 0.29, 0.17)),
    ]

    /// 밝은 화면과 어두운 화면에서 다른 색을 쓴다
    private static func adaptive(_ light: (Double, Double, Double), dark: (Double, Double, Double)) -> Color {
        Color(uiColor: UIColor { t in
            let c = t.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: c.0, green: c.1, blue: c.2, alpha: 1)
        })
    }

    static func pastel(_ s: String) -> Color {
        var h: UInt32 = 0
        for u in s.unicodeScalars { h = h &* 31 &+ u.value }
        return pastels[Int(h % 100000) % pastels.count]
    }
}
