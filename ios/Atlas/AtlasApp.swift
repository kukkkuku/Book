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
    static let forest = Color(red: 0.176, green: 0.290, blue: 0.357)
    static let forestSoft = Color(red: 0.867, green: 0.906, blue: 0.933)
    static let bg = Color(red: 0.961, green: 0.953, blue: 0.933)
    static let paper = Color(red: 1.0, green: 0.988, blue: 0.957)
    static let ink = Color(red: 0.118, green: 0.169, blue: 0.204)
    static let ink2 = Color(red: 0.420, green: 0.447, blue: 0.502)
    static let line = Color(red: 0.898, green: 0.886, blue: 0.855)
    static let danger = Color(red: 0.725, green: 0.110, blue: 0.110)

    static let pastels: [Color] = [
        Color(red: 0.84, green: 0.89, blue: 0.92), Color(red: 0.90, green: 0.86, blue: 0.80),
        Color(red: 0.86, green: 0.90, blue: 0.84), Color(red: 0.93, green: 0.84, blue: 0.84),
        Color(red: 0.89, green: 0.86, blue: 0.94), Color(red: 0.94, green: 0.90, blue: 0.75),
    ]

    static func pastel(_ s: String) -> Color {
        var h: UInt32 = 0
        for u in s.unicodeScalars { h = h &* 31 &+ u.value }
        return pastels[Int(h % 100000) % pastels.count]
    }
}
