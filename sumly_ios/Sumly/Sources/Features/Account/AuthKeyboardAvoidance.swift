import Observation
import SwiftUI
import UIKit

/// 认证与邮箱绑定表单中的可聚焦输入项标识。
enum AuthFocusField: Hashable, Sendable {
    case phone
    case email
    case password
    case confirmation
    case code
}

/// 触发焦点自动滚动的组合键：焦点切换或键盘增高（如中文输入法候选栏/强密码提示条展开）时重新定位。
struct AuthFocusScrollTrigger: Equatable, Sendable {
    let field: AuthFocusField?
    let expansionRevision: Int
}

/// 认证表单键盘避让与焦点滚动的纯布局计算，便于单测覆盖系统键盘与第三方输入法增高场景。
enum AuthKeyboardAvoidanceLayout {
    /// 将当前聚焦输入框定位到可视区域偏上位置，避开中文输入法候选栏、强密码条与字段下方错误提示。
    static let scrollAnchor = UnitPoint(x: 0.5, y: 0.28)
    /// 即使系统已收缩 ScrollView 底部安全区，也保留足够的底部滚动余量，确保最底部的验证码框能滚到可视区中上部。
    static let minimumBottomClearance: CGFloat = 160
    /// 系统未完全收缩或第三方输入法额外增高时，在未覆盖重叠高度之上追加的缓冲余量。
    static let overlapBuffer: CGFloat = 140
    /// 键盘高度增幅超过该阈值（pt）才触发二次滚动，避免交互式下滑收起键盘时反向回弹。
    static let expansionThreshold: CGFloat = 4

    static func bottomClearance(
        scrollContainerMaxY: CGFloat,
        keyboardTopY: CGFloat?,
        isKeyboardVisible: Bool
    ) -> CGFloat {
        guard isKeyboardVisible else { return 0 }
        let uncoveredOverlap: CGFloat
        if let keyboardTopY, scrollContainerMaxY > 0 {
            uncoveredOverlap = max(0, scrollContainerMaxY - keyboardTopY)
        } else {
            uncoveredOverlap = 0
        }
        return max(minimumBottomClearance, uncoveredOverlap + overlapBuffer)
    }

    static func shouldTriggerScrollOnFrameChange(
        previousVisibleHeight: CGFloat,
        newVisibleHeight: CGFloat,
        wasVisible: Bool
    ) -> Bool {
        guard newVisibleHeight > 1 else { return false }
        if !wasVisible { return true }
        return newVisibleHeight > previousVisibleHeight + expansionThreshold
    }
}

/// 监听系统与第三方输入法的实时高度与顶部位置，严格遵循 Swift 6 `@MainActor` 与无循环引用释放。
@MainActor
@Observable
final class AuthKeyboardTracker {
    private(set) var isKeyboardVisible: Bool = false
    private(set) var keyboardTopY: CGFloat?
    private(set) var keyboardVisibleHeight: CGFloat = 0
    private(set) var expansionRevision: Int = 0

    @ObservationIgnored nonisolated(unsafe) private var observerTokens: [any NSObjectProtocol] = []
    @ObservationIgnored private let notificationCenter: NotificationCenter
    @ObservationIgnored private let windowHeightProvider: @MainActor () -> CGFloat

    init(
        notificationCenter: NotificationCenter = .default,
        windowHeightProvider: @escaping @MainActor () -> CGFloat = AuthKeyboardTracker.currentWindowHeight
    ) {
        self.notificationCenter = notificationCenter
        self.windowHeightProvider = windowHeightProvider

        let frameNames: [Notification.Name] = [
            UIResponder.keyboardWillShowNotification,
            UIResponder.keyboardWillChangeFrameNotification,
            UIResponder.keyboardDidShowNotification
        ]

        var tokens: [any NSObjectProtocol] = frameNames.map { name in
            notificationCenter.addObserver(
                forName: name,
                object: nil,
                queue: .main
            ) { [weak self] notification in
                let endFrame = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
                MainActor.assumeIsolated {
                    self?.handleKeyboardFrame(endFrame)
                }
            }
        }

        let hideToken = notificationCenter.addObserver(
            forName: UIResponder.keyboardWillHideNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.handleKeyboardHide()
            }
        }
        tokens.append(hideToken)
        observerTokens = tokens
    }

    deinit {
        for token in observerTokens {
            notificationCenter.removeObserver(token)
        }
    }

    private func handleKeyboardFrame(_ endFrame: CGRect?) {
        guard let endFrame else { return }
        let windowHeight = windowHeightProvider()
        let visibleHeight: CGFloat
        if windowHeight > 0 {
            visibleHeight = max(0, windowHeight - endFrame.minY)
        } else {
            visibleHeight = max(0, endFrame.height)
        }

        let wasVisible = isKeyboardVisible
        let previousHeight = keyboardVisibleHeight

        if visibleHeight > 1 {
            isKeyboardVisible = true
            keyboardTopY = endFrame.minY
            keyboardVisibleHeight = visibleHeight
            if AuthKeyboardAvoidanceLayout.shouldTriggerScrollOnFrameChange(
                previousVisibleHeight: previousHeight,
                newVisibleHeight: visibleHeight,
                wasVisible: wasVisible
            ) {
                expansionRevision &+= 1
            }
        } else {
            handleKeyboardHide()
        }
    }

    private func handleKeyboardHide() {
        isKeyboardVisible = false
        keyboardTopY = nil
        keyboardVisibleHeight = 0
    }

    private static func currentWindowHeight() -> CGFloat {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let activeScene = scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
        return activeScene?.screen.bounds.height ?? 0
    }
}

extension View {
    func authField(isFocused: Bool = false) -> some View {
        padding(14)
            .background(GoldTheme.card, in: GoldTheme.rangeShape)
            .overlay(
                GoldTheme.rangeShape.strokeBorder(
                    isFocused ? GoldTheme.gold.opacity(0.75) : GoldTheme.cardStroke,
                    lineWidth: isFocused ? 1.5 : 1
                )
            )
            .contentShape(GoldTheme.rangeShape)
    }
}

/// 认证页次级模式切换按钮（如「已有账户，去登录」「注册邮箱账户」）：描边胶囊 + 轻金底色，明确呈现可点击反馈。
struct AuthSecondaryCapsuleButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(.subheadline, design: .rounded).weight(.semibold))
            .foregroundStyle(GoldTheme.gold)
            .frame(maxWidth: .infinity)
            .frame(minHeight: 44)
            .padding(.horizontal, 16)
            .background(GoldTheme.gold.opacity(0.10), in: GoldTheme.capsuleShape)
            .overlay(
                GoldTheme.capsuleShape.strokeBorder(
                    GoldTheme.gold.opacity(0.45),
                    lineWidth: 1
                )
            )
            .contentShape(GoldTheme.capsuleShape)
            .opacity(configuration.isPressed ? 0.72 : 1)
            .scaleEffect(configuration.isPressed ? 0.99 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}
