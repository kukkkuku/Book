import SwiftUI
import SwiftData
import UIKit

// 사진 편집: 영역 고르기(자르기 · 문장 추출) + 형광펜. 웹 버전 편집기와 같은 흐름.

struct HLStroke: Identifiable {
    let id = UUID()
    var pts: [CGPoint]
    var color: UIColor
    var width: CGFloat
}

private struct EditSnapshot {
    var base: UIImage
    var strokes: [HLStroke]
}

struct ExtractResult: Identifiable {
    let id = UUID()
    var text: String
}

private let hlColors: [(String, UIColor)] = [
    ("노랑", UIColor(red: 1.0, green: 0.88, blue: 0.2, alpha: 1)),
    ("연두", UIColor(red: 0.62, green: 0.9, blue: 0.4, alpha: 1)),
    ("분홍", UIColor(red: 1.0, green: 0.62, blue: 0.78, alpha: 1)),
    ("하늘", UIColor(red: 0.5, green: 0.8, blue: 1.0, alpha: 1)),
]
private let brushes: [(String, CGFloat)] = [("가늘게", 0.010), ("보통", 0.018), ("굵게", 0.030)]

private enum EditTool { case crop, mark }
private enum DragKind { case move, corner(Int) }

extension UIImage {
    /// 이미지 좌표(px) 영역을 잘라 낸다
    func cropped(_ r: CGRect) -> UIImage {
        let rect = r.integral.intersection(CGRect(origin: .zero, size: size))
        guard rect.width >= 1, rect.height >= 1 else { return self }
        let fmt = UIGraphicsImageRendererFormat.default()
        fmt.scale = 1
        return UIGraphicsImageRenderer(size: rect.size, format: fmt).image { _ in
            self.draw(at: CGPoint(x: -rect.minX, y: -rect.minY))
        }
    }
}

private func composite(_ base: UIImage, _ strokes: [HLStroke]) -> UIImage {
    let fmt = UIGraphicsImageRendererFormat.default()
    fmt.scale = 1
    return UIGraphicsImageRenderer(size: base.size, format: fmt).image { r in
        base.draw(at: .zero)
        let g = r.cgContext
        g.setBlendMode(.multiply)
        g.setLineCap(.round)
        g.setLineJoin(.round)
        for s in strokes where !s.pts.isEmpty {
            g.setStrokeColor(s.color.cgColor)
            g.setLineWidth(s.width)
            g.beginPath()
            g.move(to: s.pts[0])
            if s.pts.count == 1 { g.addLine(to: s.pts[0]) }
            for p in s.pts.dropFirst() { g.addLine(to: p) }
            g.strokePath()
        }
    }
}

struct PhotoEditorView: View {
    @Bindable var photo: BookPhoto
    var book: Book
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var base: UIImage
    @State private var strokes: [HLStroke] = []
    @State private var current: HLStroke?
    @State private var history: [EditSnapshot] = []
    @State private var tool: EditTool = .crop
    @State private var sel: CGRect = .zero
    @State private var dragKind: DragKind?
    @State private var dragStartSel: CGRect = .zero
    @State private var colorIndex = 0
    @State private var brushIndex = 1
    @State private var busy = false
    @State private var note = ""
    @State private var extract: ExtractResult?
    @State private var askSave = false
    @State private var askClose = false

    init(photo: BookPhoto, book: Book) {
        self.photo = photo
        self.book = book
        let img = UIImage(data: photo.imageData) ?? UIImage()
        _base = State(initialValue: img)
        _sel = State(initialValue: Self.defaultSel(for: img))
    }

    private static func defaultSel(for img: UIImage) -> CGRect {
        let m: CGFloat = 0.04
        return CGRect(x: img.size.width * m, y: img.size.height * m, width: img.size.width * (1 - 2 * m), height: img.size.height * (1 - 2 * m))
    }

    private var dirty: Bool { !history.isEmpty }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                GeometryReader { geo in
                    let iw = max(base.size.width, 1), ih = max(base.size.height, 1)
                    let k = min((geo.size.width - 16) / iw, (geo.size.height - 16) / ih)
                    ZStack {
                        Image(uiImage: base).resizable().frame(width: iw * k, height: ih * k)
                        Canvas { ctx, _ in
                            drawContent(ctx, k: k)
                        }
                        .frame(width: iw * k, height: ih * k)
                        .contentShape(Rectangle())
                        .gesture(
                            DragGesture(minimumDistance: 0, coordinateSpace: .local)
                                .onChanged { v in dragChanged(v, k: k) }
                                .onEnded { v in dragEnded(v, k: k) }
                        )
                    }
                    .frame(width: geo.size.width, height: geo.size.height)
                }
                .background(Color(white: 0.12))

