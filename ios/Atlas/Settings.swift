import SwiftUI
import Security

/// 키 보관: 아이폰 키체인(기기 안, 암호화)에 둔다
enum Keychain {
    static func get(_ key: String) -> String {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.kukkkuku.atlas",
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return "" }
        return String(data: d, encoding: .utf8) ?? ""
    }

    static func set(_ key: String, _ value: String) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.kukkkuku.atlas",
            kSecAttrAccount as String: key,
        ]
        SecItemDelete(base as CFDictionary)
        guard !value.isEmpty, let d = value.data(using: .utf8) else { return }
        var add = base
        add[kSecValueData as String] = d
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(add as CFDictionary, nil)
    }
}

/// 설정: API 키
struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var googleKey = ""
    @State private var saved = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SecureField("Google Books API 키", text: $googleKey)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("책 정보 검색")
                } footer: {
                    Text("비워 두어도 쓸 수 있어요. 키를 넣으면 검색 한도가 넉넉해져요. 키는 이 기기의 키체인에만 저장되고 다른 곳으로 보내지 않아요.")
                }
                Section("앱 정보") {
                    HStack {
                        Text("버전")
                        Spacer()
                        Text(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0").foregroundStyle(Theme.ink2)
                    }
                }
            }
            .navigationTitle("설정")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("완료") {
                        Keychain.set("googleBooksKey", googleKey.trimmingCharacters(in: .whitespacesAndNewlines))
                        dismiss()
                    }
                }
            }
            .onAppear { googleKey = Keychain.get("googleBooksKey") }
        }
    }
}
