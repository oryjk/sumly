import Foundation
import SwiftUI
import SwiftData
import Testing
import UIKit
@testable import Sumly

struct ProductReviewUpgradesTests {

    // MARK: - HoldingsCSVExporter

    @Test func csvExporterIncludesUTF8BOMChineseHeadersAndDispositionLabels() throws {
        let tz = try #require(TimeZone(secondsFromGMT: 8 * 3600))
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = tz
        let buyDate = try #require(calendar.date(from: DateComponents(year: 2026, month: 3, day: 15, hour: 10, minute: 30)))
        let sellDate = try #require(calendar.date(from: DateComponents(year: 2026, month: 4, day: 2, hour: 16, minute: 5)))

        let rows: [HoldingsCSVRow] = [
            HoldingsCSVRow(
                bookName: "默认账本",
                assetType: "金豆",
                disposition: "holding",
                brand: "周大福",
                holder: "自己",
                grams: 5.5,
                purityPercent: 99.99,
                unitPriceCNY: 620.5,
                laborFeeCNY: 30,
                extraFeeCNY: 0,
                totalCostCNY: 3442.75,
                purchaseDate: buyDate,
                channel: "门店",
                recoveryDeductionCNY: 10,
                recoveryDiscountPercent: 0,
                recoveryFixedFeeCNY: 0,
                disposedAt: nil,
                disposalAmountCNY: 0,
                note: "第一颗金豆"
            ),
            HoldingsCSVRow(
                bookName: "家庭账本",
                assetType: "金条",
                disposition: "sold",
                brand: "工商银行",
                holder: "父母",
                grams: 20,
                purityPercent: 99.99,
                unitPriceCNY: 600,
                laborFeeCNY: 0,
                extraFeeCNY: 15,
                totalCostCNY: 12015,
                purchaseDate: buyDate,
                channel: "银行",
                recoveryDeductionCNY: 4,
                recoveryDiscountPercent: 0,
                recoveryFixedFeeCNY: 0,
                disposedAt: sellDate,
                disposalAmountCNY: 13200,
                note: "逢高卖出"
            ),
            HoldingsCSVRow(
                bookName: "礼物",
                assetType: "金饰",
                disposition: "gift",
                brand: "老凤祥",
                holder: "伴侣",
                grams: 3.1234,
                purityPercent: 99.9,
                unitPriceCNY: 650,
                laborFeeCNY: 200,
                extraFeeCNY: 0,
                totalCostCNY: 2230.21,
                purchaseDate: buyDate,
                channel: "专柜",
                recoveryDeductionCNY: 15,
                recoveryDiscountPercent: 1,
                recoveryFixedFeeCNY: 20,
                disposedAt: sellDate,
                disposalAmountCNY: 0,
                note: "纪念日"
            )
        ]

        let csv = HoldingsCSVExporter.exportCSV(rows: rows, timeZone: tz)
        #expect(csv.hasPrefix(HoldingsCSVExporter.utf8BOM))
        #expect(csv.hasSuffix("\r\n"))

        let data = HoldingsCSVExporter.exportData(rows: rows, timeZone: tz)
        #expect(data.starts(with: [0xEF, 0xBB, 0xBF]))

        let body = String(csv.dropFirst())
        let lines = body.components(separatedBy: "\r\n").filter { !$0.isEmpty }
        #expect(lines.count == 4)
        #expect(lines[0] == HoldingsCSVExporter.headers.joined(separator: ","))
        #expect(lines[0].contains("账本,形态,状态,品牌,保管人,克重(g),纯度(%),购入单价(元/克)"))
        #expect(lines[1].contains(",持有中,"))
        #expect(lines[1].contains("2026-03-15 10:30"))
        #expect(lines[2].contains(",已卖出,"))
        #expect(lines[2].contains("2026-04-02 16:05,13200"))
        #expect(lines[3].contains(",已赠出,"))
        #expect(lines[3].contains("3.1234"))
    }

