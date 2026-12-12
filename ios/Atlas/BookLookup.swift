import Foundation

// 책 정보 찾기. 웹 버전(js/lookup.js)과 같은 곳을 같은 순서로 쓴다:
// 국립중앙도서관(키) → 카카오 도서(키) → Google Books → Open Library. 서버에는 ISBN · 검색어만 간다.

struct BookInfo: Identifiable, Hashable {
    var id: String { isbn.isEmpty ? title + authors.joined() : isbn }
    var title: String
    var authors: [String]
    var publisher: String
    var isbn: String
    var description: String
    var coverURL: URL?
}

struct LookupKeys {
    var google = ""
    var kakao = ""
    var nl = ""

    static func load() -> LookupKeys {
        LookupKeys(google: Keychain.get("googleBooksKey"), kakao: Keychain.get("kakaoKey"), nl: Keychain.get("nlKey"))
    }
}

struct LookupOutcome {
    var books: [BookInfo] = []
    /// 안 나온 이유(키가 없다, 한도를 넘었다 등)
    var notes: [String] = []

    var hint: String {
        notes.isEmpty ? "" : notes.joined(separator: "\n")
    }
}

private struct LookupFailure: Error {
    var text: String
}

enum BookLookup {
    // MARK: 바깥에서 쓰는 것

    static func byISBN(_ isbn: String) async -> LookupOutcome {
        let d = isbn.filter { $0.isNumber }
        let k = LookupKeys.load()
        async let nl = run("국립중앙도서관", enabled: !k.nl.isEmpty) { try await nlSearch(["isbn": d], key: k.nl) }
        async let kakao = run("카카오 도서", enabled: !k.kakao.isEmpty) { try await kakaoSearch(d, target: "isbn", key: k.kakao) }
        async let google = run("Google Books", enabled: true) { try await googleSearch("isbn:\(d)", key: k.google) }
        async let ol = run("Open Library", enabled: true) { try await openLibrary(isbn: d) }
        let parts = await [nl, kakao, google, ol]
        return finish(parts, isbn: d, korean: true, keys: k)
    }

