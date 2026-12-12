import Foundation
import SwiftData

// 웹 버전을 담기 전의 아이폰 앱(SwiftUI)이 쓰던 보관소 모양.
// 그때 담은 책을 웹 보관소(IndexedDB)로 옮길 때 읽기만 한다(LegacyStore). 이름 · 항목을 바꾸면 예전 자료를 못 연다.

@Model
final class Shelf {
    var uid: String = UUID().uuidString
    var name: String = ""
    var createdAt: Date = Date()
    @Relationship(deleteRule: .nullify, inverse: \Book.shelf)
    var books: [Book]? = []

    init(name: String) { self.name = name }
}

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

    init(title: String) { self.title = title }
}

@Model
final class BookPhoto {
    var uid: String = UUID().uuidString
    @Attribute(.externalStorage) var imageData: Data = Data()
    @Attribute(.externalStorage) var thumbData: Data = Data()
    var text: String = ""
    var createdAt: Date = Date()
    var book: Book?

    init(imageData: Data, thumbData: Data) {
        self.imageData = imageData
        self.thumbData = thumbData
    }
}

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
