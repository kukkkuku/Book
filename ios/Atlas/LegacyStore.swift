import Foundation
import Security
import SwiftData

/// 예전 아이폰 앱(SwiftUI)에 담긴 책 · 사진 · 발췌 · 폴더 · 조회 키를 웹 화면에 내어 준다(읽기만, 원본은 지우지 않는다).
///  - app://localhost/__legacy/index.json : 폴더 · 책 · 사진 목록과 키
///  - app://localhost/__legacy/cover/<책 uid>, /__legacy/photo/<사진 uid> : 사진 원본
/// 옮겨 담는 일은 js/native.js 의 moveLegacy() 가 한다.
@MainActor
final class LegacyStore {
    enum Failure: Error { case notFound }

    private var context: ModelContext?

    private func open() throws -> ModelContext? {
        if let context { return context }
        let file = URL.applicationSupportDirectory.appending(path: "default.store")
        guard FileManager.default.fileExists(atPath: file.path) else { return nil } // 예전 앱을 쓴 적이 없음
        let c = ModelContext(try ModelContainer(for: Shelf.self, Book.self, BookPhoto.self, Excerpt.self))
        context = c
        return c
    }

    func respond(_ path: String) throws -> (Data, String) {
        let parts = path.split(separator: "/").map(String.init) // ["__legacy", …]
        if parts.count == 2, parts[1] == "index.json" { return (try index(), "application/json; charset=utf-8") }
        guard parts.count == 3, let c = try open() else { throw Failure.notFound }
        let uid = parts[2]
        if parts[1] == "cover", let d = try c.fetch(FetchDescriptor<Book>(predicate: #Predicate { $0.uid == uid })).first?.coverData {
            return (d, Self.imageType(d))
        }
        if parts[1] == "photo", let p = try c.fetch(FetchDescriptor<BookPhoto>(predicate: #Predicate { $0.uid == uid })).first {
            return (p.imageData, Self.imageType(p.imageData))
        }
        throw Failure.notFound
    }

    private func index() throws -> Data {
        var out: [String: Any] = [
            "keys": ["google": Self.key("googleBooksKey"), "kakao": Self.key("kakaoKey"), "nl": Self.key("nlKey")],
            "folders": [], "books": [],
        ]
        if let c = try open() {
            out["folders"] = try c.fetch(FetchDescriptor<Shelf>()).map { ["id": $0.uid, "name": $0.name, "at": Self.ms($0.createdAt)] as [String: Any] }
            out["books"] = try c.fetch(FetchDescriptor<Book>()).map { b in
                [
                    "id": b.uid, "title": b.title, "authors": b.authors, "publisher": b.publisher, "isbn": b.isbn,
                    "description": b.bookDescription, "at": Self.ms(b.createdAt), "folderId": b.shelf?.uid ?? "", "cover": b.coverData != nil,
                    "photos": (b.photos ?? []).sorted { $0.createdAt < $1.createdAt }.map { ["id": $0.uid, "text": $0.text, "at": Self.ms($0.createdAt)] as [String: Any] },
                    "excerpts": (b.excerpts ?? []).sorted { $0.createdAt < $1.createdAt }.map { ["id": $0.uid, "text": $0.text, "source": $0.source, "at": Self.ms($0.createdAt)] as [String: Any] },
                ] as [String: Any]
            }
        }
        return try JSONSerialization.data(withJSONObject: out)
    }

    private static func ms(_ d: Date) -> Int { Int(d.timeIntervalSince1970 * 1000) }
    private static func imageType(_ d: Data) -> String { d.starts(with: [0x89, 0x50]) ? "image/png" : "image/jpeg" }

    private static func key(_ account: String) -> String {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.kukkkuku.atlas",
            kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return "" }
        return String(data: d, encoding: .utf8) ?? ""
    }
}
