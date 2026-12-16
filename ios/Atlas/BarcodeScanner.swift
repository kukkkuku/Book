import AVFoundation
import UIKit

/// 책 뒷면 바코드(ISBN)를 카메라로 비추기만 하면 바로 읽는 화면. 사진을 찍지 않는다.
/// 끝나면 done(읽은 숫자) · done("photo")(사진으로 찍기를 고름) · done(nil)(닫음)
final class BarcodeScanner: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let session = AVCaptureSession()
    private var preview: AVCaptureVideoPreviewLayer?
    private var finished = false
    private let done: (String?) -> Void
    private let hint = UILabel()

    init(done: @escaping (String?) -> Void) {
        self.done = done
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }
    required init?(coder: NSCoder) { fatalError() }

    static func present(from top: UIViewController, done: @escaping (String?) -> Void) {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: top.present(BarcodeScanner(done: done), animated: true)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { ok in
                DispatchQueue.main.async { if ok { top.present(BarcodeScanner(done: done), animated: true) } else { done("denied") } }
            }
        default: done("denied")
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        guard let cam = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: cam), session.canAddInput(input) else {
            hint.text = "카메라를 열 수 없어요"; layoutUI(); return
        }
        session.addInput(input)
        let out = AVCaptureMetadataOutput()
        if session.canAddOutput(out) {
            session.addOutput(out)
            out.setMetadataObjectsDelegate(self, queue: .main)
            out.metadataObjectTypes = [.ean13, .ean8, .upce].filter { out.availableMetadataObjectTypes.contains($0) }
        }
        // 가까이 대도 초점이 잘 맞게
        if (try? cam.lockForConfiguration()) != nil {
            if cam.isAutoFocusRangeRestrictionSupported { cam.autoFocusRangeRestriction = .near }
            if cam.isFocusModeSupported(.continuousAutoFocus) { cam.focusMode = .continuousAutoFocus }
            cam.unlockForConfiguration()
        }
        let p = AVCaptureVideoPreviewLayer(session: session)
        p.videoGravity = .resizeAspectFill
        view.layer.addSublayer(p)
        preview = p
        hint.text = "책 뒷면 바코드를 네모 안에 비춰 주세요"
        layoutUI()
        DispatchQueue.global(qos: .userInitiated).async { [session] in session.startRunning() }
    }

    private let frameView = UIView()
    private func layoutUI() {
        frameView.layer.borderColor = UIColor.white.cgColor
        frameView.layer.borderWidth = 3
        frameView.layer.cornerRadius = 16
        frameView.isUserInteractionEnabled = false
        view.addSubview(frameView)
        hint.textColor = .white
        hint.font = .systemFont(ofSize: 17, weight: .semibold)
        hint.textAlignment = .center
        hint.numberOfLines = 0
        view.addSubview(hint)
        let close = button("닫기") { [weak self] in self?.finish(nil) }
        let photo = button("사진으로 찍기") { [weak self] in self?.finish("photo") }
        let row = UIStackView(arrangedSubviews: [close, photo])
        row.axis = .horizontal; row.spacing = 14; row.distribution = .fillEqually
        row.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(row)
        hint.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            row.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 20),
            row.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -20),
            row.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
            row.heightAnchor.constraint(equalToConstant: 54),
            hint.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            hint.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
            hint.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
        ])
    }

    private func button(_ title: String, _ action: @escaping () -> Void) -> UIButton {
        var c = UIButton.Configuration.filled()
        c.title = title
        c.baseBackgroundColor = UIColor(white: 1, alpha: 0.22)
        c.baseForegroundColor = .white
        c.cornerStyle = .large
        return UIButton(configuration: c, primaryAction: UIAction { _ in action() })
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
        let w = view.bounds.width * 0.82, h = w * 0.5
        frameView.frame = CGRect(x: (view.bounds.width - w) / 2, y: view.bounds.midY - h / 2 - 40, width: w, height: h)
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard !finished else { return }
        for o in objects {
            guard let code = (o as? AVMetadataMachineReadableCodeObject)?.stringValue else { continue }
            let digits = code.filter(\.isNumber)
            // 책 바코드(ISBN)는 978·979 로 시작하는 13자리. 다른 바코드(가격표 등)는 건너뛴다
            if digits.count == 13, digits.hasPrefix("978") || digits.hasPrefix("979") {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                return finish(digits)
            } else {
                hint.text = "책 바코드가 아니에요. 978·979로 시작하는 바코드를 비춰 주세요"
            }
        }
    }

    private func finish(_ value: String?) {
        guard !finished else { return }
        finished = true
        let s = session
        DispatchQueue.global(qos: .userInitiated).async { s.stopRunning() }
        dismiss(animated: true) { [done] in done(value) }
    }
}
