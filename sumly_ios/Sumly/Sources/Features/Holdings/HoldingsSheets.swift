import SwiftUI
import SwiftData

struct HoldingsHistorySheet: View {
    let records: [HoldingRecord]
    let hideAmounts: Bool
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 0) {
                    if records.isEmpty { ContentUnavailableView(L10n.tr("暂无赠卖记录"), systemImage: "gift", description: Text(L10n.tr("在持仓卡片上左滑，可记录赠送或卖出。"))) }
                    ForEach(records.sorted { ($0.disposedAt ?? .distantPast) > ($1.disposedAt ?? .distantPast) }) { record in
                        VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text(record.displayName).font(GoldTheme.number)
                            Spacer()
                            Text(record.disposition == "sold" ? L10n.tr("卖出") : L10n.tr("赠送")).foregroundStyle(GoldTheme.gold)
                        }
                            HStack {
                                Text(hideAmounts ? "••••" : (record.disposition == "sold" ? L10n.fmt("%@克 · 实收 %@元", record.grams.moneyText, record.disposalAmount.moneyText) : L10n.fmt("%@克", record.grams.moneyText)))
                                Spacer()
                                if let date = record.disposedAt { Text(HoldingsSelection.dateText(date)) }
                            }.font(.subheadline).foregroundStyle(GoldTheme.textSecondary)
                    }.padding(.vertical, 16)
                    Divider()
                    }
                }.padding(GoldTheme.gutter)
            }.background(GoldTheme.background).navigationTitle(L10n.tr("赠卖记录")).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button(L10n.tr("完成")) { dismiss() } } }
        }.presentationBackground(GoldTheme.background)
    }
}

struct DisposeHoldingSheet: View {
    let record: HoldingRecord
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @State private var kind = "sold"
    @State private var grams = ""
    @State private var amount = ""
    @State private var counterparty = ""
    @State private var date = Date.now
    @State private var error: String?
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Picker(L10n.tr("操作"), selection: $kind) {
                        Text(L10n.tr("卖出")).tag("sold")
                        Text(L10n.tr("赠送")).tag("gift")
                    }.pickerStyle(.segmented)
                    VStack(spacing: 0) {
                        GoldValueRow(title: L10n.tr("当前持仓"), value: L10n.fmt("%@ 克", record.grams.moneyText))
                        Divider()
                        HStack {
                            Text(L10n.tr("本次克数"))
                            TextField("0.00", text: $grams).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                                .font(.title.weight(.semibold))
                            Text("g")
                        }.frame(minHeight: 64)
                        if kind == "sold" {
                            Divider()
                            TextField(L10n.tr("实际收到的总金额（元）"), text: $amount)
                                .keyboardType(.decimalPad).frame(minHeight: 56)
                        }
                    }.padding(.horizontal, 16).goldCard(padding: 0)
                    VStack(spacing: 0) {
                        TextField(kind == "gift" ? L10n.tr("受赠人（可选）") : L10n.tr("买家（可选）"), text: $counterparty)
                            .frame(minHeight: 56)
                        Divider()
                        DatePicker(L10n.tr("日期"), selection: $date, in: record.timestamp...max(Date.now, record.timestamp),
                                   displayedComponents: [.date, .hourAndMinute])
                            .environment(\.locale, AppLanguage.currentLocale).frame(minHeight: 56)
                    }.padding(.horizontal, 16).goldCard(padding: 0)
                    Text(L10n.tr("可以操作部分克数，剩余黄金继续保留在本账本。")).foregroundStyle(GoldTheme.textSecondary)
                    if let error { Text(error).foregroundStyle(GoldTheme.up) }
                }.padding(GoldTheme.gutter).font(.subheadline)
            }
            .goldKeyboardDismissable(showToolbar: false)
            .background(GoldTheme.background)
            .safeAreaInset(edge: .bottom) {
                GoldKeyboardActionBar { Button(L10n.tr("保存")) { save() }.buttonStyle(GoldPrimaryButtonStyle()) }
            }
            .navigationTitle(L10n.tr("赠卖黄金")).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(L10n.tr("取消")) { dismiss() } } }
        }.onAppear { grams = String(record.grams) }
    }
    private func save() {
        guard let quantity = Double(grams), quantity.isFinite, quantity > 0, quantity <= record.grams else { error = L10n.tr("请输入有效克数，且不能超过当前持仓。"); return }
        let proceeds = kind == "gift" ? 0 : Double(amount)
        guard let proceeds, proceeds.isFinite, proceeds >= 0 else { error = L10n.tr("请输入有效的实收金额。"); return }
        do {
            try HoldingDisposal.apply(record: record, grams: quantity, proceeds: proceeds, kind: kind, date: date, context: context, counterparty: counterparty.trimmingCharacters(in: .whitespacesAndNewlines))
            dismiss()
        } catch { context.rollback(); self.error = L10n.tr("未能保存，请检查填写内容后重试。") }
    }
}


