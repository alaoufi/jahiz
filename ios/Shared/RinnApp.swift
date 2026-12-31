import SwiftUI
import UIKit
import UserNotifications
import WebKit

/// رِنّ للآيفون: غلاف خفيف يعرض صفحة «رمزي» من الموقع، ويضيف ما لا يستطيعه المتصفح:
/// إشعار «طلبك جاهز» بصوت والجوال مقفل. الكود نفسه للتطبيق الكامل وللـ App Clip.
@main
struct RinnApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @StateObject private var model = Model.shared

    var body: some Scene {
        WindowGroup {
            WebScreen(model: model)
                .ignoresSafeArea()
                .background(Color(red: 0.071, green: 0.192, blue: 0.173))
                // الفتح بمسح الرمز أو برابط الموقع: نعرض الصفحة المطلوبة نفسها
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    if let url = activity.webpageURL { model.open(url) }
                }
                .onOpenURL { model.open($0) }
        }
    }
}

/// حالة مشتركة: العنوان المطلوب عرضه، ورمز جهاز الإشعارات حين يصل من أبل
final class Model: ObservableObject {
    static let shared = Model()
    static let host = (Bundle.main.object(forInfoDictionaryKey: "RinnHost") as? String) ?? "jahiz.jahiz-app.workers.dev"
    static var home: URL { URL(string: "https://\(host)/me")! }

    @Published var target: URL = Model.home
    @Published var pushToken: String?

    /// لا نفتح إلا صفحات موقعنا، حتى لا يُستغل التطبيق لعرض موقع آخر
    func open(_ url: URL) {
        guard url.scheme == "https", url.host == Model.host else { return }
        target = url
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        registerForPush(application)
        return true
    }

    /// App Clip يأخذ إذنًا مؤقتًا (8 ساعات) دون سؤال. التطبيق الكامل يسأل مرة واحدة.
    private func registerForPush(_ application: UIApplication) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral:
                DispatchQueue.main.async { application.registerForRemoteNotifications() }
            case .notDetermined:
                #if APPCLIP
                break // فتحه العميل من بطاقة أوقف فيها الإشعارات
                #else
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    if granted { DispatchQueue.main.async { application.registerForRemoteNotifications() } }
                }
                #endif
            default:
                break
            }
        }
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        DispatchQueue.main.async { Model.shared.pushToken = token }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NSLog("rinn: push registration failed: %@", error.localizedDescription)
    }

    /// الإشعار والتطبيق مفتوح: يظهر ويرنّ كذلك
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound, .list])
    }

    /// الضغط على الإشعار يفتح صفحة الطلب
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if let link = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: link) {
            DispatchQueue.main.async { Model.shared.open(url) }
        }
        completionHandler()
    }
}

/// صفحة الموقع داخل التطبيق. بعد كل تحميل يُسلَّم رمز الإشعارات للموقع ليربطه برمز العميل.
struct WebScreen: UIViewRepresentable {
    @ObservedObject var model: Model

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // يبقى رمز العميل محفوظًا بين مرات الفتح
        config.allowsInlineMediaPlayback = true
        // الموقع يعرف من هذا الاسم أنه داخل التطبيق، فلا يعرض خطوات «أضف إلى الشاشة الرئيسية»
        #if APPCLIP
        config.applicationNameForUserAgent = "RinnApp/1.0 RinnClip"
        #else
        config.applicationNameForUserAgent = "RinnApp/1.0"
        #endif
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.071, green: 0.192, blue: 0.173, alpha: 1)
        web.scrollView.backgroundColor = web.backgroundColor
        web.allowsBackForwardNavigationGestures = true
        context.coordinator.web = web
        context.coordinator.load(model.target)
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {
        context.coordinator.load(model.target)
        context.coordinator.deliver(token: model.pushToken)
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        weak var web: WKWebView?
        private var shown: URL?
        private var token: String?
        private var sent: String?

        func load(_ url: URL) {
            guard url != shown else { return }
            shown = url
            web?.load(URLRequest(url: url))
        }

        func deliver(token: String?) {
            self.token = token
            send()
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { sent = nil; send() }

        /// يُرسل من داخل الصفحة نفسها، فيذهب معه ملف تعريف الجوال الذي يحدد العميل
        private func send() {
            guard let token, token != sent, let web, web.url?.host == Model.host, !web.isLoading else { return }
            sent = token
            #if APPCLIP
            let clip = "true"
            #else
            let clip = "false"
            #endif
            #if DEBUG
            let sandbox = "true"
            #else
            let sandbox = "false"
            #endif
            let js = """
            fetch('/api/me/apns', { method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: '\(token)', clip: \(clip), sandbox: \(sandbox) }) })
              .then(function () { window.dispatchEvent(new Event('rinn-push')) })
            """
            web.evaluateJavaScript(js, completionHandler: nil)
        }

        /// روابط خارج الموقع (اتصال، خرائط، محفظة) تُفتح في النظام لا داخل التطبيق
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else { return decisionHandler(.allow) }
            if url.scheme == "https", url.host == Model.host { return decisionHandler(.allow) }
            if url.scheme == "about" { return decisionHandler(.allow) }
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        }
    }
}
