import SwiftUI
import SwiftData
import PhotosUI

/// 카드 편집기를 열 때 넘기는 글
struct CardSeed: Identifiable {
    let id = UUID()
    var text: String
    var source: String = ""
}

/// 책 화면: 정보 · 담은 사진 · 발췌
struct BookView: View {
    @Bindable var book: Book
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Shelf.createdAt) private var shelves: [Shelf]

    @State private var pickerItems: [PhotosPickerItem] = []
    @State private var showCamera = false
    @State private var showEdit = false
    @State private var showDelete = false
    @State private var importing = false
    @State private var cardSeed: CardSeed?

    private let cols = Array(repeating: GridItem(.flexible(), spacing: 6), count: 3)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                header

                HStack(spacing: 8) {
                    PhotosPicker(selection: $pickerItems, matching: .images) {
                        Label("사진 추가", systemImage: "photo.on.rectangle").softButton()
                    }
                    Button { showCamera = true } label: {
                        Label("찍기", systemImage: "camera").softButton()
                    }
                    Button { cardSeed = CardSeed(text: "") } label: {
                        Label("카드 만들기", systemImage: "rectangle.on.rectangle").softButton()
                    }
                }
                if importing { ProgressView("사진을 담는 중…").font(.footnote) }

                if !book.sortedPhotos.isEmpty {
                    Text("담은 사진 \(book.sortedPhotos.count)").font(.footnote.weight(.bold)).foregroundStyle(Theme.ink2)
                    LazyVGrid(columns: cols, spacing: 6) {
                        ForEach(book.sortedPhotos) { p in
                            NavigationLink(value: p) {
                                Color.clear
                                    .aspectRatio(1, contentMode: .fit)
                                    .overlay {
                                        if let img = UIImage(data: p.thumbData) {
                                            Image(uiImage: img).resizable().scaledToFill()
                                        } else {
                                            Theme.pastel(p.uid)
                                        }
                                    }
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                                    .overlay(alignment: .bottomTrailing) {
                                        if !p.text.isEmpty {
                                            Image(systemName: "text.alignleft").font(.caption2).padding(4)
                                                .background(.ultraThinMaterial, in: Circle()).padding(4)
                                        }
                                    }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                if !book.sortedExcerpts.isEmpty {
                    Text("발췌한 문장 \(book.sortedExcerpts.count)").font(.footnote.weight(.bold)).foregroundStyle(Theme.ink2)
                    ForEach(book.sortedExcerpts) { e in
                        Button { cardSeed = CardSeed(text: e.text, source: e.source) } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(e.text).font(.subheadline).foregroundStyle(Theme.ink).multilineTextAlignment(.leading).lineLimit(6)
                                if !e.source.isEmpty { Text(e.source).font(.caption).foregroundStyle(Theme.ink2) }
                                Text("눌러서 카드로 만들기").font(.caption2.weight(.semibold)).foregroundStyle(Theme.forest)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                            .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
                        }
                        .buttonStyle(.plain)
                        .contextMenu {
                            Button("지우기", role: .destructive) { context.delete(e) }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(Theme.bg)
        .navigationTitle(book.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button("정보 고치기") { showEdit = true }
                    if !shelves.isEmpty {
                        Menu("폴더로 이동") {
                            ForEach(shelves) { s in Button(s.name) { book.shelf = s } }
                            if book.shelf != nil { Button("폴더에서 빼기") { book.shelf = nil } }
                        }
                    }
                    Button("서재에서 지우기", role: .destructive) { showDelete = true }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .navigationDestination(for: BookPhoto.self) { PhotoDetailView(photo: $0, book: book) }
        .sheet(item: $cardSeed) { CardEditorView(book: book, text: $0.text, source: $0.source) }
        .sheet(isPresented: $showEdit) { EditBookForm(book: book) }
        .fullScreenCover(isPresented: $showCamera) {
            CameraPicker { addPhoto($0) }.ignoresSafeArea()
        }
        .confirmationDialog("이 책과 담은 사진·발췌를 모두 지울까요?", isPresented: $showDelete, titleVisibility: .visible) {
            Button("지우기", role: .destructive) {
                context.delete(book)
                dismiss()
            }
            Button("취소", role: .cancel) {}
        }
        .onChange(of: pickerItems) { _, items in
            guard !items.isEmpty else { return }
            Task { await importPhotos(items) }
        }
    }

    private var header: some View {
        HStack(alignment: .top, spacing: 14) {
            CoverThumb(book: book, width: 92, height: 130)
            VStack(alignment: .leading, spacing: 4) {
                Text(book.title).font(.title3.weight(.bold)).foregroundStyle(Theme.ink)
                if !book.authorLine.isEmpty { Text(book.authorLine).font(.subheadline).foregroundStyle(Theme.ink2) }
                if !book.publisher.isEmpty { Text(book.publisher).font(.footnote).foregroundStyle(Theme.ink2) }
                if !book.isbn.isEmpty { Text("ISBN \(book.isbn)").font(.caption).foregroundStyle(Theme.ink2) }
                if let s = book.shelf { Label(s.name, systemImage: "folder").font(.caption.weight(.semibold)).foregroundStyle(Theme.forest).padding(.top, 2) }
            }
            Spacer(minLength: 0)
        }
    }

    private func importPhotos(_ items: [PhotosPickerItem]) async {
        importing = true
        for item in items {
            if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) {
                addPhoto(img)
            }
        }
        pickerItems = []
        importing = false
    }

    private func addPhoto(_ image: UIImage) {
        guard let d = ImageStore.prepare(image) else { return }
        let p = BookPhoto(imageData: d.full, thumbData: d.thumb)
        p.book = book
        context.insert(p)
    }
}

/// 책 정보 고치기
struct EditBookForm: View {
    @Bindable var book: Book
    @Environment(\.dismiss) private var dismiss
    @State private var authors = ""

    var body: some View {
        NavigationStack {
            Form {
                TextField("제목", text: $book.title)
                TextField("지은이 (여럿이면 쉼표로)", text: $authors)
                TextField("출판사", text: $book.publisher)
            }
            .navigationTitle("정보 고치기")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("완료") {
                        book.authors = authors.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
                        dismiss()
                    }
                }
            }
            .onAppear { authors = book.authorLine }
        }
    }
}

/// 사진 한 장: 크게 보기 · 글자 읽기 · 발췌 · 카드
struct PhotoDetailView: View {
    @Bindable var photo: BookPhoto
    var book: Book
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var image: UIImage?
    @State private var reading = false
    @State private var note = ""
    @State private var cardSeed: CardSeed?
    @State private var showDelete = false
    @State private var showEditor = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let image {
                    Image(uiImage: image).resizable().scaledToFit()
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                } else {
                    ProgressView().frame(height: 200)
                }

                Button {
                    Task { await readText() }
                } label: {
                    Label(photo.text.isEmpty ? "글자 읽기" : "다시 읽기", systemImage: "text.viewfinder").primaryButton()
                }
                .disabled(reading || image == nil)
                if reading { ProgressView("글자를 읽는 중…").font(.footnote) }
                if !note.isEmpty { Text(note).font(.footnote).foregroundStyle(Theme.ink2) }

                if !photo.text.isEmpty {
                    TextEditor(text: $photo.text)
                        .frame(minHeight: 200)
                        .padding(8)
                        .scrollContentBackground(.hidden)
                        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
                    HStack(spacing: 8) {
                        Button {
                            saveExcerpt()
                        } label: { Label("발췌로 보관", systemImage: "pin").softButton() }
                        Button {
                            cardSeed = CardSeed(text: photo.text)
                        } label: { Label("카드 만들기", systemImage: "rectangle.on.rectangle").softButton() }
                    }
                    Text("글자는 틀릴 수 있어요. 고치고 싶은 곳을 눌러 직접 고쳐 주세요.").font(.caption).foregroundStyle(Theme.ink2)
                }
            }
            .padding(16)
        }
        .background(Theme.bg)
        .navigationTitle("사진")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { showEditor = true } label: { Image(systemName: "pencil.and.scribble") }
                    .accessibilityLabel("사진 편집")
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button(role: .destructive) { showDelete = true } label: { Image(systemName: "trash") }
            }
        }
        .task { image = UIImage(data: photo.imageData) }
        .onChange(of: photo.imageData) { _, d in image = UIImage(data: d) }
        .fullScreenCover(isPresented: $showEditor) { PhotoEditorView(photo: photo, book: book) }
        .sheet(item: $cardSeed) { CardEditorView(book: book, text: $0.text, source: $0.source) }
        .confirmationDialog("이 사진을 지울까요?", isPresented: $showDelete, titleVisibility: .visible) {
            Button("지우기", role: .destructive) {
                context.delete(photo)
                dismiss()
            }
            Button("취소", role: .cancel) {}
        }
    }

    private func readText() async {
        guard let image else { return }
        reading = true; note = ""
        let t = await OCR.readText(image)
        reading = false
        if t.isEmpty { note = "글자를 읽지 못했어요. 글이 또렷하게 나오게 다시 찍어 보세요." } else { photo.text = t }
    }

    private func saveExcerpt() {
        let t = photo.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        if (book.excerpts ?? []).contains(where: { $0.text == t }) { note = "이미 보관한 글이에요."; return }
        let e = Excerpt(text: t)
        e.book = book
        context.insert(e)
        note = "발췌로 보관했어요."
    }
}