    @Test func csvExporterEscapesRFC4180AndGuardsFormulaInjection() {
        #expect(HoldingsCSVExporter.escapeField("普通文本") == "普通文本")
        #expect(HoldingsCSVExporter.escapeField("a,b") == "\"a,b\"")
        #expect(HoldingsCSVExporter.escapeField("say \"gold\"") == "\"say \"\"gold\"\"\"")
        #expect(HoldingsCSVExporter.escapeField("line1\nline2") == "\"line1\nline2\"")
        #expect(HoldingsCSVExporter.escapeField("line1\r\nline2") == "\"line1\r\nline2\"")

        // Formula injection prefixes are neutralized with leading apostrophe
        #expect(HoldingsCSVExporter.escapeField("=SUM(A1:A2)") == "'=SUM(A1:A2)")
        #expect(HoldingsCSVExporter.escapeField("+cmd|' /C calc'!A0") == "'+cmd|' /C calc'!A0")
        #expect(HoldingsCSVExporter.escapeField("-2+3") == "'-2+3")
        #expect(HoldingsCSVExporter.escapeField("@IMPORT(\"x\")") == "\"'@IMPORT(\"\"x\"\")\"")

        // Pure negative/positive numeric values remain untouched
        #expect(HoldingsCSVExporter.escapeField("-12.5") == "-12.5")
        #expect(HoldingsCSVExporter.escapeField("+100") == "+100")
    }

    @Test func csvExporterFormatsSuggestedFilename() throws {
        let tz = try #require(TimeZone(secondsFromGMT: 8 * 3600))
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = tz
        let date = try #require(calendar.date(from: DateComponents(year: 2026, month: 12, day: 4, hour: 9, minute: 0)))
        #expect(HoldingsCSVExporter.suggestedFilename(now: date, timeZone: tz) == "sumly-holdings-20261204.csv")
    }

    @Test func csvExporterUsesPOSIXDecimalFormattingAcrossNonEnglishLocales() throws {
        // Explicit en_US_POSIX locale guarantees dot decimal and no grouping separators regardless of device/app locale.
        for lang in [AppLanguage.es, .fr, .pt, .en, .ja, .zhHans] {
            AppLanguage.$taskOverrideForTesting.withValue(lang) {
                #expect(HoldingsCSVExporter.formatNumber(5.5, maxFractionDigits: 4) == "5.5")
                #expect(HoldingsCSVExporter.formatNumber(12345.67, maxFractionDigits: 2) == "12345.67")
                #expect(HoldingsCSVExporter.formatNumber(99.99, maxFractionDigits: 2) == "99.99")
                #expect(HoldingsCSVExporter.formatNumber(-1e-12, maxFractionDigits: 2) == "0")
                #expect(HoldingsCSVExporter.formatNumber(.nan, maxFractionDigits: 2) == "0")
            }
        }

        let row = HoldingsCSVRow(
            bookName: "默认账本",
            assetType: "金条",
            disposition: "holding",
            brand: "ICBC",
            holder: "Me",
            grams: 1234.5678,
            purityPercent: 99.99,
            unitPriceCNY: 625.75,
            laborFeeCNY: 12.5,
            extraFeeCNY: 0,
            totalCostCNY: 772543.25,
            purchaseDate: Date(timeIntervalSince1970: 1_760_000_000),
            channel: "Bank",
            recoveryDeductionCNY: 4.5,
            recoveryDiscountPercent: 0.5,
            recoveryFixedFeeCNY: 10.25,
            disposedAt: nil,
            disposalAmountCNY: 0,
            note: "plain"
        )
        let csv = HoldingsCSVExporter.exportCSV(rows: [row], timeZone: TimeZone(secondsFromGMT: 0)!)
        let lines = String(csv.dropFirst()).components(separatedBy: "\r\n").filter { !$0.isEmpty }
        #expect(lines.count == 2)
        // Strictly 19 columns — a locale comma decimal would break column count.
        #expect(lines[0].split(separator: ",", omittingEmptySubsequences: false).count == 19)
        #expect(lines[1].split(separator: ",", omittingEmptySubsequences: false).count == 19)
        #expect(lines[1].contains(",1234.5678,99.99,625.75,12.5,0,772543.25,"))
    }

