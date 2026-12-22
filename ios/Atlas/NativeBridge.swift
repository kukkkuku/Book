import ImageIO
import PhotosUI
import UIKit
import UniformTypeIdentifiers
import Vision
import WebKit

/// 웹 화면(js/native.js)이 부르는 아이폰 기능: 공유 창(파일 저장 · 사진 저장 · 인스타그램) · 복사 · 사진 속 글자 읽기 · 구글 로그인(동기화).
/// 파일은 조각으로 나눠 받아 임시 폴더에 모은다(큰 백업 · PDF도 메모리를 많이 쓰지 않게).
final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply {
    private var files: [Int: URL] = [:]
    private var nextId = 1
    private var album: AlbumPicker?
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
        case "pasteAsk": // AI 인사이트: 복사해 온 AI 답 붙여넣기. 아이폰의 「붙여넣기」 단추가 있는 작은 창을 띄운다 (그 단추를 눌러야만 읽는다)
            guard let top = Self.topViewController() else { return replyHandler("", nil) }
            let vc = PasteSheet { text in replyHandler(text, nil) }
            if let sheet = vc.sheetPresentationController {
                sheet.detents = [.custom { _ in 280 }]
                sheet.prefersGrabberVisible = true
            }
            vc.presentationController?.delegate = vc
            top.present(vc, animated: true)
        case "pasteHas": // 복사해 둔 글이 있는지만 본다 (내용은 읽지 않아 「붙여넣기 허용」을 묻지 않는다)
            replyHandler(UIPasteboard.general.hasStrings, nil)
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
        case "turn":
            guard let d = Data(base64Encoded: body["data"] as? String ?? "") else { return replyHandler(nil, "bad image") }
            Self.textTurn(d, replyHandler)
        case "album":
            guard album == nil, let top = Self.topViewController() else { return replyHandler([String](), nil) }
            album = AlbumPicker(many: body["many"] as? Bool ?? false, from: top) { [weak self] photos in self?.album = nil; replyHandler(photos, nil) }
        case "scan":
            guard let top = Self.topViewController() else { return replyHandler(nil, nil) }
            BarcodeScanner.present(from: top) { code in replyHandler(code, nil) }
        case "gSignIn":
            GoogleLogin.shared.signIn(clientId: body["clientId"] as? String ?? "", reply: replyHandler)
        case "gToken":
            GoogleLogin.shared.refresh(clientId: body["clientId"] as? String ?? "", reply: replyHandler)
        case "gSignOut":
            GoogleLogin.shared.signOut()
            replyHandler(true, nil)
        case "scheme":
            Scheme.save(body["mode"] as? String ?? "system")
            replyHandler(true, nil)
        case "image": // 공개 표지 그림 받기: 웹 화면은 다른 누리집의 그림을 직접 읽지 못해서 앱이 대신 받는다
            Self.fetchImage(body["url"] as? String ?? "", replyHandler)
        case "share":
            share(body["ids"] as? [Int] ?? [], text: body["text"] as? String ?? "", from: message.webView, replyHandler)
        default:
            replyHandler(nil, "unknown op")
        }
    }

    /// 쿠키 · 저장 없이 그림만 받는 연결
    private static let imageSession = URLSession(configuration: .ephemeral)

    /// https 주소의 그림만, 8MB까지. 돌려주는 값: { type, data(base64) }
    private static func fetchImage(_ address: String, _ reply: @escaping (Any?, String?) -> Void) {
        guard let url = URL(string: address), url.scheme == "https", url.host != nil else { return reply(nil, "bad url") }
        var req = URLRequest(url: url, timeoutInterval: 10)
        req.setValue("image/*", forHTTPHeaderField: "Accept")
        imageSession.dataTask(with: req) { data, res, _ in
            let http = res as? HTTPURLResponse
            let type = (http?.value(forHTTPHeaderField: "Content-Type") ?? "").split(separator: ";").first.map { $0.trimmingCharacters(in: .whitespaces).lowercased() } ?? ""
            let ok = http?.statusCode == 200 && type.hasPrefix("image/") && (data?.count ?? 0) <= 8_000_000
            DispatchQueue.main.async {
                if ok, let data { reply(["type": type, "data": data.base64EncodedString()], nil) } else { reply(nil, "no image") }
            }
        }.resume()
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

    /// 글자가 바로 서려면 사진을 시계 방향으로 몇 도(0 · 90 · 180 · 270) 돌려야 하는지. 글자가 적거나 방향이 섞이면 0
    private static func textTurn(_ data: Data, _ reply: @escaping (Any?, String?) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            var votes = [0.0, 0.0, 0.0, 0.0]
            if let cg = UIImage(data: data)?.cgImage {
                let W = CGFloat(cg.width), H = CGFloat(cg.height)
                let request = VNRecognizeTextRequest()
                request.recognitionLevel = .accurate
                request.recognitionLanguages = ["ko-KR", "en-US"]
                request.usesLanguageCorrection = false
                try? VNImageRequestHandler(cgImage: cg).perform([request])
                for o in request.results ?? [] {
                    guard let t = o.topCandidates(1).first else { continue }
                    let letters = t.string.filter { $0.isLetter || $0.isNumber }.count
                    // 글줄이 시작하는 쪽에서 끝나는 쪽으로 향하는 방향
                    let angle = atan2((o.topRight.y - o.topLeft.y) * H, (o.topRight.x - o.topLeft.x) * W) * 180 / .pi
                    votes[(Int((angle / 90).rounded()) + 4) % 4] += Double(letters) * Double(t.confidence)
                }
            }
            let best = votes.indices.max { votes[$0] < votes[$1] } ?? 0
            let sure = votes[best] >= 5 && votes[best] >= votes.reduce(0, +) * 0.65
            DispatchQueue.main.async { reply(sure ? best * 90 : 0, nil) }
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

/// 앨범을 바로 연다(웹 파일 선택이 띄우는 ‘사진 보관함 · 사진 찍기 · 파일 선택’ 메뉴를 거치지 않게).
/// 고른 사진을 똑바로 세운 긴 변 2400px JPEG(base64)로 돌려준다. 사진 접근 권한은 필요 없다(고른 사진만 받는다).
final class AlbumPicker: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
    private var finish: (([String]) -> Void)?

    init(many: Bool, from top: UIViewController, finish: @escaping ([String]) -> Void) {
        self.finish = finish
        super.init()
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = many ? 20 : 1
        config.selection = many ? .ordered : .default
        let vc = PHPickerViewController(configuration: config)
        vc.delegate = self
        vc.presentationController?.delegate = self
        top.present(vc, animated: true)
    }

    func presentationControllerDidDismiss(_ p: UIPresentationController) { done([]) } // 아래로 끌어 닫았을 때

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        Task { @MainActor in
            var photos: [String] = []
            for r in results { if let s = await Self.load(r.itemProvider) { photos.append(s) } }
            done(photos)
        }
    }

    @MainActor private func done(_ photos: [String]) { finish?(photos); finish = nil }

    private static func load(_ item: NSItemProvider) async -> String? {
        await withCheckedContinuation { c in
            item.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
                let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2400]
                guard let data, let src = CGImageSourceCreateWithData(data as CFData, nil), let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, options as CFDictionary) else { return c.resume(returning: nil) }
                c.resume(returning: UIImage(cgImage: cg).jpegData(compressionQuality: 0.92)?.base64EncodedString())
            }
        }
    }
}

