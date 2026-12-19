import SwiftUI

@main
struct AtlasApp: App {
    var body: some Scene {
        WindowGroup {
            WebScreen()
                .ignoresSafeArea()
                .background(Color(uiColor: WebScreen.paper).ignoresSafeArea())
                .preferredColorScheme(.light) // 화면은 늘 밝은 색이라 상태 막대 글씨도 늘 검게
        }
    }
}
