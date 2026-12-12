import SwiftUI
import SwiftData

/// 서재 (첫 화면): 폴더 + 폴더에 넣지 않은 책
struct LibraryView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Shelf.createdAt) private var shelves: [Shelf]
    @Query(sort: \Book.createdAt, order: .reverse) private var books: [Book]

    @State private var showAdd = false
    @State private var showSettings = false
    @State private var showNewFolder = false
    @State private var folderName = ""
    @State private var bookToDelete: Book?

    private var loose: [Book] { books.filter { $0.shelf == nil } }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 14), count: 3), spacing: 14) {
                        ForEach(shelves) { s in
                            NavigationLink(value: s) {
                                FolderTile(name: s.name, count: (s.books ?? []).count)
                            }
                            .buttonStyle(.plain)
                        }
                        Button {
                            folderName = ""
                            showNewFolder = true
                        } label: {
                            VStack(spacing: 4) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 12).strokeBorder(style: StrokeStyle(lineWidth: 2, dash: [6, 4])).foregroundStyle(Theme.ink2.opacity(0.5))
                                    Image(systemName: "plus").font(.system(size: 28, weight: .semibold)).foregroundStyle(Theme.ink2)
                                }
                                .frame(height: 78)
                                Text("새 폴더").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.forest)
                                Text(" ").font(.caption)
                            }
                        }
                        .buttonStyle(.plain)
                    }

                    if !shelves.isEmpty && !loose.isEmpty {
                        Text("폴더에 넣지 않은 책 \(loose.count)").font(.footnote.weight(.bold)).foregroundStyle(Theme.ink2)
                    }

                    if books.isEmpty {
                        Button { showAdd = true } label: {
                            VStack(spacing: 6) {
                                Text("📚").font(.system(size: 44))
                                Text("아직 책이 없어요").font(.headline).foregroundStyle(Theme.ink)
                                Text("여기를 눌러 바코드를 찍거나 제목으로 찾아 보세요").font(.footnote).foregroundStyle(Theme.ink2)
                                    .multilineTextAlignment(.center)
                                    .padding(.horizontal, 16)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 30)
                            .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.line))
                        }
                        .buttonStyle(.plain)
                    }

                    ForEach(loose) { b in
                        NavigationLink(value: b) { BookRow(book: b) }
                            .buttonStyle(.plain)
                            .contextMenu { BookContextMenu(book: b) { bookToDelete = b } }
                    }
                }
                .padding(16)
            }
            .background(Theme.bg)
            .navigationTitle("서재")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                        .accessibilityLabel("설정")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("책 추가") { showAdd = true }
                        .buttonStyle(.borderedProminent)
                        .buttonBorderShape(.capsule)
                        .tint(Theme.forestFill)
                        .accessibilityLabel("책 추가")
                }
            }
            .navigationDestination(for: Shelf.self) { ShelfView(shelf: $0) }
            .navigationDestination(for: Book.self) { BookView(book: $0) }
            .sheet(isPresented: $showAdd) { AddBookView(shelf: nil) }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .alert("새 폴더", isPresented: $showNewFolder) {
                TextField("폴더 이름", text: $folderName)
                Button("만들기") {
                    let n = folderName.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !n.isEmpty { context.insert(Shelf(name: n)) }
                }
                Button("취소", role: .cancel) {}
            }
            .confirmationDialog("이 책과 담은 사진·발췌를 모두 지울까요?", isPresented: Binding(get: { bookToDelete != nil }, set: { if !$0 { bookToDelete = nil } }), titleVisibility: .visible) {
                Button("지우기", role: .destructive) {
                    if let b = bookToDelete { context.delete(b) }
                    bookToDelete = nil
                }
                Button("취소", role: .cancel) { bookToDelete = nil }
            }
        }
    }
}

/// 책 카드를 꾹 눌렀을 때 나오는 메뉴: 폴더 옮기기 · 지우기
struct BookContextMenu: View {
    var book: Book
    var onDelete: () -> Void
    @Query(sort: \Shelf.createdAt) private var shelves: [Shelf]

    var body: some View {
        if !shelves.isEmpty {
            Menu("폴더로 이동") {
                ForEach(shelves) { s in
                    Button(s.name) { book.shelf = s }
                }
                if book.shelf != nil {
                    Button("폴더에서 빼기") { book.shelf = nil }
                }
            }
        }
        Button("서재에서 지우기", role: .destructive, action: onDelete)
    }
}

/// 폴더 안 책 목록
struct ShelfView: View {
    @Bindable var shelf: Shelf
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var showAdd = false
    @State private var showRename = false
    @State private var showDelete = false
    @State private var newName = ""
    @State private var bookToDelete: Book?

    private var items: [Book] { (shelf.books ?? []).sorted { $0.createdAt > $1.createdAt } }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if items.isEmpty {
                    Button { showAdd = true } label: {
                        VStack(spacing: 6) {
                            Text("이 폴더는 비어 있어요").font(.headline).foregroundStyle(Theme.ink)
                            Text("눌러서 책을 추가하세요").font(.footnote).foregroundStyle(Theme.ink2)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 30)
                        .background(Theme.paper, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.line))
                    }
                    .buttonStyle(.plain)
                }
                ForEach(items) { b in
                    NavigationLink(value: b) { BookRow(book: b) }
                        .buttonStyle(.plain)
                        .contextMenu { BookContextMenu(book: b) { bookToDelete = b } }
                }
            }
            .padding(16)
        }
        .background(Theme.bg)
        .navigationTitle(shelf.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button("책 추가") { showAdd = true }
                    Button("이름 바꾸기") { newName = shelf.name; showRename = true }
                    Button("폴더 지우기 (책은 남음)", role: .destructive) { showDelete = true }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .sheet(isPresented: $showAdd) { AddBookView(shelf: shelf) }
        .alert("폴더 이름", isPresented: $showRename) {
            TextField("폴더 이름", text: $newName)
            Button("저장") {
                let n = newName.trimmingCharacters(in: .whitespacesAndNewlines)
                if !n.isEmpty { shelf.name = n }
            }
            Button("취소", role: .cancel) {}
        }
        .confirmationDialog("이 폴더를 지울까요? 안의 책은 서재에 남아요.", isPresented: $showDelete, titleVisibility: .visible) {
            Button("폴더 지우기", role: .destructive) {
                context.delete(shelf)
                dismiss()
            }
            Button("취소", role: .cancel) {}
        }
        .confirmationDialog("이 책과 담은 사진·발췌를 모두 지울까요?", isPresented: Binding(get: { bookToDelete != nil }, set: { if !$0 { bookToDelete = nil } }), titleVisibility: .visible) {
            Button("지우기", role: .destructive) {
                if let b = bookToDelete { context.delete(b) }
                bookToDelete = nil
            }
            Button("취소", role: .cancel) { bookToDelete = nil }
        }
    }
}
