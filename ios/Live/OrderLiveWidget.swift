import ActivityKit
import SwiftUI
import WidgetKit

private let green = Color(red: 0.071, green: 0.192, blue: 0.173)
private let bright = Color(red: 0.122, green: 0.816, blue: 0.478)
private let gold = Color(red: 0.96, green: 0.77, blue: 0.31)

private func icon(_ status: String) -> String {
    switch status {
    case "ready": return "bell.fill"
    case "picked_up": return "checkmark.circle.fill"
    case "cancelled": return "xmark.circle.fill"
    default: return "clock.fill"
    }
}

/// جهاز النداء مصغّرًا: رقم العميل في الوسط وحوله أنوار، خضراء عند الجاهزية
struct Buzzer: View {
    let number: String
    let status: String
    let size: CGFloat
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.29, style: .continuous).fill(Color.white.opacity(0.09))
            ForEach(0..<16, id: \.self) { i in
                Circle().fill(status == "ready" ? bright : gold.opacity(0.45))
                    .frame(width: size * 0.055, height: size * 0.055)
                    .offset(y: -size * 0.39)
                    .rotationEffect(.degrees(Double(i) * 22.5))
            }
            RoundedRectangle(cornerRadius: size * 0.13, style: .continuous).fill(Color.white)
                .frame(width: size * 0.48, height: size * 0.48)
            Text(number).font(.system(size: size * 0.25, weight: .heavy, design: .rounded)).foregroundColor(green)
                .lineLimit(1).minimumScaleFactor(0.3).frame(width: size * 0.42)
        }
        .frame(width: size, height: size)
    }
}

@main
struct OrderLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: OrderAttributes.self) { context in
            HStack(spacing: 16) {
                Buzzer(number: context.attributes.number, status: context.state.status, size: 92)
                VStack(alignment: .leading, spacing: 4) {
                    Text(context.attributes.shop).font(.subheadline.weight(.semibold)).lineLimit(1)
                    Text(context.state.text).font(.title2.bold()).lineLimit(2).minimumScaleFactor(0.7)
                        .foregroundColor(context.state.status == "ready" ? bright : gold)
                    Text("رقمك \(context.attributes.number)").font(.footnote).foregroundColor(.white.opacity(0.65)).lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .foregroundColor(.white)
            .activityBackgroundTint(green)
            .activitySystemActionForegroundColor(.white)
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
