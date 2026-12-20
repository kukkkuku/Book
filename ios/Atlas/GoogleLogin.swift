import AuthenticationServices
import CryptoKit
import Security
import UIKit

/// 구글 로그인(드라이브 「앱 전용 폴더」 권한 drive.appdata 하나만). 기기 간 동기화(js/sync.js)에 쓴다.
/// 앱 화면(WKWebView) 안에서는 구글이 로그인 창을 막으므로, 아이폰의 안전한 로그인 창(ASWebAuthenticationSession)을 띄운다.
/// PKCE 방식이라 앱 안에 비밀 값이 없다. 다시 로그인하지 않아도 되도록 새로 고침 열쇠(refresh token)는 이 기기 키체인에만 두고,
/// 웹 화면에는 1시간짜리 출입증(access token)만 넘긴다.
final class GoogleLogin: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = GoogleLogin()
    typealias Reply = (Any?, String?) -> Void
    private var session: ASWebAuthenticationSession?
    private let scope = "https://www.googleapis.com/auth/drive.appdata"
    private let service = "atlas.google.refresh"

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? UIWindow()
    }

    /// 「123-abc.apps.googleusercontent.com」 → 돌아올 주소의 앞부분 「com.googleusercontent.apps.123-abc」
    private static func scheme(_ clientId: String) -> String { clientId.split(separator: ".").reversed().joined(separator: ".") }

    /// 로그인 창을 띄워 출입증을 받는다: { token, expiresIn }
    func signIn(clientId: String, reply: @escaping Reply) {
        guard session == nil else { return reply(nil, "이미 로그인 창이 열려 있어요") }
        guard clientId.hasSuffix(".apps.googleusercontent.com") else { return reply(nil, "구글 클라이언트 ID 모양이 아니에요(….apps.googleusercontent.com)") }
        let verifier = Self.random(48)
        let challenge = Self.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        let scheme = Self.scheme(clientId)
        let redirect = "\(scheme):/oauth2redirect"
        var c = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        c.queryItems = [
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirect),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: scope),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
        ]
        let s = ASWebAuthenticationSession(url: c.url!, callbackURLScheme: scheme) { [weak self] url, error in
            DispatchQueue.main.async {
                self?.session = nil
                if let error {
                    let closed = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                    return reply(nil, closed ? "로그인 창을 닫으셨어요" : error.localizedDescription)
                }
                let q = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                guard let code = q.first(where: { $0.name == "code" })?.value else {
                    return reply(nil, q.first(where: { $0.name == "error" })?.value == "access_denied" ? "로그인 권한을 허용하지 않으셨어요" : "로그인을 마치지 못했어요")
                }
                self?.token(["code": code, "client_id": clientId, "redirect_uri": redirect, "grant_type": "authorization_code", "code_verifier": verifier], clientId: clientId, reply: reply)
            }
        }
        s.presentationContextProvider = self
        session = s
        if !s.start() {
            session = nil
            reply(nil, "로그인 창을 열지 못했어요")
        }
    }

    /// 로그인해 둔 적이 있으면 창 없이 새 출입증을 받는다. 없거나 풀렸으면 nil
    func refresh(clientId: String, reply: @escaping Reply) {
        guard let rt = read(clientId) else { return reply(nil, nil) }
        token(["refresh_token": rt, "client_id": clientId, "grant_type": "refresh_token"], clientId: clientId) { v, _ in reply(v, nil) }
    }

    func signOut() {
        SecItemDelete([kSecClass: kSecClassGenericPassword, kSecAttrService: service] as CFDictionary)
    }

    private func token(_ form: [String: String], clientId: String, reply: @escaping Reply) {
        var req = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let ok = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
        req.httpBody = form.map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: ok) ?? "")" }.joined(separator: "&").data(using: .utf8)
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            let j = (try? JSONSerialization.jsonObject(with: data ?? Data())) as? [String: Any] ?? [:]
            DispatchQueue.main.async {
                if let at = j["access_token"] as? String {
                    if let rt = j["refresh_token"] as? String { self?.save(rt, clientId) }
                    return reply(["token": at, "expiresIn": j["expires_in"] as? Int ?? 3600], nil)
                }
                if (j["error"] as? String) == "invalid_grant" { self?.signOut() } // 열쇠가 풀림(구글 계정에서 접근 해제 등) → 다시 로그인
                reply(nil, err.map { _ in "구글에 연결하지 못했어요. 인터넷 연결을 확인해 주세요" } ?? "구글 로그인에 실패했어요(\(j["error"] as? String ?? "알 수 없음"))")
            }
        }.resume()
    }

    // ── 키체인(이 기기에만, 잠금을 처음 푼 뒤부터 읽을 수 있게) ──
    private func save(_ value: String, _ account: String) {
        let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account]
        SecItemDelete(q as CFDictionary)
        var add = q
        add[kSecValueData] = Data(value.utf8)
        add[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
    private func read(_ account: String) -> String? {
        var out: CFTypeRef?
        let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account, kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    private static func random(_ n: Int) -> String {
        var b = [UInt8](repeating: 0, count: n)
        _ = SecRandomCopyBytes(kSecRandomDefault, n, &b)
        return base64URL(Data(b))
    }
    private static func base64URL(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