struct GoldLedgerSheet: View {
    let books: [String]
    let cloud: HoldingsCloud?
    let membership: MembershipStore?
    let remoteConfig: RemoteAppConfigStore?
    @Environment(\.dismiss) private var dismiss
    @AppStorage("holdings.currentBook") private var book = "默认账本"
    @AppStorage("holdings.books") private var savedBooks = "默认账本"
    @State private var name = ""
    @State private var paywall: PaywallTrigger?

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\n", with: " ")
    }

    var body: some View {
        VStack(spacing: 14) {
            HStack {
                Text(L10n.tr("我的账本")).goldHeader()
                Button(L10n.tr("关闭"), systemImage: "xmark") { dismiss() }
                    .labelStyle(.iconOnly).frame(width: 40, height: 44)
            }
            ScrollView {
                VStack(spacing: 0) {
                    ForEach(books, id: \.self) { item in
                        if item != books.first { Divider() }
                        Button { book = item; dismiss() } label: {
                            HStack {
                                Label(HoldingRecord.localizedBookName(item), systemImage: "book")
                                Spacer()
                                if item == book { Image(systemName: "checkmark").foregroundStyle(GoldTheme.gold) }
                            }.frame(minHeight: 54).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }.padding(.horizontal, 16).background(GoldTheme.calendarCell, in: GoldTheme.cardShape)
            }
            HStack {
                Text(L10n.tr("新建账本")).fixedSize()
                TextField(L10n.tr("账本名称"), text: $name).multilineTextAlignment(.trailing)
            }.frame(minHeight: 48)
            Button(L10n.tr("新建账本")) { createBook() }
                .buttonStyle(GoldPrimaryButtonStyle()).disabled(trimmedName.isEmpty || books.contains(trimmedName))
        }
        .padding(GoldTheme.gutter).foregroundStyle(GoldTheme.text)
        .presentationDetents([.height(370), .large]).presentationDragIndicator(.visible)
        .presentationBackground(GoldTheme.card)
        .sheet(item: $paywall) { trigger in
            if let membership {
                MembershipPaywallSheet(membership: membership, trigger: trigger, autoDismissOnUnlock: true)
            }
        }
    }

    private func createBook() {
        guard !trimmedName.isEmpty, !books.contains(trimmedName) else { return }
        switch MembershipGate.evaluateCreateLedger(
            existingLedgerCount: books.count,
            isMemberActive: membership?.isActive ?? false,
            proFeaturesGateEnabled: membership != nil && (remoteConfig?.proFeaturesGateEnabled ?? true)
        ) {
        case .openPaywall(let trigger): paywall = trigger
        case .allow:
            savedBooks = (books + [trimmedName]).joined(separator: "\n")
            book = trimmedName
            cloud?.refreshLocalStatus()
            dismiss()
        }
    }
}

