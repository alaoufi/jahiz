import ActivityKit
import Foundation

/// ما ترسله صفحة الطلب للتطبيق: رقم الطلب وحالته
struct OrderMessage {
    let token, number, shop, status, text: String

    init?(_ body: Any) {
        guard let d = body as? [String: Any],
              let token = d["token"] as? String, token.range(of: "^[A-Za-z0-9_-]{8,100}$", options: .regularExpression) != nil,
              let number = d["number"] as? String, let shop = d["shop"] as? String,
              let status = d["status"] as? String, let text = d["text"] as? String else { return nil }
        self.token = token; self.number = number; self.shop = shop; self.status = status; self.text = text
    }
    var link: String { "https://\(Model.host)/o/\(token)" }
}

/// البطاقة الحية على شاشة القفل: تبدأ حين يمسح العميل رمز طلبه، ثم يحدّثها الخادم والتطبيق مغلق
@MainActor
enum OrderLive {
    /// ترجع رمز تحديث البطاقة لكل طلب عبر onToken، ومنه يرسل الخادم التحديث
    static func show(_ order: OrderMessage, onToken: @escaping (String) -> Void) {
        let state = OrderAttributes.ContentState(status: order.status, text: order.text)
        let content = ActivityContent(state: state, staleDate: nil)
        let current = Activity<OrderAttributes>.activities.first { $0.attributes.link == order.link && $0.activityState == .active }
        let live = order.status == "preparing" || order.status == "ready"

        if let current {
            Task {
                if live { await current.update(content) }
                else { await current.end(content, dismissalPolicy: .after(Date().addingTimeInterval(300))) }
            }
            if live { follow(current, onToken) }
            return
        }
        guard order.status == "preparing", ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        do {
            let activity = try Activity.request(
                attributes: OrderAttributes(shop: order.shop, number: order.number, link: order.link),
                content: content, pushType: .token)
            follow(activity, onToken)
        } catch {
            NSLog("rinn: live activity failed: %@", error.localizedDescription)
        }
    }

    private static var followed: [String: Task<Void, Never>] = [:]
    /// النظام يسلّم الرمز بعد لحظات وقد يبدّله لاحقًا
    private static func follow(_ activity: Activity<OrderAttributes>, _ onToken: @escaping (String) -> Void) {
        if let token = activity.pushToken { onToken(hex(token)) }
        followed[activity.id]?.cancel()
        followed[activity.id] = Task {
            for await token in activity.pushTokenUpdates { onToken(hex(token)) }
        }
    }
    private static func hex(_ data: Data) -> String { data.map { String(format: "%02x", $0) }.joined() }
}
