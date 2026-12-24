/**
 * 持仓云同步接口。
 *
 * GET/PUT 走原始文本响应：revision 是 int64，超过 2^53 的值无法用
 * JS number 精确表示，先 JSON.parse 会静默舍入导致 CAS 失效。
 */
import { requestRawText } from "@/utils/request";
import { decodeHoldingSnapshot, encodeHoldingPut, type HoldingSnapshot } from "@/utils/holdingWire";
import type { HoldingDocument } from "@/types/holdings";

/** 拉取云端快照。 */
export async function getHoldings(token?: string): Promise<HoldingSnapshot> {
  const raw = await requestRawText({ url: "/holdings", method: "GET", auth: true, token });
  return decodeHoldingSnapshot(raw);
}

/**
 * 以指定 revision 提交文档。
 * 成功返回新的快照；revision 不匹配时服务端返回 409，由调用方重取并合并。
 */
export async function putHoldings(
  expectedRevision: string,
  document: HoldingDocument,
  token?: string,
): Promise<HoldingSnapshot> {
  const body = encodeHoldingPut(expectedRevision, document);
  const raw = await requestRawText({
    url: "/holdings",
    method: "PUT",
    data: body,
    auth: true,
    token,
  });
  return decodeHoldingSnapshot(raw);
}