    // MARK: - HoldingReceiptRenderer

    @MainActor
    @Test func holdingReceiptRendererRendersDistinctImagesForMaskedAndUnmaskedAmounts() throws {
        let snapshot = HoldingReceiptSnapshot(
            assetType: .bar,
            addedGrams: 10,
            unitPrice: 635.5,
            totalCost: 6355.0,
            timestamp: Date(timeIntervalSince1970: 1_760_000_000),
            purchaseSequence: 3,
            previousBookGrams: 25,
            bookName: "默认账本"
        )

        let unmasked = try #require(
            HoldingReceiptRenderer.renderShareImage(snapshot: snapshot, maskSensitiveAmounts: false, showWatermark: true, width: 340, scale: 2.0)
        )
        let masked = try #require(
            HoldingReceiptRenderer.renderShareImage(snapshot: snapshot, maskSensitiveAmounts: true, showWatermark: true, width: 340, scale: 2.0)
        )
        let noWatermark = try #require(
            HoldingReceiptRenderer.renderShareImage(snapshot: snapshot, maskSensitiveAmounts: false, showWatermark: false, width: 340, scale: 2.0)
        )

        #expect(!unmasked.pngData.isEmpty)
        #expect(!masked.pngData.isEmpty)
        #expect(!noWatermark.pngData.isEmpty)
        #expect(unmasked.pngData != masked.pngData)
        #expect(unmasked.pngData != noWatermark.pngData)

        let unmaskedUIImage = try #require(UIImage(data: unmasked.pngData))
        let maskedUIImage = try #require(UIImage(data: masked.pngData))
        #expect(unmaskedUIImage.size.width > 0)
        #expect(unmaskedUIImage.size.height > 0)
        #expect(maskedUIImage.size.width > 0)
        #expect(maskedUIImage.size.height > 0)
    }

    // MARK: - ProductEventTracker

    @Test func productEventNameWhitelistMatchesBackendContract() {
        let rawValues = Set(ProductEventName.allCases.map(\.rawValue))
        #expect(rawValues == [
            "app_open",
            "holding_created",
            "calculator_opened",
            "calculator_saved_to_holding",
            "alert_enabled",
            "share_card_tapped",
            "paywall_impression",
            "paywall_plan_select",
            "paywall_purchase_start",
            "paywall_purchase_success",
            "paywall_dismiss"
        ])
        #expect(ProductEventName.allCases.count == 11)
    }

    // MARK: - AppReviewPrompter

    @Test func appReviewPrompterEnforcesMilestones90DayCooldownAndOncePerVersion() throws {
        let suiteName = "com.oryjk.sumly.tests.review.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let day0 = Date(timeIntervalSince1970: 1_795_000_000)

        // 第 1 笔和第 3 笔持仓不触发，仅第 2 笔持仓触发
        #expect(!AppReviewPrompter.shouldPrompt(trigger: .secondHoldingAdded(totalHoldingCount: 1), lastPromptedDate: nil, lastPromptedVersion: nil, currentVersion: "1.0.9", now: day0))
        #expect(AppReviewPrompter.shouldPrompt(trigger: .secondHoldingAdded(totalHoldingCount: 2), lastPromptedDate: nil, lastPromptedVersion: nil, currentVersion: "1.0.9", now: day0))
        #expect(!AppReviewPrompter.shouldPrompt(trigger: .secondHoldingAdded(totalHoldingCount: 3), lastPromptedDate: nil, lastPromptedVersion: nil, currentVersion: "1.0.9", now: day0))

        // 首次导出战报海报触发，第 2 次不触发
        #expect(AppReviewPrompter.shouldPrompt(trigger: .firstPosterExported(exportedCount: 1), lastPromptedDate: nil, lastPromptedVersion: nil, currentVersion: "1.0.9", now: day0))
        #expect(!AppReviewPrompter.shouldPrompt(trigger: .firstPosterExported(exportedCount: 2), lastPromptedDate: nil, lastPromptedVersion: nil, currentVersion: "1.0.9", now: day0))

        // 持久化触发一次（1.0.9 第 2 笔持仓）
        #expect(AppReviewPrompter.evaluateAndRecordIfEligible(trigger: .secondHoldingAdded(totalHoldingCount: 2), defaults: defaults, currentVersion: "1.0.9", now: day0))

        // 同一主版本号即使满 120 天也不再重复触发
        let day120 = day0.addingTimeInterval(120 * 86_400)
        #expect(!AppReviewPrompter.evaluateAndRecordIfEligible(trigger: .firstPosterExported(exportedCount: 1), defaults: defaults, currentVersion: "1.0.9", now: day120))

        // 升级到新主版本 1.1.0，但仅过 89 天 -> 受 90 天冷却拦截
        let day89 = day0.addingTimeInterval(89 * 86_400)
        #expect(!AppReviewPrompter.evaluateAndRecordIfEligible(trigger: .firstPosterExported(exportedCount: 1), defaults: defaults, currentVersion: "1.1.0", now: day89))

        // 升级到 1.1.0 且满 90 天 -> 首次海报导出允许触发，第 2 次导出不再触发
        let day90 = day0.addingTimeInterval(90 * 86_400)
        #expect(AppReviewPrompter.recordPosterExportAndEvaluate(defaults: defaults, currentVersion: "1.1.0", now: day90))
        #expect(!AppReviewPrompter.recordPosterExportAndEvaluate(defaults: defaults, currentVersion: "1.2.0", now: day90.addingTimeInterval(100 * 86_400)))
    }

    @Test func productEventTrackerPersistsStableInstallIDAndBuildsValidJSONRequest() async throws {
        let suiteName = "com.oryjk.sumly.tests.analytics.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let baseURL = try #require(URL(string: "https://example.test/api/v1"))
        let trackerA = ProductEventTracker(
            baseURL: baseURL,
            defaultsSuiteName: suiteName,
            appVersionProvider: { "1.0.7" },
            languageProvider: { "zh-Hans" },
            isTestEnvironment: { false },
            sender: { _ in (Data(), HTTPURLResponse(url: baseURL, statusCode: 200, httpVersion: nil, headerFields: nil)!) }
        )

        let id1 = await trackerA.installID()
        let id2 = await trackerA.installID()
        #expect(id1 == id2)
        #expect(UUID(uuidString: id1) != nil)
        #expect(defaults.string(forKey: ProductEventTracker.installIDStorageKey) == id1)

        // Fresh tracker reading the same UserDefaults suite must reuse the same install UUID
        let trackerB = ProductEventTracker(
            baseURL: baseURL,
            defaultsSuiteName: suiteName,
            appVersionProvider: { "1.0.7" },
            languageProvider: { "en" },
            isTestEnvironment: { false }
        )
        #expect(await trackerB.installID() == id1)

        let request = try await trackerA.makeRequest(
            event: .holdingCreated,
            props: [
                "is_first": "true",
                "advanced_expanded": "false",
                "Bad-Key!": "should_drop"
            ]
        )
        #expect(request.httpMethod == "POST")
        #expect(request.url?.absoluteString == "https://example.test/api/v1/app/events")
        #expect(request.timeoutInterval == 5)
        #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/json")

        let body = try #require(request.httpBody)
        let jsonObject = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(jsonObject["install_id"] as? String == id1)
        #expect(jsonObject["event"] as? String == "holding_created")
        #expect(jsonObject["platform"] as? String == "ios")
        #expect(jsonObject["app_version"] as? String == "1.0.7")
        #expect(jsonObject["language"] as? String == "zh-Hans")

        let props = try #require(jsonObject["props"] as? [String: String])
        #expect(props == ["advanced_expanded": "false", "is_first": "true"])

        let decoded = try JSONDecoder().decode(ProductEventPayload.self, from: body)
        #expect(decoded.installID == id1)
        #expect(decoded.event == .holdingCreated)
        #expect(decoded.platform == "ios")
        #expect(decoded.appVersion == "1.0.7")
        #expect(decoded.language == "zh-Hans")
        #expect(decoded.props == ["advanced_expanded": "false", "is_first": "true"])
    }

    @Test func productEventTrackerThrottlesAppOpenPerDaySkipsUnitTestsAndIgnoresNetworkErrors() async throws {
        let suiteName = "com.oryjk.sumly.tests.analytics.throttle.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        actor RequestRecorder {
            var requests: [URLRequest] = []
            var failNext = false
            func record(_ req: URLRequest) throws {
                requests.append(req)
                if failNext {
                    failNext = false
                    throw URLError(.notConnectedToInternet)
                }
            }
            func setFailNext(_ value: Bool) { failNext = value }
            func count() -> Int { requests.count }
        }

        let baseURL = try #require(URL(string: "https://example.test/api/v1"))
        let recorder = RequestRecorder()
        let fixedDay = Date(timeIntervalSince1970: 1_765_000_000)

        let tracker = ProductEventTracker(
            baseURL: baseURL,
            defaultsSuiteName: suiteName,
            appVersionProvider: { "1.0.7" },
            languageProvider: { "zh-Hans" },
            nowProvider: { fixedDay },
            isTestEnvironment: { false },
            sender: { request in
                try await recorder.record(request)
                return (Data(), HTTPURLResponse(url: baseURL, statusCode: 200, httpVersion: nil, headerFields: nil)!)
            }
        )

        // App open fires once per day even if invoked multiple times
        await tracker.trackAppOpenIfNeeded()
        await tracker.trackAppOpenIfNeeded()
        #expect(await recorder.count() == 1)

        // Network errors are swallowed silently
        await recorder.setFailNext(true)
        await tracker.track(.shareCardTapped, props: ["source": "receipt", "masked": "true"])
        #expect(await recorder.count() == 2)

        // Default XCTest environment skips sending completely
        let testEnvRecorder = RequestRecorder()
        let testEnvTracker = ProductEventTracker(
            baseURL: baseURL,
            defaultsSuiteName: suiteName,
            sender: { request in
                try await testEnvRecorder.record(request)
                return (Data(), HTTPURLResponse(url: baseURL, statusCode: 200, httpVersion: nil, headerFields: nil)!)
            }
        )
        await testEnvTracker.track(.calculatorOpened)
        await testEnvTracker.trackAppOpenIfNeeded()
        #expect(await testEnvRecorder.count() == 0)
    }

    // MARK: - Visual Render Artifacts for Verifier QA

    private struct RenderOnlyAuthService: AuthServicing {
        func execute(_ request: AuthRequest) async throws -> Data {
            throw AuthError.unavailable
        }
    }

    @MainActor
    private final class RenderOnlyCredentialStore: CredentialStoring {
        func load() throws -> StoredSession? { nil }
        func save(_ session: StoredSession) throws {}
        func clear() throws {}
    }

    @MainActor
    private func findScrollView(in view: UIView) -> UIScrollView? {
        if let scrollView = view as? UIScrollView { return scrollView }
        for subview in view.subviews {
            if let found = findScrollView(in: subview) { return found }
        }
        return nil
    }

    @MainActor
    private func captureWindowView<Content: View>(
        _ content: Content,
        name: String,
        scrollToBottom: Bool = false
    ) async throws {
        let scene = try #require(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let previousKeyWindow = scene.windows.first { $0.isKeyWindow }
        let window = UIWindow(windowScene: scene)
        let controller = UIHostingController(
            rootView: content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(GoldTheme.background)
                .preferredColorScheme(.dark)
                .tint(GoldTheme.gold)
        )
        window.rootViewController = controller
        window.overrideUserInterfaceStyle = .dark
        window.makeKeyAndVisible()
        defer {
            window.isHidden = true
            window.rootViewController = nil
            previousKeyWindow?.makeKey()
        }

        try await Task.sleep(for: .milliseconds(450))
        controller.view.setNeedsLayout()
        controller.view.layoutIfNeeded()

        if scrollToBottom, let scrollView = findScrollView(in: controller.view) {
            let maxOffsetY = max(
                -scrollView.adjustedContentInset.top,
                scrollView.contentSize.height - scrollView.bounds.height + scrollView.adjustedContentInset.bottom
            )
            scrollView.setContentOffset(CGPoint(x: 0, y: maxOffsetY), animated: false)
            scrollView.layoutIfNeeded()
            try await Task.sleep(for: .milliseconds(200))
        }

        let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in
            window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
        }
        #expect(image.size.width > 300)
        #expect(image.size.height > 600)
        let data = try #require(image.pngData())
        #expect(data.count > 10_000)

        let sandboxDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("sumly-product-review", isDirectory: true)
        try FileManager.default.createDirectory(at: sandboxDir, withIntermediateDirectories: true)
        let sandboxFile = sandboxDir.appendingPathComponent("\(name).png")
        try data.write(to: sandboxFile, options: .atomic)
        print("PRODUCT_REVIEW_RENDER_ARTIFACT: \(sandboxFile.path)")

        let hostTmpDir = URL(fileURLWithPath: "/tmp/sumly-product-review", isDirectory: true)
        if (try? FileManager.default.createDirectory(at: hostTmpDir, withIntermediateDirectories: true)) != nil {
            let hostFile = hostTmpDir.appendingPathComponent("\(name).png")
            try? data.write(to: hostFile, options: .atomic)
        }
    }

    @MainActor
    @Test func renderProductReviewUpgradesForVisualVerification() async throws {
        // 1. AccountSettingsView with seeded holdings + onOpenChanlun so active CSV Export & Labs -> Chanlun render
        let session = AuthSession(service: RenderOnlyAuthService(), store: RenderOnlyCredentialStore())
        let guestContainer = try ModelContainer(
            for: HoldingRecord.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        guestContainer.mainContext.insert(HoldingRecord(grams: 10, unitPriceCNY: 615, timestamp: .now))
        guestContainer.mainContext.insert(HoldingRecord(grams: 5, unitPriceCNY: 632, timestamp: .now.addingTimeInterval(-86400)))
        try guestContainer.mainContext.save()

        let cloud = try HoldingsCloud(
            session: session,
            guestContainer: guestContainer,
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("settings-render-\(UUID().uuidString)")
        )

        try await captureWindowView(
            NavigationStack {
                AccountSettingsView(
                    session: session,
                    cloud: cloud,
                    onOpenChanlun: {}
                )
            },
            name: "settings-active-csv-and-labs",
            scrollToBottom: true
        )

        // 2. HomeView scrolled to bottom with seeded holdings (market-only cards; no bottom holdings card)
        let quoteStore = LiveGoldQuoteStore()
        quoteStore.ingest(
            GoldQuote(
                symbol: "AU9999",
                price: 788.52,
                open: 796.42,
                high: 798.10,
                low: 785.20,
                prevClose: 796.42,
                usdCNY: 7.25,
                cnyPerGram: 788.52,
                asOf: .now
            ),
            for: .domestic
        )
        try await captureWindowView(
            HomeView(
                marketBasis: .constant(.domestic),
                quoteStore: quoteStore,
                isActive: false
            )
            .modelContainer(guestContainer),
            name: "home-bottom-with-holdings",
            scrollToBottom: true
        )

        // 3. HoldingReceiptSheet with compact bottom privacy toggle above ShareLink
        let receiptSnapshot = HoldingReceiptSnapshot(
            assetType: .bar,
            addedGrams: 10,
            unitPrice: 635.5,
            totalCost: 6355.0,
            timestamp: Date(timeIntervalSince1970: 1_760_000_000),
            purchaseSequence: 3,
            previousBookGrams: 25,
            bookName: "默认账本"
        )
        try await captureWindowView(
            HoldingReceiptSheet(snapshot: receiptSnapshot, onDone: {}),
            name: "receipt-sheet-fixed"
        )
    }
}
