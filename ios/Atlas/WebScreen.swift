import SwiftUI
import WebKit

/// 앱 화면 전체 = 웹 버전(저장소 루트의 index.html · js · css …)을 담은 WKWebView. 주소는 app://localhost/
struct WebScreen: UIViewRepresentable {
    /// 웹 버전의 바탕색(css 의 --bg)
    /// 웹 화면 바탕과 같은 색: 밝게 #F4EFEB · 어둡게 #171513
    static let paper = UIColor { t in
        t.userInterfaceStyle == .dark ? UIColor(red: 0.090, green: 0.082, blue: 0.075, alpha: 1) : UIColor(red: 0.957, green: 0.937, blue: 0.922, alpha: 1)
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let co = context.coordinator
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AppSchemeHandler(legacy: co.legacy), forURLScheme: "app")
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addScriptMessageHandler(co.bridge, contentWorld: .page, name: "atlas")
        // 웹 화면이 아이폰 앱 안이라는 것과 설치한 날짜를 알게 한다
        config.userContentController.addUserScript(WKUserScript(source: "window.__atlasApp = { builtAt: \"\(Self.builtAt)\" };", injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = co
        web.uiDelegate = co
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = Self.paper
        web.scrollView.backgroundColor = Self.paper
        #if DEBUG
        web.isInspectable = true
        #endif
        web.hideKeyboardAccessory()
        web.load(URLRequest(url: URL(string: "app://localhost/index.html")!))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    /// 빌드한 날짜(실행 파일이 만들어진 때)
    private static var builtAt: String {
        guard let url = Bundle.main.executableURL,
              let d = try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate else { return "" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd HH:mm"
        return f.string(from: d)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let bridge = NativeBridge()
        let legacy = LegacyStore()

        // 앱 밖 주소(키 신청 · 인스타그램 열기)는 사파리나 해당 앱으로 연다
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            if ["app", "about", "blob", "data"].contains(url.scheme ?? "") { return decisionHandler(.allow) }
            if ["http", "https", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url, ["http", "https"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            return nil
        }

        // 메모리가 모자라 화면이 꺼지면 다시 연다(자료는 저장돼 있다)
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            guard let top = NativeBridge.topViewController() else { return completionHandler() }
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler() })
            top.present(a, animated: true)
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            guard let top = NativeBridge.topViewController() else { return completionHandler(false) }
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler(true) })
            top.present(a, animated: true)
        }
    }
}

extension WKWebView {
    /// 글을 칠 때 키보드 위에 뜨는 ∧ ∨ ✓ 막대를 없앤다.
    /// 웹 화면의 입력 부분(WKContentView)을 inputAccessoryView 가 nil 인 하위 클래스로 바꿔 끼우는 방법이라, 입력 · 키보드 동작은 그대로다.
    func hideKeyboardAccessory() {
        guard let content = scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
        let base: AnyClass = type(of: content)
        let name = "\(NSStringFromClass(base))_NoAccessory"
        var made: AnyClass? = NSClassFromString(name)
        if made == nil {
            guard let c = objc_allocateClassPair(base, name, 0) else { return }
            let block: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
            class_addMethod(c, NSSelectorFromString("inputAccessoryView"), imp_implementationWithBlock(block), "@@:")
            objc_registerClassPair(c)
            made = c
        }
        if let c = made { object_setClass(content, c) }
    }
}
