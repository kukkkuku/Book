import SwiftUI
import SwiftData
import PhotosUI

/// 책 추가: 바코드 스캔 · 사진으로 찾기(바코드 → 표지 글자) · 제목/ISBN 검색 · 직접 입력
struct AddBookView: View {
    var shelf: Shelf?
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query private var existing: [Book]

    @State private var query = ""
    @State private var results: [BookInfo] = []
    @State private var message = ""
    @State private var busy = false
    @State private var showScanner = false
    @State private var showManual = false
    @State private var showCamera = false
    @State private var pickerItem: PhotosPickerItem?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 10) {
                        if BarcodeScanner.isAvailable {
                            Button { showScanner = true } label: {
                                Label("바코드 스캔", systemImage: "barcode.viewfinder").primaryButton()
                            }
                        }
                        Button { showCamera = true } label: {
                            Label("표지 찍기", systemImage: "camera").softButton()
                        }
                        PhotosPicker(selection: $pickerItem, matching: .images) {
                            Label("앨범", systemImage: "photo").softButton()
                        }
                    }
                    Text("뒷표지 바코드를 스캔하거나, 표지·뒷면을 찍으면 바코드나 제목 글자를 읽어 책을 찾아요.")
                        .font(.footnote).foregroundStyle(Theme.ink2)

                    HStack {
                        TextField("제목이나 ISBN으로 찾기", text: $query)
                            .textFieldStyle(.roundedBorder)
                            .submitLabel(.search)
                            .onSubmit { Task { await runSearch() } }
                        Button("검색") { Task { await runSearch() } }.softButton()
                    }

                    if busy { ProgressView().frame(maxWidth: .infinity).padding(.vertical, 8) }
                    if !message.isEmpty {
                        Text(message).font(.footnote).foregroundStyle(Theme.ink2)
                    }

                    ForEach(results) { info in
                        Button { Task { await add(info) } } label: {
                            HStack(spacing: 12) {
                                AsyncImage(url: info.coverURL) { img in
                                    img.resizable().scaledToFill()
                                } placeholder: {
                                    Theme.pastel(info.title)
                                }
                                .frame(width: 44, height: 62)
                                .clipShape(RoundedRectangle(cornerRadius: 5))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(info.title).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink).lineLimit(2).multilineTextAlignment(.leading)
                                    Text(([info.authors.joined(separator: ", "), info.publisher]).filter { !$0.isEmpty }.joined(separator: " · "))
                                        .font(.caption).foregroundStyle(Theme.ink2).lineLimit(1)
                                }
                                Spacer(minLength: 0)
                            }
                            .padding(10)
                            .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
                        }
                        .buttonStyle(.plain)
                    }

                    Button("찾는 책이 없으면 직접 입력") { showManual = true }
                        .font(.subheadline.weight(.semibold))
                        .padding(.top, 6)
                }
                .padding(16)
            }
            .background(Theme.bg)
            .navigationTitle("책 추가")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("닫기") { dismiss() } }
            }
            .fullScreenCover(isPresented: $showScanner) {
                ZStack(alignment: .topTrailing) {
                    BarcodeScanner { code in
                        showScanner = false
                        Task { await lookup(isbn: code) }
                    }
                    .ignoresSafeArea()
                    Button { showScanner = false } label: {
                        Image(systemName: "xmark.circle.fill").font(.system(size: 34)).foregroundStyle(.white, .black.opacity(0.5))
                    }
                    .padding(16)
                }
            }
            .fullScreenCover(isPresented: $showCamera) {
                CameraPicker { img in Task { await handleImage(img) } }.ignoresSafeArea()
            }
            .sheet(isPresented: $showManual) {
                ManualBookForm { title, authors, publisher in
                    let b = Book(title: title, authors: authors, publisher: publisher, shelf: shelf)
                    context.insert(b)
                    showManual = false
                    dismiss()
                }
            }
            .onChange(of: pickerItem) { _, item in
                guard let item else { return }
                Task { await handlePhoto(item) }
            }
        }
    }

    private func runSearch() async {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        busy = true; message = ""
        let r = await BookLookup.search(q)
        results = r.books
        busy = false
        if results.isEmpty { message = "찾지 못했어요. 제목을 다르게 쓰거나 직접 입력해 보세요." + (r.hint.isEmpty ? "" : "\n" + r.hint) }
    }

    private func lookup(isbn: String) async {
        busy = true; message = ""
        let r = await BookLookup.byISBN(isbn)
        if let info = r.books.first {
            busy = false
            await add(info)
        } else {
            busy = false
            query = isbn
            message = "ISBN \(isbn) 책 정보를 찾지 못했어요. 직접 입력하거나 제목으로 찾아 보세요." + (r.hint.isEmpty ? "" : "\n" + r.hint)
        }
    }

    private func handlePhoto(_ item: PhotosPickerItem) async {
        busy = true; message = ""
        defer { busy = false; pickerItem = nil }
        guard let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) else {
            message = "사진을 열지 못했어요"
            return
        }
        await handleImage(img)
    }

    /// 사진 한 장에서 ISBN 바코드를 먼저 찾고, 없으면 표지 글자로 검색한다
    private func handleImage(_ img: UIImage) async {
        busy = true; message = ""
        defer { busy = false }
        if let isbn = await OCR.findISBN(img) {
            busy = false
            await lookup(isbn: isbn)
            return
        }
        let text = await OCR.readText(img)
        let lines = text.split(separator: "\n").map(String.init).filter { $0.count >= 2 }
        guard let first = lines.first else {
            message = "사진에서 바코드나 글자를 읽지 못했어요. 제목을 직접 검색해 보세요."
            return
        }
        query = lines.prefix(2).joined(separator: " ")
        var r = await BookLookup.search(query)
        if r.books.isEmpty {
            r = await BookLookup.search(first)
            query = first
        }
        results = r.books
        message = results.isEmpty ? "표지에서 \"\(first)\"를 읽었지만 책을 찾지 못했어요." + (r.hint.isEmpty ? "" : "\n" + r.hint) : "표지에서 읽은 글자로 찾았어요. 맞는 책을 눌러 주세요."
    }

    private func add(_ info: BookInfo) async {
        if !info.isbn.isEmpty, existing.contains(where: { $0.isbn == info.isbn }) {
            message = "이미 서재에 있는 책이에요."
            return
        }
        busy = true
        let cover = await BookLookup.cover(info.coverURL)
        let b = Book(title: info.title, authors: info.authors, publisher: info.publisher, isbn: info.isbn, description: info.description, shelf: shelf)
        b.coverData = cover
        context.insert(b)
        busy = false
        dismiss()
    }
}

/// 직접 입력
struct ManualBookForm: View {
    var onSave: (String, [String], String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var authors = ""
    @State private var publisher = ""

    var body: some View {
        NavigationStack {
            Form {
                TextField("제목", text: $title)
                TextField("지은이 (여럿이면 쉼표로)", text: $authors)
                TextField("출판사", text: $publisher)
            }
            .navigationTitle("직접 입력")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("취소") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("저장") {
                        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !t.isEmpty else { return }
                        let a = authors.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
                        onSave(t, a, publisher.trimmingCharacters(in: .whitespaces))
                    }
                    .disabled(title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }
}
