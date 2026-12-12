import Foundation

// 공개 책 정보를 가져온다: Google Books → Open Library 순서. 서버에는 ISBN · 검색어만 간다.

struct BookInfo: Identifiable, Hashable {
    var id: String { isbn.isEmpty ? title + authors.joined() : isbn }
    var title: String
    var authors: [String]
    var publisher: String
    var isbn: String
    var description: String
    var coverURL: URL?
}

enum BookLookup {
    static func byISBN(_ isbn: String) async -> BookInfo? {
        let digits = isbn.filter { $0.isNumber }
        if let g = await google(query: "isbn:\(digits)").first { return g }
        return await openLibrary(isbn: digits)
    }

    static func search(_ text: String) async -> [BookInfo] {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return [] }
        let digits = q.filter { $0.isNumber }
        if digits.count == 13 || digits.count == 10 {
            if let b = await byISBN(digits) { return [b] }
        }
        return await google(query: q)
    }

    /// 표지 그림 내려받기
    static func cover(_ url: URL?) async -> Data? {
        guard let url else { return nil }
        guard let (data, resp) = try? await URLSession.shared.data(from: url),
              (resp as? HTTPURLResponse)?.statusCode == 200, data.count > 1000 else { return nil }
        return data
    }

    private static func google(query: String) async -> [BookInfo] {
        var comps = URLComponents(string: "https://www.googleapis.com/books/v1/volumes")!
        comps.queryItems = [URLQueryItem(name: "q", value: query), URLQueryItem(name: "maxResults", value: "10")]
        let key = Keychain.get("googleBooksKey")
        if !key.isEmpty { comps.queryItems?.append(URLQueryItem(name: "key", value: key)) }
        guard let url = comps.url,
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = json["items"] as? [[String: Any]] else { return [] }
        return items.compactMap { item -> BookInfo? in
            guard let v = item["volumeInfo"] as? [String: Any], let title = v["title"] as? String else { return nil }
            var isbn = ""
            if let ids = v["industryIdentifiers"] as? [[String: Any]] {
                let list = ids.compactMap { $0["identifier"] as? String }
                isbn = list.first { $0.count == 13 } ?? list.first ?? ""
            }
            var cover: URL?
            if let links = v["imageLinks"] as? [String: Any], var s = (links["thumbnail"] as? String) ?? (links["smallThumbnail"] as? String) {
                s = s.replacingOccurrences(of: "http://", with: "https://")
                cover = URL(string: s)
            }
            let subtitle = (v["subtitle"] as? String).map { ": " + $0 } ?? ""
            return BookInfo(
                title: title + subtitle,
                authors: (v["authors"] as? [String]) ?? [],
                publisher: (v["publisher"] as? String) ?? "",
                isbn: isbn,
                description: (v["description"] as? String) ?? "",
                coverURL: cover)
        }
    }

    private static func openLibrary(isbn: String) async -> BookInfo? {
        guard let url = URL(string: "https://openlibrary.org/api/books?bibkeys=ISBN:\(isbn)&format=json&jscmd=data"),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let book = json["ISBN:\(isbn)"] as? [String: Any],
              let title = book["title"] as? String else { return nil }
        let authors = (book["authors"] as? [[String: Any]])?.compactMap { $0["name"] as? String } ?? []
        let publisher = ((book["publishers"] as? [[String: Any]])?.first?["name"] as? String) ?? ""
        var cover: URL?
        if let c = book["cover"] as? [String: Any], let s = (c["large"] as? String) ?? (c["medium"] as? String) { cover = URL(string: s) }
        return BookInfo(title: title, authors: authors, publisher: publisher, isbn: isbn, description: "", coverURL: cover)
    }
}
