import SwiftUI

@main
struct AtlasApp: App {
    var body: some Scene {
        WindowGroup {
            WebScreen()
                .ignoresSafeArea()
                .background(Color(uiColor: WebScreen.paper).ignoresSafeArea())
        }
    }
}
