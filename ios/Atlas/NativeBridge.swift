import UIKit
import Vision
import WebKit

/// 웹 화면(js/native.js)이 부르는 아이폰 기능: 공유 창(파일 저장 · 사진 저장 · 인스타그램) · 복사 · 사진 속 글자 읽기.
/// 파일은 조각으로 나눠 받아 임시 폴더에 모은다(큰 백업 · PDF도 메모리를 많이 쓰지 않게).
final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply {
    private var files: [Int: URL] = [:]
    private var nextId = 1
    private let dir = FileManager.default.temporaryDirectory.appending(path: "share")

    override init() {
        super.init()
        try? FileManager.default.removeItem(at: dir) // 지난번에 남은 임시 파일
    }

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "app",
              let body = message.body as? [String: Any], let op = body["op"] as? String else { return replyHandler(nil, "bad request") }
        switch op {
        case "copy":
            UIPasteboard.general.string = body["text"] as? String ?? ""
            replyHandler(true, nil)
        case "fileBegin":
            do { replyHandler(try begin(body["name"] as? String ?? "file"), nil) } catch { replyHandler(nil, error.localizedDescription) }
        case "fileChunk":
            do {
                guard let id = body["id"] as? Int, let url = files[id], let d = Data(base64Encoded: body["data"] as? String ?? "") else { return replyHandler(nil, "bad chunk") }
                let h = try FileHandle(forWritingTo: url)
                defer { try? h.close() }
                try h.seekToEnd()
                try h.write(contentsOf: d)
                replyHandler(true, nil)
            } catch { replyHandler(nil, error.localizedDescription) }
        case "ocr":
            guard let d = Data(base64Encoded: body["data"] as? String ?? "") else { return replyHandler(nil, "bad image") }
            Self.readText(d, replyHandler)
        case "share":
            share(body["ids"] as? [Int] ?? [], text: body["text"] as? String ?? "", from: message.webView, replyHandler)
        default:
            replyHandler(nil, "unknown op")
        }
    }

    private func begin(_ name: String) throws -> Int {
        let id = nextId
        nextId += 1
        let folder = dir.appending(path: String(id))
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let safe = name.replacingOccurrences(of: "/", with: " ").trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        let url = folder.appending(path: safe.isEmpty ? "file" : safe)
        guard FileManager.default.createFile(atPath: url.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
        files[id] = url
        return id
    }

    /// 사진 속 글줄을 애플 글자 인식으로 읽는다(기기 안에서만). 한글 띄어쓰기가 웹용 엔진보다 훨씬 정확하다.
    /// 돌려주는 값: [{ text, conf, x0, x1, y, yb, h }] (사진 픽셀 기준, h 는 글줄의 높이)
    private static func readText(_ data: Data, _ reply: @escaping (Any?, String?) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            var lines: [[String: Any]] = [], failed: String?
            if let cg = UIImage(data: data)?.cgImage {
                let W = CGFloat(cg.width), H = CGFloat(cg.height)
                let request = VNRecognizeTextRequest()
                request.recognitionLevel = .accurate
                request.recognitionLanguages = ["ko-KR", "en-US"]
                request.usesLanguageCorrection = true
                do {
                    try VNImageRequestHandler(cgImage: cg).perform([request])
                    for o in request.results ?? [] {
                        guard let t = o.topCandidates(1).first else { continue }
                        // 기울어진 줄도 글자 높이를 바로 재도록 네 꼭짓점으로 계산한다
                        let h = hypot((o.topLeft.x - o.bottomLeft.x) * W, (o.topLeft.y - o.bottomLeft.y) * H)
                        let mid = (1 - o.boundingBox.midY) * H
                        lines.append(["text": t.string, "conf": Double(t.confidence) * 100, "x0": Double(o.boundingBox.minX * W), "x1": Double(o.boundingBox.maxX * W),
                                      "y": Double(mid - h / 2), "yb": Double(mid + h / 2), "h": Double(h)])
                    }
                } catch { failed = error.localizedDescription }
            } else { failed = "bad image" }
            DispatchQueue.main.async { if let failed { reply(nil, failed) } else { reply(lines, nil) } }
        }
    }

    private func share(_ ids: [Int], text: String, from web: UIView?, _ reply: @escaping (Any?, String?) -> Void) {
        var items: [Any] = ids.compactMap { files[$0] }
        if items.isEmpty, !text.isEmpty { items = [text] }
        guard !items.isEmpty, let top = Self.topViewController() else { return reply(nil, "nothing to share") }
        let vc = UIActivityViewController(activityItems: items, applicationActivities: nil)
        vc.popoverPresentationController?.sourceView = web
        if let web { vc.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: web.bounds.maxY - 60, width: 1, height: 1) }
        vc.completionWithItemsHandler = { [weak self] activity, done, _, _ in
            // 공유 창 안에서 한 가지를 끝내거나 닫으면 한 번 온다
            for id in ids {
                if let url = self?.files.removeValue(forKey: id) {
                    // 받은 앱이 아직 읽는 중일 수 있어 조금 뒤에 지운다
                    DispatchQueue.main.asyncAfter(deadline: .now() + 120) { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
                }
            }
            _ = activity
            reply(done, nil)
        }
        top.present(vc, animated: true)
    }

    static func topViewController() -> UIViewController? {
        var vc = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).first { $0.isKeyWindow }?.rootViewController
        while let next = vc?.presentedViewController, !next.isBeingDismissed { vc = next }
        return vc
    }
}
