import Foundation
import WebKit

/// app://localhost/… 요청에 앱 안 www 폴더(저장소의 웹 버전 파일)를 내어 준다. /__legacy/ 는 예전 앱의 자료.
final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.resourceURL!.appending(path: "www").standardizedFileURL
    private let legacy: LegacyStore

    init(legacy: LegacyStore) { self.legacy = legacy }

    private static let mime: [String: String] = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
        "json": "application/json; charset=utf-8", "webmanifest": "application/manifest+json", "svg": "image/svg+xml",
        "png": "image/png", "jpg": "image/jpeg", "wasm": "application/wasm", "gz": "application/octet-stream",
        "ttf": "font/ttf", "woff2": "font/woff2",
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        if path.hasPrefix("/__legacy/") {
            do {
                let (data, type) = try MainActor.assumeIsolated { try legacy.respond(path) }
                reply(task, url, 200, type, data)
            } catch LegacyStore.Failure.notFound {
                reply(task, url, 404, "text/plain", Data())
            } catch {
                reply(task, url, 500, "text/plain", Data()) // 못 연 것과 없는 것을 구분해, 웹 쪽이 다음에 다시 옮겨 보게 한다
            }
            return
        }
        let file = root.appending(path: String(path.dropFirst())).standardizedFileURL
        // www 밖의 파일은 내어 주지 않는다
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            return reply(task, url, 404, "text/plain", Data("not found".utf8))
        }
        reply(task, url, 200, Self.mime[file.pathExtension.lowercased()] ?? "application/octet-stream", data)
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private func reply(_ task: WKURLSchemeTask, _ url: URL, _ status: Int, _ type: String, _ data: Data) {
        task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*",
        ])!)
        task.didReceive(data)
        task.didFinish()
    }
}