                controls
            }
            .background(Theme.bg)
            .navigationTitle("사진 편집")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("닫기") { if dirty { askClose = true } else { dismiss() } }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("저장") { askSave = true }.disabled(!dirty || busy)
                }
            }
            .confirmationDialog("어떻게 저장할까요?", isPresented: $askSave, titleVisibility: .visible) {
                Button("이 사진을 바꾸기") { save(asNew: false) }
                Button("새 사진으로 추가") { save(asNew: true) }
                Button("취소", role: .cancel) {}
            }
            .confirmationDialog("고친 내용이 있어요. 저장하지 않고 닫을까요?", isPresented: $askClose, titleVisibility: .visible) {
                Button("저장하지 않고 닫기", role: .destructive) { dismiss() }
                Button("계속 편집", role: .cancel) {}
            }
            .sheet(item: $extract) { ExtractSheet(book: book, text: $0.text) }
        }
    }

    // MARK: 아래 조작판

    private var controls: some View {
        VStack(spacing: 10) {
            Picker("도구", selection: $tool) {
                Text("✂️ 자르기·문장 추출").tag(EditTool.crop)
                Text("🖍 형광펜").tag(EditTool.mark)
            }
            .pickerStyle(.segmented)

            if tool == .crop {
                Text("영역을 끌어 옮기고, 모서리를 끌어 크기를 맞춘 뒤 아래 버튼을 눌러요")
                    .font(.footnote).foregroundStyle(Theme.ink2).multilineTextAlignment(.center)
                HStack(spacing: 8) {
                    Button { applyCrop() } label: { Label("자르기", systemImage: "crop").primaryButton() }
                    Button { Task { await extractSelection() } } label: { Label("문장 추출", systemImage: "text.viewfinder").softButton() }
                    if !strokes.isEmpty {
                        Button { Task { await extractStrokes() } } label: { Label("칠한 곳 읽기", systemImage: "highlighter").softButton() }
                    }
                }
            } else {
                Text("글줄을 따라 손가락으로 칠해 보세요 (거의 직선이면 곧게 펴져요)")
                    .font(.footnote).foregroundStyle(Theme.ink2)
                HStack(spacing: 10) {
                    ForEach(Array(hlColors.enumerated()), id: \.offset) { i, c in
                        Button { colorIndex = i } label: {
                            Circle().fill(Color(uiColor: c.1)).frame(width: 30, height: 30)
                                .overlay(Circle().stroke(Theme.forest, lineWidth: i == colorIndex ? 3 : 0))
                        }
                        .accessibilityLabel(c.0)
                    }
                    Spacer(minLength: 4)
                    ForEach(Array(brushes.enumerated()), id: \.offset) { i, b in
                        Button(b.0) { brushIndex = i }
                            .font(.footnote.weight(.semibold))
                            .padding(.horizontal, 10).padding(.vertical, 6)
                            .background(i == brushIndex ? Theme.forest : Color(red: 0.92, green: 0.91, blue: 0.86), in: Capsule())
                            .foregroundStyle(i == brushIndex ? Color.white : Theme.ink)
                    }
                }
            }

            HStack(spacing: 8) {
                Button { undo() } label: { Label("되돌리기", systemImage: "arrow.uturn.backward").softButton() }
                    .disabled(!dirty || busy)
                if tool == .mark {
                    Button {
                        guard !strokes.isEmpty else { return }
                        snapshot(); strokes = []
                    } label: { Label("모두 지우기", systemImage: "trash").softButton() }
                        .disabled(strokes.isEmpty)
                }
            }
            if busy { ProgressView("글자를 읽는 중…").font(.footnote) }
            if !note.isEmpty { Text(note).font(.footnote).foregroundStyle(Theme.ink2) }
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
    }

    // MARK: 그리기

    private func drawContent(_ ctx: GraphicsContext, k: CGFloat) {
        var c = ctx
        c.blendMode = .multiply
        for s in strokes + (current.map { [$0] } ?? []) where !s.pts.isEmpty {
            var p = Path()
            let pts = s.pts.map { CGPoint(x: $0.x * k, y: $0.y * k) }
            p.move(to: pts[0])
            if pts.count == 1 { p.addLine(to: pts[0]) }
            for q in pts.dropFirst() { p.addLine(to: q) }
            c.stroke(p, with: .color(Color(uiColor: s.color)), style: StrokeStyle(lineWidth: s.width * k, lineCap: .round, lineJoin: .round))
        }
        guard tool == .crop else { return }
        var d = ctx
        d.blendMode = .normal
        let r = CGRect(x: sel.minX * k, y: sel.minY * k, width: sel.width * k, height: sel.height * k)
        var dim = Path()
        dim.addRect(CGRect(x: 0, y: 0, width: base.size.width * k, height: base.size.height * k))
        dim.addRect(r)
        d.fill(dim, with: .color(.black.opacity(0.5)), style: FillStyle(eoFill: true))
        d.stroke(Path(r), with: .color(.white), lineWidth: 2)
        for pt in [CGPoint(x: r.minX, y: r.minY), CGPoint(x: r.maxX, y: r.minY), CGPoint(x: r.minX, y: r.maxY), CGPoint(x: r.maxX, y: r.maxY)] {
            let h = Path(ellipseIn: CGRect(x: pt.x - 9, y: pt.y - 9, width: 18, height: 18))
            d.fill(h, with: .color(.white))
            d.stroke(h, with: .color(Theme.forest), lineWidth: 2)
        }
    }

    // MARK: 손가락

    private func dragChanged(_ v: DragGesture.Value, k: CGFloat) {
        let q = CGPoint(x: v.location.x / k, y: v.location.y / k)
        let size = base.size
        switch tool {
        case .mark:
            if current == nil {
                let w = max(size.width, size.height) * brushes[brushIndex].1
                current = HLStroke(pts: [CGPoint(x: v.startLocation.x / k, y: v.startLocation.y / k)], color: hlColors[colorIndex].1, width: w)
            }
            current?.pts.append(CGPoint(x: min(max(q.x, 0), size.width), y: min(max(q.y, 0), size.height)))
        case .crop:
            if dragKind == nil {
                let s = CGPoint(x: v.startLocation.x / k, y: v.startLocation.y / k)
                let reach = 30 / k
                let corners = [CGPoint(x: sel.minX, y: sel.minY), CGPoint(x: sel.maxX, y: sel.minY), CGPoint(x: sel.minX, y: sel.maxY), CGPoint(x: sel.maxX, y: sel.maxY)]
                if let i = corners.indices.min(by: { hypot(corners[$0].x - s.x, corners[$0].y - s.y) < hypot(corners[$1].x - s.x, corners[$1].y - s.y) }),
                   hypot(corners[i].x - s.x, corners[i].y - s.y) <= reach {
                    dragKind = .corner(i)
                } else if sel.contains(s) {
                    dragKind = .move
                } else {
                    return
                }
                dragStartSel = sel
            }
            guard let kind = dragKind else { return }
            let dx = v.translation.width / k, dy = v.translation.height / k
            let minSide = max(40 / k, 20)
            switch kind {
            case .move:
                var r = dragStartSel.offsetBy(dx: dx, dy: dy)
                r.origin.x = min(max(r.origin.x, 0), size.width - r.width)
                r.origin.y = min(max(r.origin.y, 0), size.height - r.height)
                sel = r
            case .corner(let i):
                let s0 = dragStartSel
                // 움직이지 않는 맞은편 꼭짓점
                let fixed = CGPoint(x: (i % 2 == 0) ? s0.maxX : s0.minX, y: (i < 2) ? s0.maxY : s0.minY)
                let moving = CGPoint(x: min(max((i % 2 == 0 ? s0.minX : s0.maxX) + dx, 0), size.width),
                                     y: min(max((i < 2 ? s0.minY : s0.maxY) + dy, 0), size.height))
                var r = CGRect(x: min(fixed.x, moving.x), y: min(fixed.y, moving.y), width: abs(fixed.x - moving.x), height: abs(fixed.y - moving.y))
                if r.width < minSide { r.size.width = minSide; if moving.x < fixed.x { r.origin.x = fixed.x - minSide } }
                if r.height < minSide { r.size.height = minSide; if moving.y < fixed.y { r.origin.y = fixed.y - minSide } }
                sel = r.intersection(CGRect(origin: .zero, size: size))
            }
        }
    }

    private func dragEnded(_ v: DragGesture.Value, k: CGFloat) {
        dragKind = nil
        guard tool == .mark, var s = current else { return }
        current = nil
        snapshot(keepStrokes: true)
        s.pts = straighten(s.pts)
        strokes.append(s)
    }

    /// 거의 직선으로 그은 줄은 곧게 편다
    private func straighten(_ pts: [CGPoint]) -> [CGPoint] {
        guard pts.count > 3, let a = pts.first, let b = pts.last else { return pts }
        let len = hypot(b.x - a.x, b.y - a.y)
        guard len > 30 else { return pts }
        let maxDev = pts.map { p -> CGFloat in
            abs((b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x) / len
        }.max() ?? 0
        return maxDev < len * 0.04 ? [a, b] : pts
    }

    // MARK: 고치기 · 되돌리기

    /// 바꾸기 직전 상태를 저장한다 (keepStrokes: 방금 시작한 칠은 아직 목록에 없으니 그대로 둔다)
    private func snapshot(keepStrokes: Bool = false) {
        history.append(EditSnapshot(base: base, strokes: strokes))
        if history.count > 20 { history.removeFirst() }
    }

    private func undo() {
        guard let h = history.popLast() else { return }
        base = h.base
        strokes = h.strokes
        sel = Self.defaultSel(for: base)
        note = ""
    }

    private func applyCrop() {
        let r = sel.integral
        guard r.width >= 20, r.height >= 20 else { note = "영역이 너무 작아요"; return }
        snapshot()
        base = base.cropped(r)
        strokes = strokes.map { s in
            var t = s
            t.pts = s.pts.map { CGPoint(x: $0.x - r.minX, y: $0.y - r.minY) }
            return t
        }
        sel = Self.defaultSel(for: base)
        note = "잘랐어요. 저장을 눌러야 보관돼요."
    }

    // MARK: 문장 추출

    private func extractSelection() async {
        busy = true; note = ""
        let t = await OCR.readText(base.cropped(sel))
        busy = false
        if t.isEmpty { note = "글자를 읽지 못했어요. 영역을 글에 맞춰 보세요." } else { extract = ExtractResult(text: t) }
    }

    /// 내가 칠한 곳을 모아서 읽는다
    private func extractStrokes() async {
        busy = true; note = ""
        var rects: [CGRect] = strokes.compactMap { s in
            guard let f = s.pts.first else { return nil }
            var minX = f.x, maxX = f.x, minY = f.y, maxY = f.y
            for p in s.pts { minX = min(minX, p.x); maxX = max(maxX, p.x); minY = min(minY, p.y); maxY = max(maxY, p.y) }
            return CGRect(x: minX, y: minY, width: maxX - minX, height: maxY - minY).insetBy(dx: -s.width, dy: -s.width * 1.2)
        }
        var merged = true
        while merged {
            merged = false
            outer: for i in rects.indices {
                for j in rects.indices where j > i && rects[i].intersects(rects[j]) {
                    rects[i] = rects[i].union(rects[j]); rects.remove(at: j); merged = true
                    break outer
                }
            }
        }
        rects.sort { $0.minY < $1.minY }
        var parts: [String] = []
        for r in rects {
            let t = await OCR.readText(base.cropped(r))
            if !t.isEmpty { parts.append(t) }
        }
        busy = false
        if parts.isEmpty { note = "칠한 곳에서 글자를 읽지 못했어요." } else { extract = ExtractResult(text: parts.joined(separator: "\n")) }
    }

    // MARK: 저장

    private func save(asNew: Bool) {
        let img = composite(base, strokes)
        guard let d = ImageStore.prepare(img) else { note = "저장하지 못했어요"; return }
        if asNew {
            let p = BookPhoto(imageData: d.full, thumbData: d.thumb)
            p.book = book
            context.insert(p)
        } else {
            photo.imageData = d.full
            photo.thumbData = d.thumb
        }
        dismiss()
    }
}

/// 추출한 글: 고쳐서 발췌로 보관하거나 카드로 만든다
struct ExtractSheet: View {
    var book: Book
    @State var text: String
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var note = ""
    @State private var cardSeed: CardSeed?

    init(book: Book, text: String) {
        self.book = book
        _text = State(initialValue: text)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                TextEditor(text: $text)
                    .padding(8)
                    .scrollContentBackground(.hidden)
                    .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
                Text("글자는 틀릴 수 있어요. 직접 고쳐 주세요.").font(.caption).foregroundStyle(Theme.ink2)
                HStack(spacing: 8) {
                    Button { keep() } label: { Label("발췌로 보관", systemImage: "pin").primaryButton() }
                    Button { cardSeed = CardSeed(text: text) } label: { Label("카드 만들기", systemImage: "rectangle.on.rectangle").softButton() }
                }
                if !note.isEmpty { Text(note).font(.footnote).foregroundStyle(Theme.ink2) }
            }
            .padding(16)
            .background(Theme.bg)
            .navigationTitle("추출한 문장")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("닫기") { dismiss() } } }
            .sheet(item: $cardSeed) { CardEditorView(book: book, text: $0.text, source: $0.source) }
        }
    }

    private func keep() {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        if (book.excerpts ?? []).contains(where: { $0.text == t }) { note = "이미 보관한 글이에요."; return }
        let e = Excerpt(text: t)
        e.book = book
        context.insert(e)
        note = "발췌로 보관했어요."
    }
}
