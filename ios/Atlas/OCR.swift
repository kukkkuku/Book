import UIKit
import Vision
import ImageIO

// 기기 안에서 글자 · 바코드를 읽는다 (서버로 보내지 않음). 웹 버전의 Tesseract 대신 애플 Vision을 쓴다.

extension CGImagePropertyOrientation {
    init(_ o: UIImage.Orientation) {
        switch o {
        case .up: self = .up
        case .upMirrored: self = .upMirrored
        case .down: self = .down
        case .downMirrored: self = .downMirrored
        case .left: self = .left
        case .leftMirrored: self = .leftMirrored
        case .right: self = .right
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}

extension UIImage {
    /// 긴 변이 maxSide 이하가 되게 줄인다
    func downscaled(maxSide: CGFloat) -> UIImage {
        let longest = max(size.width, size.height)
        guard longest > maxSide else { return self }
        let k = maxSide / longest
        let target = CGSize(width: (size.width * k).rounded(), height: (size.height * k).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in
            self.draw(in: CGRect(origin: .zero, size: target))
        }
    }
}

enum OCR {
    /// 사진 속 글자를 위에서 아래 순서로 읽는다
    static func readText(_ image: UIImage) async -> String {
        guard let cg = image.cgImage else { return "" }
        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        return await withCheckedContinuation { cont in
            DispatchQueue.global(qos: .userInitiated).async {
                let request = VNRecognizeTextRequest()
                request.recognitionLevel = .accurate
                request.recognitionLanguages = ["ko-KR", "en-US"]
                request.usesLanguageCorrection = true
                let handler = VNImageRequestHandler(cgImage: cg, orientation: orientation, options: [:])
                do { try handler.perform([request]) } catch {
                    cont.resume(returning: "")
                    return
                }
                let obs = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
                let lines = obs.compactMap { $0.topCandidates(1).first?.string.trimmingCharacters(in: .whitespaces) }
                cont.resume(returning: tidy(lines))
            }
        }
    }

    /// 줄 정리: 빈 줄 · 쪽번호만 있는 줄을 빼고, 문장 중간에서 끊긴 줄은 이어 붙인다
    static func tidy(_ lines: [String]) -> String {
        var out: [String] = []
        for raw in lines {
            let line = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }
            if line.count <= 4, line.allSatisfy({ $0.isNumber }) { continue }
            out.append(line)
        }
        var paras: [String] = []
        var cur = ""
        for line in out {
            if cur.isEmpty { cur = line; continue }
            let ended = cur.hasSuffix(".") || cur.hasSuffix("?") || cur.hasSuffix("!") || cur.hasSuffix("”") || cur.hasSuffix("\"") || cur.hasSuffix("다.")
            if ended { paras.append(cur); cur = line } else { cur += " " + line }
        }
        if !cur.isEmpty { paras.append(cur) }
        return paras.joined(separator: "\n")
    }

    /// 사진 속 ISBN(13자리, 978/979로 시작) 바코드를 찾는다
    static func findISBN(_ image: UIImage) async -> String? {
        guard let cg = image.cgImage else { return nil }
        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        return await withCheckedContinuation { cont in
            DispatchQueue.global(qos: .userInitiated).async {
                let request = VNDetectBarcodesRequest()
                let handler = VNImageRequestHandler(cgImage: cg, orientation: orientation, options: [:])
                do { try handler.perform([request]) } catch {
                    cont.resume(returning: nil)
                    return
                }
                let codes = (request.results ?? []).compactMap { $0.payloadStringValue }
                cont.resume(returning: codes.first { isISBN($0) })
            }
        }
    }

    static func isISBN(_ s: String) -> Bool {
        let d = s.filter { $0.isNumber }
        return d.count == 13 && (d.hasPrefix("978") || d.hasPrefix("979"))
    }
}
