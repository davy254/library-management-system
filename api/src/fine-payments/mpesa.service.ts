import 'dotenv/config';
import {
  BadGatewayException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

interface StkPushResponse {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResponseCode: string;
  ResponseDescription: string;
  CustomerMessage: string;
}

interface StkQueryResponse {
  ResultCode?: string | number;
  ResultDesc?: string;
}

export interface StkPushInput {
  phone: string; // 2547XXXXXXXX
  amount: number;
  accountReference: string;
  description: string;
  callbackUrl: string;
}

@Injectable()
export class MpesaService {
  private readonly logger = new Logger(MpesaService.name);
  private token: { value: string; expiresAt: number } | null = null;

  private get baseUrl(): string {
    return process.env.MPESA_ENV === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';
  }

  private env(name: string): string {
    const value = process.env[name];
    if (!value) {
      this.logger.error(`${name} is not set`);
      throw new InternalServerErrorException('Payments are not configured');
    }
    return value;
  }

  private async getAccessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) {
      return this.token.value;
    }

    const credentials = Buffer.from(
      `${this.env('MPESA_CONSUMER_KEY')}:${this.env('MPESA_CONSUMER_SECRET')}`,
    ).toString('base64');

    const res = await fetch(
      `${this.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: `Basic ${credentials}` } },
    );
    if (!res.ok) {
      this.logger.error(`Token request failed: ${res.status} ${await res.text()}`);
      throw new BadGatewayException('Could not reach M-Pesa. Try again later.');
    }

    const data = (await res.json()) as {
      access_token: string;
      expires_in: string;
    };
    this.token = {
      value: data.access_token,
      // Refresh one minute early.
      expiresAt: Date.now() + (Number(data.expires_in) - 60) * 1000,
    };
    return this.token.value;
  }

  /** Timestamp as YYYYMMDDHHmmss in Nairobi time (UTC+3). */
  private timestamp(): string {
    const eat = new Date(Date.now() + 3 * 60 * 60 * 1000);
    return eat.toISOString().replace(/[-T:]/g, '').slice(0, 14);
  }

  private password(timestamp: string): string {
    return Buffer.from(
      `${this.env('MPESA_SHORTCODE')}${this.env('MPESA_PASSKEY')}${timestamp}`,
    ).toString('base64');
  }

  async stkPush(input: StkPushInput): Promise<StkPushResponse> {
    const token = await this.getAccessToken();
    const timestamp = this.timestamp();
    const shortcode = this.env('MPESA_SHORTCODE');

    const res = await fetch(`${this.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: this.password(timestamp),
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: input.amount,
        PartyA: input.phone,
        PartyB: shortcode,
        PhoneNumber: input.phone,
        CallBackURL: input.callbackUrl,
        AccountReference: input.accountReference,
        TransactionDesc: input.description,
      }),
    });

    const body = (await res.json().catch(() => null)) as StkPushResponse | null;
    if (!res.ok || !body || body.ResponseCode !== '0') {
      this.logger.error(`STK push failed: ${res.status} ${JSON.stringify(body)}`);
      throw new BadGatewayException('M-Pesa did not accept the payment request.');
    }
    return body;
  }

  /**
   * Asks Safaricom for the result of one STK push.
   * Returns null while the transaction is still being processed or on any error.
   */
  async stkQuery(
    checkoutRequestId: string,
  ): Promise<{ resultCode: number; resultDesc: string } | null> {
    const token = await this.getAccessToken();
    const timestamp = this.timestamp();

    const res = await fetch(`${this.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        BusinessShortCode: this.env('MPESA_SHORTCODE'),
        Password: this.password(timestamp),
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
    });
    if (!res.ok) return null;

    const body = (await res.json().catch(() => null)) as StkQueryResponse | null;
    if (body?.ResultCode === undefined) return null;

    return {
      resultCode: Number(body.ResultCode),
      resultDesc: body.ResultDesc ?? '',
    };
  }
}