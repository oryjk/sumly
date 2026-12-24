import { request } from "../utils/request";
import { ApiRequestError } from "../utils/apiError";
import { getToken } from "../utils/authStorage";
import { decodeHoldings } from "../utils/holdingWire";
export function fetchHoldings() { return { request, ApiRequestError, getToken, decodeHoldings }; }
