import ActivityKit
import Foundation

/// بيانات البطاقة الحية. تُبنى مع التطبيق ومع الإضافة، وأسماء الحقول يطابقها lib/activity.ts
struct OrderAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// preparing أو ready أو picked_up أو cancelled
        var status: String
        var text: String
    }
    var shop: String
    var number: String
    var link: String
}
