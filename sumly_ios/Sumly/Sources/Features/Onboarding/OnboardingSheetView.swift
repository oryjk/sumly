import SwiftUI

/// 高质感暗黑金 3 页新手引导弹窗：100% 使用 GoldTheme 令牌，不打断已有持仓老用户。
struct OnboardingSheetView: View {
    let onCompleteAndRecord: () -> Void
    let onDismiss: () -> Void
    var session: AuthSession?
    @State private var showingLogin = false
    @State private var welcome = true

    @State private var currentIndex = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var steps: [OnboardingStep] { OnboardingStep.allSteps }

    private var currentStep: OnboardingStep {
        steps[min(max(0, currentIndex), steps.count - 1)]
    }

    var body: some View {
        VStack(spacing: 0) {
            if welcome {
                welcomePage
            } else {
                topBar.padding(.horizontal, GoldTheme.gutter)
                TabView(selection: $currentIndex) {
                    ForEach(steps) { step in
                        stepPage(step).tag(step.id)
                    }
                }.tabViewStyle(.page(indexDisplayMode: .never))
                bottomControls.padding(24)
            }
        }
        .background(welcome ? GoldTheme.card : GoldTheme.background)
        .preferredColorScheme(.dark)
        .sensoryFeedback(.selection, trigger: currentIndex)
        .sheet(isPresented: $showingLogin) {
            if let session { AuthenticationSheet(session: session) }
        }
    }

    private var welcomePage: some View {
        VStack(alignment: .leading, spacing: 22) {
            Label(L10n.tr("记金"), systemImage: "square.2.layers.3d.fill").font(.headline)
            Spacer()
            VStack(alignment: .leading, spacing: 4) {
                Text(L10n.tr("记下每一克"))
                Text(L10n.tr("看见每一步"))
            }.font(.system(size: 39, weight: .bold)).minimumScaleFactor(0.7)
            Text(L10n.tr("把黄金行情、买入成本和攒金足迹，收进自己的账本。"))
                .font(.body).lineSpacing(6).foregroundStyle(GoldTheme.textSecondary)
            Spacer()
            Button { welcome = false } label: {
                HStack { Text(L10n.tr("开始体验")); Image(systemName: "arrow.right") }
            }.buttonStyle(GoldPrimaryButtonStyle())
            if let session, session.user == nil {
                Button(L10n.tr("已有账户，去登录")) { showingLogin = true }
                    .frame(maxWidth: .infinity, minHeight: 44).foregroundStyle(GoldTheme.gold)
            }
        }.padding(32).foregroundStyle(GoldTheme.text)
    }
    private var topBar: some View {
        HStack {
            Text(currentStep.badge).font(.footnote.weight(.medium)).foregroundStyle(GoldTheme.gold)

            Spacer(minLength: 8)

            Button {
                onDismiss()
            } label: {
                Text(L10n.tr("跳过"))
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(GoldTheme.textSecondary)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(L10n.tr("跳过新手引导"))
            .accessibilityIdentifier("onboarding.skip")
        }
    }

    // MARK: - 单页内容

    private func stepPage(_ step: OnboardingStep) -> some View {
        GeometryReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Image(systemName: step.kind == .holdings ? "bag" : step.kind == .marketChart ? "chart.xyaxis.line" : "calendar")
                        .font(.largeTitle).foregroundStyle(GoldTheme.gold).accessibilityHidden(true)
                    Text(step.title).font(.largeTitle.weight(.semibold))
                    Text(step.subtitle).lineSpacing(5).foregroundStyle(GoldTheme.textSecondary)
                    Divider()
                    ForEach(step.highlights, id: \.self) { point in
                        Label(point, systemImage: "checkmark").font(.subheadline)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: proxy.size.height, alignment: .leading)
                .padding(.horizontal, 28).foregroundStyle(GoldTheme.text)
            }
        }
    }

    private var bottomControls: some View {
        VStack(spacing: 14) {
            HStack(spacing: 8) {
                ForEach(steps) { step in
                    let isActive = step.id == currentIndex
                    Button {
                        if reduceMotion {
                            currentIndex = step.id
                        } else {
                            withAnimation(.spring(response: 0.32, dampingFraction: 0.82)) {
                                currentIndex = step.id
                            }
                        }
                    } label: {
                        GoldTheme.capsuleShape
                            .fill(isActive ? GoldTheme.gold : GoldTheme.textFaint.opacity(0.55))
                            .frame(width: isActive ? 24 : 7, height: 7)
                            .padding(.vertical, 8)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(L10n.fmt("第 %d 页，共 %d 页", step.id + 1, steps.count))
                    .accessibilityAddTraits(isActive ? .isSelected : [])
                }
            }

            if currentStep.isFinalStep {
                Button {
                    onCompleteAndRecord()
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "plus.circle.fill")
                            .font(.subheadline.weight(.bold))
                        Text(currentStep.primaryButtonTitle)
                    }
                }
                .buttonStyle(GoldPrimaryButtonStyle())
                .accessibilityIdentifier("onboarding.recordFirst")
            } else {
                Button {
                    let next = min(steps.count - 1, currentIndex + 1)
                    if reduceMotion {
                        currentIndex = next
                    } else {
                        withAnimation(.easeInOut(duration: 0.25)) {
                            currentIndex = next
                        }
                    }
                } label: {
                    Text(currentStep.primaryButtonTitle)
                }
                .buttonStyle(GoldPrimaryButtonStyle())
                .accessibilityIdentifier("onboarding.next")
            }

            ZStack {
                if let secondaryTitle = currentStep.secondaryButtonTitle {
                    Button {
                        onDismiss()
                    } label: {
                        Text(secondaryTitle)
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(GoldTheme.textSecondary)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("onboarding.browseFirst")
                } else {
                    Color.clear
                        .frame(height: 44)
                        .accessibilityHidden(true)
                }
            }
        }
    }
}
