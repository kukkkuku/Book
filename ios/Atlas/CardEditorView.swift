import SwiftUI
import SwiftData
import UIKit

struct CardTheme: Identifiable {
    let id: String
    let name: String
    let top: Color
    let bottom: Color
    let ink: Color
    let sub: Color
    let accent: Color
}

enum CardRatio: String, CaseIterable, Identifiable {
    case portrait = "4:5"
    case square = "1:1"
    case story = "9:16"
    var id: String { rawValue }
    /// 세로 ÷ 가로
    var aspect: CGFloat {
        switch self {
        case .portrait: return 1.25
        case .square: return 1.0
        case .story: return 16.0 / 9.0
        }
    }
}

let cardThemes: [CardTheme] = [
    CardTheme(id: "paper", name: "종이", top: Color(red: 1.0, green: 0.988, blue: 0.957), bottom: Color(red: 0.94, green: 0.92, blue: 0.86),
              ink: Color(red: 0.118, green: 0.169, blue: 0.204), sub: Color(red: 0.42, green: 0.45, blue: 0.5), accent: Color(red: 0.176, green: 0.29, blue: 0.357)),
    CardTheme(id: "forest", name: "숲", top: Color(red: 0.176, green: 0.29, blue: 0.357), bottom: Color(red: 0.11, green: 0.2, blue: 0.26),
              ink: .white, sub: Color(red: 0.8, green: 0.86, blue: 0.9), accent: Color(red: 0.89, green: 0.79, blue: 0.64)),
    CardTheme(id: "night", name: "밤", top: Color(red: 0.12, green: 0.13, blue: 0.2), bottom: Color(red: 0.05, green: 0.05, blue: 0.09),
              ink: Color(red: 0.96, green: 0.94, blue: 0.88), sub: Color(red: 0.7, green: 0.7, blue: 0.78), accent: Color(red: 0.94, green: 0.84, blue: 0.59)),
    CardTheme(id: "dusk", name: "노을", top: Color(red: 0.96, green: 0.82, blue: 0.7), bottom: Color(red: 0.84, green: 0.6, blue: 0.62),
              ink: Color(red: 0.24, green: 0.14, blue: 0.16), sub: Color(red: 0.43, green: 0.28, blue: 0.3), accent: Color(red: 0.24, green: 0.14, blue: 0.16)),
    CardTheme(id: "lavender", name: "라벤더", top: Color(red: 0.89, green: 0.86, blue: 0.95), bottom: Color(red: 0.76, green: 0.72, blue: 0.9),
              ink: Color(red: 0.16, green: 0.13, blue: 0.27), sub: Color(red: 0.36, green: 0.32, blue: 0.5), accent: Color(red: 0.16, green: 0.13, blue: 0.27)),
    CardTheme(id: "mint", name: "민트", top: Color(red: 0.85, green: 0.93, blue: 0.9), bottom: Color(red: 0.68, green: 0.84, blue: 0.8),
              ink: Color(red: 0.08, green: 0.2, blue: 0.18), sub: Color(red: 0.25, green: 0.4, blue: 0.37), accent: Color(red: 0.08, green: 0.2, blue: 0.18)),
]

/// 카드 한 장 그림. 모든 크기가 width에 비례해서, 미리보기와 저장 그림이 똑같이 나온다.
struct CardView: View {
    var text: String
    var source: String
    var title: String
    var author: String
    var theme: CardTheme
    var width: CGFloat
    var aspect: CGFloat

    var body: some View {
        let w = width
        ZStack {
            LinearGradient(colors: [theme.top, theme.bottom], startPoint: .topLeading, endPoint: .bottomTrailing)
            VStack(alignment: .leading, spacing: 0) {
                Spacer(minLength: 0)
                Text(text.isEmpty ? "글을 입력하세요" : text)
                    .font(.system(size: w * 0.062, weight: .semibold, design: .serif))
                    .foregroundStyle(theme.ink.opacity(text.isEmpty ? 0.35 : 1))
                    .lineSpacing(w * 0.022)
                    .minimumScaleFactor(0.4)
                    .frame(maxWidth: .infinity, maxHeight: w * aspect * 0.6, alignment: .leading)
                Rectangle().fill(theme.accent)
                    .frame(width: w * 0.1, height: max(2, w * 0.006))
                    .padding(.top, w * 0.05)
                if !source.isEmpty {
                    Text(source)
                        .font(.system(size: w * 0.036))
                        .foregroundStyle(theme.sub)
                        .padding(.top, w * 0.025)
                }
                Spacer(minLength: 0)
                Text([title, author].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.system(size: w * 0.03))
                    .foregroundStyle(theme.sub)
                    .lineLimit(1)
            }
            .padding(w * 0.09)
        }
        .frame(width: w, height: w * aspect)
        .clipped()
    }
}

