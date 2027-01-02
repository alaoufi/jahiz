import ActivityKit
import SwiftUI
import WidgetKit

private let green = Color(red: 0.071, green: 0.192, blue: 0.173)
private let gold = Color(red: 0.96, green: 0.77, blue: 0.31)

private func icon(_ status: String) -> String {
    switch status {
    case "ready": return "bell.fill"
    case "picked_up": return "checkmark.circle.fill"
    case "cancelled": return "xmark.circle.fill"
    default: return "clock.fill"
    }
}

@main
struct OrderLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: OrderAttributes.self) { context in
            let ready = context.state.status == "ready"
            HStack(spacing: 14) {
                Image(systemName: icon(context.state.status)).font(.title2).foregroundColor(ready ? green : gold)
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.attributes.shop).font(.subheadline).lineLimit(1)
                    Text(context.state.text).font(.headline).lineLimit(2)
                }
                Spacer(minLength: 8)
                Text(context.attributes.number).font(.system(size: 34, weight: .heavy, design: .rounded))
                    .lineLimit(1).minimumScaleFactor(0.5)
            }
            .padding(16)
            .foregroundColor(ready ? green : .white)
            .activityBackgroundTint(ready ? gold : green)
            .activitySystemActionForegroundColor(ready ? green : .white)
            .environment(\.layoutDirection, .rightToLeft)
            .widgetURL(URL(string: context.attributes.link))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: icon(context.state.status)).font(.title2).foregroundColor(gold)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.attributes.number).font(.title2.bold())
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 2) {
                        Text(context.attributes.shop).font(.subheadline)
                        Text(context.state.text).font(.headline)
                    }.environment(\.layoutDirection, .rightToLeft)
                }
            } compactLeading: {
                Image(systemName: icon(context.state.status)).foregroundColor(gold)
            } compactTrailing: {
                Text(context.attributes.number).bold()
            } minimal: {
                Image(systemName: icon(context.state.status)).foregroundColor(gold)
            }
            .widgetURL(URL(string: context.attributes.link))
        }
    }
}
