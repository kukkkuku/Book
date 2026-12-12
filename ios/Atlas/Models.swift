import Foundation
import SwiftData
import UIKit

// 폴더 › 책 › 사진 · 발췌. 웹 버전과 같은 구조.

/// 폴더: 책 여러 권을 묶는 칸
@Model
final class Shelf {
    var uid: String = UUID().uuidString
    var name: String = ""
    var createdAt: Date = Date()
    @Relationship(deleteRule: .nullify, inverse: \Book.shelf)
    var books: [Book]? = []

    init(name: String) {
        self.name = name
    }
}

/// 책 한 권
@Model
final class Book {
    var uid: String = UUID().uuidString
    var title: String = ""
    var authors: [String] = []
    var publisher: String = ""
    var isbn: String = ""
    var bookDescription: String = ""
    @Attribute(.externalStorage) var coverData: Data?
    var createdAt: Date = Date()
    var shelf: Shelf?
    @Relationship(deleteRule: .cascade, inverse: \BookPhoto.book)
    var photos: [BookPhoto]? = []
    @Relationship(deleteRule: .cascade, inverse: \Excerpt.book)
    var excerpts: [Excerpt]? = []

    init(title: String, authors: [String] = [], publisher: String = "", isbn: String = "", description: String = "", shelf: Shelf? = nil) {
        self.title = title
        self.authors = authors
        self.publisher = publisher
        self.isbn = isbn
        self.bookDescription = description
        self.shelf = shelf
    }

    var authorLine: String { authors.joined(separator: ", ") }

    /// 최근에 담은 사진부터
    var sortedPhotos: [BookPhoto] {
        (photos ?? []).sorted { $0.createdAt > $1.createdAt }
    }

    var sortedExcerpts: [Excerpt] {
        (excerpts ?? []).sorted { $0.createdAt > $1.createdAt }
    }

    /// 목록에 보여 줄 대표 그림: 표지 → 첫 사진
    var thumbnail: UIImage? {
        if let d = coverData, let img = UIImage(data: d) { return img }
        if let p = sortedPhotos.last, let img = UIImage(data: p.thumbData) { return img }
        return nil
    }
}

/// 책에 담은 사진 한 장 (표지 · 본문 · 기타)
@Model
final class BookPhoto {
    var uid: String = UUID().uuidString
    @Attribute(.externalStorage) var imageData: Data = Data()
    @Attribute(.externalStorage) var thumbData: Data = Data()
    /// 사진에서 읽은 글자 (아직 안 읽었으면 빈 칸)
    var text: String = ""
    var createdAt: Date = Date()
    var book: Book?

    init(imageData: Data, thumbData: Data) {
        self.imageData = imageData
        self.thumbData = thumbData
    }
}

/// 발췌한 문장
@Model
final class Excerpt {
    var uid: String = UUID().uuidString
    var text: String = ""
    var source: String = ""
    var createdAt: Date = Date()
    var book: Book?

    init(text: String, source: String = "") {
        self.text = text
        self.source = source
    }
}
