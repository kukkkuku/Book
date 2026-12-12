import SwiftUI
import UIKit
import VisionKit

// MARK: - 사진 다루기

enum ImageStore {
    /// 선택한 사진을 저장용(긴 변 2000px JPEG)과 목록용(긴 변 360px)으로 만든다
    static func prepare(_ image: UIImage) -> (full: Data, thumb: Data)? {
        let full = image.downscaled(maxSide: 2000)
        let thumb = image.downscaled(maxSide: 360)
        guard let f = full.jpegData(compressionQuality: 0.85), let t = thumb.jpegData(compressionQuality: 0.7) else { return nil }
        return (f, t)
    }
}

// MARK: - 카메라

struct CameraPicker: UIViewControllerRepresentable {
    var onImage: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let vc = UIImagePickerController()
        vc.sourceType = UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
        vc.delegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ parent: CameraPicker) { self.parent = parent }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let img = info[.originalImage] as? UIImage { parent.onImage(img) }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }
    }
}

// MARK: - 바코드 스캐너 (VisionKit)

struct BarcodeScanner: UIViewControllerRepresentable {
    var onCode: (String) -> Void

    static var isAvailable: Bool {
        DataScannerViewController.isSupported && DataScannerViewController.isAvailable
    }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.ean13, .ean8])],
            qualityLevel: .balanced,
            recognizesMultipleItems: false,
            isHighFrameRateTrackingEnabled: false,
            isPinchToZoomEnabled: true,
            isGuidanceEnabled: true,
            isHighlightingEnabled: true)
        vc.delegate = context.coordinator
        DispatchQueue.main.async { try? vc.startScanning() }
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}

    static func dismantleUIViewController(_ vc: DataScannerViewController, coordinator: Coordinator) {
        vc.stopScanning()
    }

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void
        private var done = false
        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            guard !done else { return }
            for item in addedItems {
                if case .barcode(let code) = item, let s = code.payloadStringValue, OCR.isISBN(s) {
                    done = true
                    onCode(s)
                    return
                }
            }
        }
    }
}

// MARK: - 공유 시트

struct ActivityView: UIViewControllerRepresentable {
    var items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}

// MARK: - 자주 쓰는 모양

/// 표지 그림 (없으면 제목 첫 글자가 있는 색 칸)
struct CoverThumb: View {
    var book: Book
    var width: CGFloat = 54
    var height: CGFloat = 76

    var body: some View {
        Group {
            if let img = book.thumbnail {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                ZStack {
                    Theme.pastel(book.title)
                    Text(String(book.title.prefix(1)))
                        .font(.system(size: width * 0.5, weight: .bold, design: .serif))
                        .foregroundStyle(Theme.ink.opacity(0.7))
                }
            }
        }
        .frame(width: width, height: height)
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .shadow(color: .black.opacity(0.15), radius: 3, y: 2)
    }
}

struct BookRow: View {
    var book: Book

    var body: some View {
        HStack(spacing: 12) {
            CoverThumb(book: book)
            VStack(alignment: .leading, spacing: 3) {
                if !book.authorLine.isEmpty {
                    Text(book.authorLine).font(.caption).foregroundStyle(Theme.ink2).lineLimit(1)
                }
                Text(book.title).font(.headline).foregroundStyle(Theme.ink).lineLimit(2).multilineTextAlignment(.leading)
                Text("사진 \((book.photos ?? []).count)장 · 발췌 \((book.excerpts ?? []).count)개")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Theme.forest)
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.line))
    }
}

/// 폴더 모양 칸
struct FolderTile: View {
    var name: String
    var count: Int

    var body: some View {
        VStack(spacing: 4) {
            ZStack {
                RoundedRectangle(cornerRadius: 12).fill(Theme.forestSoft)
                Image(systemName: "folder.fill").font(.system(size: 34)).foregroundStyle(Theme.forest)
            }
            .frame(height: 78)
            Text(name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink).lineLimit(1)
            Text("책 \(count)").font(.caption).foregroundStyle(Theme.ink2)
        }
    }
}

extension View {
    func primaryButton() -> some View {
        self.font(.headline)
            .foregroundStyle(.white)
            .padding(.horizontal, 18).padding(.vertical, 11)
            .background(Theme.forestFill, in: Capsule())
    }
    /// 한 줄 입력칸(밝은 · 어두운 화면 모두 카드와 같은 색)
    func fieldBox() -> some View {
        self.textFieldStyle(.plain)
            .padding(.horizontal, 12).padding(.vertical, 9)
            .background(Theme.paper, in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Theme.line))
    }
    func softButton() -> some View {
        self.font(.subheadline.weight(.semibold))
            .foregroundStyle(Theme.ink)
            .padding(.horizontal, 14).padding(.vertical, 9)
            .background(Theme.soft, in: Capsule())
    }
}
