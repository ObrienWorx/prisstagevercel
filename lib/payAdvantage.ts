import crypto from 'crypto';

const IS_SANDBOX = process.env.PAYADVANTAGE_MODE !== 'live';
export const PA_BASE_PUBLIC = IS_SANDBOX
  ? 'https://api.test.payadvantage.com.au/v3'
  : 'https://api.payadvantage.com.au/v3';

const BASE = PA_BASE_PUBLIC;

// Token cache — tokens expire in 30 min; refresh 2 min early
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

export async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;

  const res = await fetch(`${BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      grant_type: 'password',
      username: process.env.PAYADVANTAGE_USERNAME,
      password: process.env.PAYADVANTAGE_PASSWORD,
    }),
  });

  if (!res.ok) throw new Error(`Pay Advantage auth failed: ${res.status}`);
  const data = await res.json();
  cachedToken = data.access_token as string;
  tokenExpiresAt = Date.now() + (data.expires_in - 120) * 1000;
  return cachedToken!;
}

async function api(method: string, path: string, body?: unknown) {
  const token = await getToken();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return res;
}

/** Generates a compact random ExternalID ≤ 50 chars. */
export function paExternalId(): string {
  return crypto.randomBytes(20).toString('hex').toUpperCase(); // 40 chars
}

/**
 * Finds or creates a Pay Advantage customer for the given subscriber.
 * Uses ExternalID = subscriberId to identify. Returns the PA-assigned customer Code.
 */
export async function ensureCustomer(subscriberId: string, name: string, email: string): Promise<string> {
  // Search for existing customer by our ExternalID
  const searchRes = await api('GET', `/customers?externalid=${encodeURIComponent(subscriberId)}&per_page=1`);
  if (searchRes.ok) {
    const searchData = await searchRes.json();
    const existing = searchData.Records?.[0];
    if (existing?.Code) return existing.Code as string;
  }

  // Create new customer — PA assigns the Code
  const parts = (name || 'Subscriber').trim().split(/\s+/);
  const firstName = parts[0];
  const lastName = parts.slice(1).join(' ') || parts[0];

  const res = await api('POST', '/customers', {
    FirstName: firstName,
    LastName: lastName,
    Name: name || 'Subscriber',
    Email: email,
    ExternalID: subscriberId,
    IsConsumer: true,
    SendDirectDebitErrorEmails: false,
    SendPaymentReceiptEmails: false,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to create Pay Advantage customer (${res.status}): ${body}`);
  }

  const customer = await res.json();
  if (!customer.Code) throw new Error('Pay Advantage did not return a customer Code');
  return customer.Code as string;
}

export interface CreateIframeOptions {
  customerCode: string;
  amount: number;
  description: string;
  externalId: string;
}

export async function createIframeUrl(opts: CreateIframeOptions): Promise<string> {
  const res = await api('POST', '/payment_iframes', {
    Customer: { Code: opts.customerCode },
    Amount: opts.amount,
    Description: opts.description,
    ExternalID: opts.externalId,
    PaymentOptions: ['creditcard'],
    IsCustomerFacing: true,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to create Pay Advantage iframe: ${err}`);
  }

  const data = await res.json();
  const url = data.IFrameUrl ?? data.Url ?? data.url ?? data.iframeUrl;
  if (!url) throw new Error('Pay Advantage did not return an iframe URL');
  return url as string;
}

export interface PaChargeDetail {
  Code?: string;
  ChargeStatus?: string;
  ExternalID?: string;
  Payment?: {
    Amount?: number;
    AmountIncFees?: number;
    FailReason?: string;
  };
  CustomerPaymentAccount?: { Code?: string };
}

/**
 * Verify a charge via GET /credit_cards/{cardCode}/charges (list for that saved card),
 * then find the entry matching chargeCode.
 */
export async function verifyCharge(chargeCode: string, cardCode: string): Promise<PaChargeDetail> {
  const res = await api('GET', `/credit_cards/${encodeURIComponent(cardCode)}/charges`);
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Pay Advantage charge lookup failed (${res.status}): ${err}`);
  }
  const data = await res.json();
  const records: PaChargeDetail[] = data.Records ?? [];
  const charge = records.find((r: any) => (r.Code ?? r.code) === chargeCode);
  if (!charge) throw new Error(`Charge ${chargeCode} not found for card ${cardCode}`);
  return charge;
}
