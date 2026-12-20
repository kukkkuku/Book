import SwiftUI

@main
struct AtlasApp: App {
    var body: some Scene {
        WindowGroup {
            WebScreen()
                .ignoresSafeArea()
                .background(Color(uiColor: WebScreen.paper).ignoresSafeArea())
                .onAppear { Scheme.apply(); DispatchQueue.main.async { Scheme.apply() } } // 화면 색 설정(시스템 따라가기 · 밝게 · 어둡게): 상태 막대 글씨 색도 함께 바뀐다
        }
    }
}