struct ShareItem: Identifiable {
    let id = UUID()
    let image: UIImage
}

/// 카드뉴스 만들기: 글 · 출처 · 색 · 비율을 고르고 사진 앱에 저장하거나 공유한다
struct CardEditorView: View {
    var book: Book
    @State var text: String
    @State var source: String
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var themeIndex = 0
    @State private var ratio: CardRatio = .portrait
    @State private var shareItem: ShareItem?
    @State private var note = ""

    init(book: Book, text: String, source: String) {
        self.book = book
        _text = State(initialValue: text)
        _source = State(initialValue: source)
    }

    private var theme: CardTheme { cardThemes[themeIndex] }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    CardView(text: text, source: source, title: book.title, author: book.authors.first ?? "", theme: theme, width: 300, aspect: ratio.aspect)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .shadow(color: .black.opacity(0.18), radius: 10, y: 4)
                        .frame(maxWidth: .infinity)

                    Picker("비율", selection: $ratio) {
                        ForEach(CardRatio.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(Array(cardThemes.enumerated()), id: \.element.id) { i, t in
                                Button { themeIndex = i } label: {
                                    VStack(spacing: 4) {
                                        RoundedRectangle(cornerRadius: 10)
                                            .fill(LinearGradient(colors: [t.top, t.bottom], startPoint: .topLeading, endPoint: .bottomTrailing))
                                            .frame(width: 52, height: 52)
                                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(i == themeIndex ? Theme.forest : Theme.line, lineWidth: i == themeIndex ? 3 : 1))
                                        Text(t.name).font(.caption2).foregroundStyle(Theme.ink)
                                    }
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 2)
                    }

                    TextEditor(text: $text)
                        .frame(minHeight: 130)
                        .padding(8)
                        .scrollContentBackground(.hidden)
                        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
                    TextField("화자 · 출처 (선택)", text: $source)
                        .textFieldStyle(.roundedBorder)

                    HStack(spacing: 8) {
                        Button { saveToPhotos() } label: { Label("사진에 저장", systemImage: "square.and.arrow.down").primaryButton() }
                        Button { share() } label: { Label("공유", systemImage: "square.and.arrow.up").softButton() }
                    }
                    Button { keepExcerpt() } label: { Label("발췌로 보관", systemImage: "pin").softButton() }
                    if !note.isEmpty { Text(note).font(.footnote).foregroundStyle(Theme.ink2) }
                }
                .padding(16)
            }
            .background(Theme.bg)
            .navigationTitle("카드 만들기")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("닫기") { dismiss() } }
            }
            .sheet(item: $shareItem) { ActivityView(items: [$0.image]) }
        }
    }

    /// 1080px 너비로 그려 낸다
    @MainActor private func render() -> UIImage? {
        let view = CardView(text: text, source: source, title: book.title, author: book.authors.first ?? "", theme: theme, width: 1080, aspect: ratio.aspect)
        let r = ImageRenderer(content: view)
        r.scale = 1
        r.isOpaque = true
        return r.uiImage
    }

    private func saveToPhotos() {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { note = "글을 먼저 입력해 주세요."; return }
        guard let img = render() else { note = "그림을 만들지 못했어요."; return }
        UIImageWriteToSavedPhotosAlbum(img, nil, nil, nil)
        note = "사진 앱에 저장했어요."
    }

    private func share() {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { note = "글을 먼저 입력해 주세요."; return }
        if let img = render() { shareItem = ShareItem(image: img) }
    }

    private func keepExcerpt() {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { note = "글을 먼저 입력해 주세요."; return }
        if (book.excerpts ?? []).contains(where: { $0.text == t }) { note = "이미 보관한 글이에요."; return }
        let e = Excerpt(text: t, source: source.trimmingCharacters(in: .whitespacesAndNewlines))
        e.book = book
        context.insert(e)
        note = "발췌로 보관했어요."
    }
}