    static func search(_ text: String) async -> LookupOutcome {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return LookupOutcome() }
        let d = q.filter { $0.isNumber }
        if d.count == 13 || d.count == 10, q.filter({ !$0.isNumber && $0 != "-" && $0 != " " }).isEmpty {
            let r = await byISBN(d)
            if !r.books.isEmpty { return r }
        }
        let k = LookupKeys.load()
        let korean = q.unicodeScalars.contains { $0.value >= 0xAC00 && $0.value <= 0xD7A3 }
        async let nl = run("국립중앙도서관", enabled: !k.nl.isEmpty) { try await nlSearch(["title": q], key: k.nl) }
        async let kakao = run("카카오 도서", enabled: !k.kakao.isEmpty) { try await kakaoSearch(q, target: "title", key: k.kakao) }
        async let g1 = run("Google Books", enabled: true) { try await googleSearch("intitle:\(q)", key: k.google) }
        async let g2 = run("Google Books", enabled: true) { try await googleSearch(q, key: k.google) }
        async let ol = run("Open Library", enabled: true) { try await openLibrarySearch(q) }
        let parts = await [nl, kakao, g1, g2, ol]
        return finish(parts, isbn: nil, korean: korean, keys: k)
    }

    /// 표지 그림 내려받기
    static func cover(_ url: URL?) async -> Data? {
        guard let url else { return nil }
        guard let (data, resp) = try? await URLSession.shared.data(from: url),
              (resp as? HTTPURLResponse)?.statusCode == 200, data.count > 1000 else { return nil }
        return data
    }

    // MARK: 합치기

    private typealias Part = (name: String, books: [BookInfo], error: String?)

    private static func run(_ name: String, enabled: Bool, _ f: @escaping () async throws -> [BookInfo]) async -> Part {
        guard enabled else { return (name, [], nil) }
        do { return (name, try await f(), nil) } catch let e as LookupFailure { return (name, [], e.text) } catch { return (name, [], "연결하지 못했어요") }
    }

    private static func finish(_ parts: [Part], isbn: String?, korean: Bool, keys: LookupKeys) -> LookupOutcome {
        var out = LookupOutcome()
        var all = parts.flatMap { $0.books }
        if let isbn { all = all.filter { $0.isbn.isEmpty || $0.isbn == isbn || $0.isbn.hasSuffix(isbn) } }
        out.books = merge(all)
        for p in parts { if let e = p.error { out.notes.append("\(p.name): \(e)") } }
        if out.books.isEmpty, korean, keys.kakao.isEmpty, keys.nl.isEmpty {
            out.notes.append("한국 책은 설정(왼쪽 위 톱니바퀴)에서 카카오 도서 · 국립중앙도서관 키를 넣으면 훨씬 잘 찾아요.")
        }
        return out
    }

    /// 같은 책(ISBN 또는 제목+첫 지은이)을 하나로 합치고, 앞쪽 출처의 값을 우선한다
    private static func merge(_ list: [BookInfo]) -> [BookInfo] {
        func norm(_ s: String) -> String {
            s.lowercased().filter { $0.isLetter || $0.isNumber }
        }
        var order: [String] = []
        var map: [String: BookInfo] = [:]
        for b in list where !b.title.isEmpty {
            let key = b.isbn.isEmpty ? "t:" + norm(b.title) + norm(b.authors.first ?? "") : "i:" + b.isbn
            if var cur = map[key] {
                if cur.authors.isEmpty { cur.authors = b.authors }
                if cur.publisher.isEmpty { cur.publisher = b.publisher }
                if cur.description.isEmpty { cur.description = b.description }
                if cur.coverURL == nil { cur.coverURL = b.coverURL }
                map[key] = cur
            } else {
                map[key] = b
                order.append(key)
            }
        }
        return order.compactMap { map[$0] }
    }

    // MARK: 연결

    private static func getJSON(_ url: URL, headers: [String: String] = [:], source: String) async throws -> [String: Any] {
        var req = URLRequest(url: url)
        req.timeoutInterval = 12
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        let data: Data, resp: URLResponse
        do { (data, resp) = try await URLSession.shared.data(for: req) } catch { throw LookupFailure(text: "연결하지 못했어요") }
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard code == 200 else {
            switch code {
            case 401, 403: throw LookupFailure(text: "키가 올바르지 않거나 권한이 없어요 (\(code))")
            case 429: throw LookupFailure(text: "사용 한도를 넘었어요 (429). 잠시 뒤에 다시 해 보세요")
            default: throw LookupFailure(text: "응답 오류 (\(code))")
            }
        }
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw LookupFailure(text: "응답을 읽지 못했어요") }
        return json
    }

    private static func isbn13(_ s: String) -> String {
        let parts = s.split(whereSeparator: { !$0.isNumber }).map(String.init)
        return parts.first { $0.count == 13 } ?? parts.first ?? ""
    }

    // 국립중앙도서관 ISBN 서지정보 (인증키 필요)
    private static func nlSearch(_ params: [String: String], key: String) async throws -> [BookInfo] {
        var c = URLComponents(string: "https://www.nl.go.kr/seoji/SearchApi.do")!
        var items = [URLQueryItem(name: "cert_key", value: key), URLQueryItem(name: "result_style", value: "json"),
                     URLQueryItem(name: "page_no", value: "1"), URLQueryItem(name: "page_size", value: "10")]
        for (k, v) in params { items.append(URLQueryItem(name: k, value: v)) }
        c.queryItems = items
        let j = try await getJSON(c.url!, source: "국립중앙도서관")
        if (j["RESULT"] as? String) == "ERROR" { throw LookupFailure(text: "키 문제: \((j["ERR_MESSAGE"] as? String) ?? "")") }
        let docs = (j["docs"] as? [[String: Any]]) ?? (j["DOCS"] as? [[String: Any]]) ?? []
        return docs.compactMap { d in
            let title = (d["TITLE"] as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
            guard !title.isEmpty else { return nil }
            let sub = (d["SUBTITLE"] as? String).flatMap { $0.isEmpty ? nil : ": " + $0 } ?? ""
            let authorRaw = (d["AUTHOR"] as? String) ?? ""
            let authors = authorRaw.split(whereSeparator: { $0 == ";" || $0 == "," }).map { $0.trimmingCharacters(in: .whitespaces) }
                .filter { a in !a.isEmpty && !["옮김", "옮긴이", "번역", "그림", "그린이", "감수", "해제"].contains { a.contains($0) } }
                .map { a in a.replacingOccurrences(of: "지은이", with: "").replacingOccurrences(of: "지음", with: "").trimmingCharacters(in: .whitespaces) }
            let isbn = ((d["EA_ISBN"] as? String).flatMap { $0.isEmpty ? nil : $0 }) ?? (d["SET_ISBN"] as? String) ?? ""
            let cover = ((d["TITLE_URL"] as? String) ?? "").replacingOccurrences(of: "http://", with: "https://")
            return BookInfo(title: title + sub, authors: authors, publisher: (d["PUBLISHER"] as? String) ?? "", isbn: isbn,
                            description: "", coverURL: URL(string: cover))
        }
    }

    // 카카오 도서 검색 (REST API 키 필요)
    private static func kakaoSearch(_ query: String, target: String, key: String) async throws -> [BookInfo] {
        var c = URLComponents(string: "https://dapi.kakao.com/v3/search/book")!
        c.queryItems = [URLQueryItem(name: "query", value: query), URLQueryItem(name: "target", value: target), URLQueryItem(name: "size", value: "10")]
        let j = try await getJSON(c.url!, headers: ["Authorization": "KakaoAK \(key)"], source: "카카오 도서")
        let docs = (j["documents"] as? [[String: Any]]) ?? []
        return docs.compactMap { d in
            guard let title = d["title"] as? String, !title.isEmpty else { return nil }
            var cover = (d["thumbnail"] as? String) ?? ""
            cover = cover.replacingOccurrences(of: "http://", with: "https://")
            return BookInfo(title: title, authors: (d["authors"] as? [String]) ?? [], publisher: (d["publisher"] as? String) ?? "",
                            isbn: isbn13((d["isbn"] as? String) ?? ""), description: (d["contents"] as? String) ?? "",
                            coverURL: cover.isEmpty ? nil : URL(string: cover))
        }
    }

    private static func googleSearch(_ query: String, key: String) async throws -> [BookInfo] {
        var c = URLComponents(string: "https://www.googleapis.com/books/v1/volumes")!
        var items = [URLQueryItem(name: "q", value: query), URLQueryItem(name: "maxResults", value: "10"), URLQueryItem(name: "printType", value: "books")]
        if !key.isEmpty { items.append(URLQueryItem(name: "key", value: key)) }
        c.queryItems = items
        let j = try await getJSON(c.url!, source: "Google Books")
        let rows = (j["items"] as? [[String: Any]]) ?? []
        return rows.compactMap { item in
            guard let v = item["volumeInfo"] as? [String: Any], let title = v["title"] as? String else { return nil }
            var isbn = ""
            if let ids = v["industryIdentifiers"] as? [[String: Any]] {
                let list = ids.compactMap { $0["identifier"] as? String }
                isbn = list.first { $0.count == 13 } ?? list.first ?? ""
            }
            var cover: URL?
            if let links = v["imageLinks"] as? [String: Any], let s = (links["thumbnail"] as? String) ?? (links["smallThumbnail"] as? String) {
                cover = URL(string: s.replacingOccurrences(of: "http://", with: "https://"))
            }
            let subtitle = (v["subtitle"] as? String).map { ": " + $0 } ?? ""
            return BookInfo(title: title + subtitle, authors: (v["authors"] as? [String]) ?? [], publisher: (v["publisher"] as? String) ?? "",
                            isbn: isbn, description: (v["description"] as? String) ?? "", coverURL: cover)
        }
    }

    private static func openLibrary(isbn: String) async throws -> [BookInfo] {
        var c = URLComponents(string: "https://openlibrary.org/api/books")!
        c.queryItems = [URLQueryItem(name: "bibkeys", value: "ISBN:\(isbn)"), URLQueryItem(name: "format", value: "json"), URLQueryItem(name: "jscmd", value: "data")]
        let j = try await getJSON(c.url!, source: "Open Library")
        guard let book = j["ISBN:\(isbn)"] as? [String: Any], let title = book["title"] as? String else { return [] }
        let authors = (book["authors"] as? [[String: Any]])?.compactMap { $0["name"] as? String } ?? []
        let publisher = ((book["publishers"] as? [[String: Any]])?.first?["name"] as? String) ?? ""
        var cover: URL?
        if let cv = book["cover"] as? [String: Any], let s = (cv["large"] as? String) ?? (cv["medium"] as? String) { cover = URL(string: s) }
        return [BookInfo(title: title, authors: authors, publisher: publisher, isbn: isbn, description: "", coverURL: cover)]
    }

    private static func openLibrarySearch(_ q: String) async throws -> [BookInfo] {
        var c = URLComponents(string: "https://openlibrary.org/search.json")!
        c.queryItems = [URLQueryItem(name: "q", value: q), URLQueryItem(name: "limit", value: "6")]
        let j = try await getJSON(c.url!, source: "Open Library")
        let docs = (j["docs"] as? [[String: Any]]) ?? []
        return docs.compactMap { d in
            guard let title = d["title"] as? String else { return nil }
            let isbns = (d["isbn"] as? [String]) ?? []
            var cover: URL?
            if let id = d["cover_i"] as? Int { cover = URL(string: "https://covers.openlibrary.org/b/id/\(id)-M.jpg") }
            return BookInfo(title: title, authors: (d["author_name"] as? [String]) ?? [], publisher: ((d["publisher"] as? [String])?.first) ?? "",
                            isbn: isbns.first { $0.count == 13 } ?? "", description: "", coverURL: cover)
        }
    }
}