/// 화면 색 설정: 「system」(아이폰 설정 따라가기) · 「light」 · 「dark」. 웹 화면(js/scheme.js)이 고르면 여기에 저장하고 창 전체에 적용한다.
/// 창에 적용하면 웹 화면의 prefers-color-scheme · 상태 막대 글씨 색이 함께 따라간다. 앱을 다시 열 때도 웹 화면이 뜨기 전에 적용한다.
enum Scheme {
    private static let key = "scheme"
    static func save(_ mode: String) {
        UserDefaults.standard.set(mode, forKey: key)
        apply()
    }
    static func apply() {
        let mode = UserDefaults.standard.string(forKey: key) ?? "system"
        let style: UIUserInterfaceStyle = mode == "dark" ? .dark : mode == "light" ? .light : .unspecified
        for scene in UIApplication.shared.connectedScenes {
            for w in (scene as? UIWindowScene)?.windows ?? [] { w.overrideUserInterfaceStyle = style }
        }
    }
}

/// 복사해 둔 글을 받는 작은 창. 아이폰이 주는 「붙여넣기」 단추(UIPasteControl)는 누르는 것 자체가 허락이라,
/// 웹 화면의 작은 말풍선이나 「붙여넣기 허용」 창처럼 놓치거나 막힐 일이 없다.
final class PasteSheet: UIViewController, UIAdaptivePresentationControllerDelegate {
    private var done: ((String) -> Void)?

    init(done: @escaping (String) -> Void) {
        self.done = done
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        pasteConfiguration = UIPasteConfiguration(forAccepting: NSString.self)

        let title = UILabel()
        title.text = "복사한 AI 답 붙여넣기"
        title.font = .preferredFont(forTextStyle: .headline)
        title.textAlignment = .center

        let hint = UILabel()
        hint.text = "아래 「붙여넣기」를 누르면 복사해 둔 글을 가져와요.\n단추가 흐리면 이 기기에 복사해 둔 글이 없는 거예요."
        hint.font = .preferredFont(forTextStyle: .subheadline)
        hint.textColor = .secondaryLabel
        hint.numberOfLines = 0
        hint.textAlignment = .center

        let cfg = UIPasteControl.Configuration()
        cfg.displayMode = .iconAndLabel
        cfg.cornerStyle = .large
        // 색은 아이폰 기본 그대로 둔다: 글자가 흐리게 보이는 색을 주면 아이폰이 붙여넣기를 말없이 막는다
        let paste = UIPasteControl(configuration: cfg)
        paste.target = self
        paste.heightAnchor.constraint(equalToConstant: 56).isActive = true

        var cc = UIButton.Configuration.plain()
        cc.title = "취소"
        let cancel = UIButton(configuration: cc, primaryAction: UIAction { [weak self] _ in self?.finish("") })

        let stack = UIStackView(arrangedSubviews: [title, hint, paste, cancel])
        stack.axis = .vertical
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.topAnchor, constant: 34),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
        ])
    }

    // 「붙여넣기」 단추를 누르면 아이폰이 복사해 둔 것을 이리로 넘겨 준다
    override func paste(itemProviders: [NSItemProvider]) {
        // 단추로 못 받으면 앱이 직접 읽어 본다 (이때는 아이폰이 「붙여넣기 허용」을 물을 수 있다)
        guard let p = itemProviders.first(where: { $0.canLoadObject(ofClass: NSString.self) }) else { return finish(UIPasteboard.general.string ?? "") }
        _ = p.loadObject(ofClass: NSString.self) { [weak self] s, _ in
            let text = (s as? String) ?? ""
            DispatchQueue.main.async { self?.finish(text.isEmpty ? (UIPasteboard.general.string ?? "") : text) }
        }
    }

    private func finish(_ text: String) {
        guard let done else { return }
        self.done = nil
        dismiss(animated: true) { done(text) }
    }

    // 창을 아래로 쓸어 닫은 경우
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        guard let done else { return }
        self.done = nil
        done("")
    }
}
