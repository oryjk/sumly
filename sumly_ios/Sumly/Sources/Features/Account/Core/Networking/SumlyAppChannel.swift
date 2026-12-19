import Foundation

/// Identifies the non-personal app build distribution channel sent via `X-App-Channel`.
enum SumlyAppChannel: String, Sendable, Equatable {
    case debug
    case testflight
    case appstore

    static let headerName = "X-App-Channel"

    static var current: SumlyAppChannel {
        #if DEBUG
        let isDebugBuild = true
        #else
        let isDebugBuild = false
        #endif
        return detect(
            isDebugBuild: isDebugBuild,
            receiptLastPathComponent: Bundle.main.appStoreReceiptURL?.lastPathComponent
        )
    }

    static func detect(isDebugBuild: Bool, receiptLastPathComponent: String?) -> SumlyAppChannel {
        if isDebugBuild { return .debug }
        if receiptLastPathComponent == "sandboxReceipt" { return .testflight }
        return .appstore
    }

    func apply(to request: inout URLRequest) {
        if request.value(forHTTPHeaderField: Self.headerName) == nil {
            request.setValue(rawValue, forHTTPHeaderField: Self.headerName)
        }
    }
}
