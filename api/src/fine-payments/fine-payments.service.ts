import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BorrowStatus, FinePaymentStatus , Prisma} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MpesaService } from './mpesa.service';

const PUSH_TIMEOUT_MS = 2 * 60 * 1000; // a pending attempt blocks a new one for 2 minutes
const QUERY_AFTER_MS = 20 * 1000; // ask Safaricom directly if no callback after 20 seconds
const AMOUNT_MISMATCH = 'Amount mismatch'; // start of the resultDesc of a payment rejected for its amount

interface CallbackItem {
  Name: string;
  Value?: string | number;
}

interface StkCallbackBody {
  Body?: {
    stkCallback?: {
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      ResultCode?: number;
      ResultDesc?: string;
      CallbackMetadata?: { Item?: CallbackItem[] };
    };
  };
}

/** 07.., 01.., +254.. and 254.. all become 254XXXXXXXXX. */
function toMsisdn(raw: string): string {
  const digits = raw.replace(/[\s+]/g, '');
  return digits.startsWith('0') ? `254${digits.slice(1)}` : digits;
}

interface FindPaymentsParams {
  status?: FinePaymentStatus;
  page: number;
  limit: number;
}

/** 254712345678 becomes 2547***678, so librarians never see full numbers. */
function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`;
}

@Injectable()
export class FinePaymentsService {
  private readonly logger = new Logger(FinePaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mpesa: MpesaService,
  ) {}

  async start(userId: number, borrowRequestId: number, phone: string) {
    const request = await this.prisma.borrowRequest.findFirst({
      where: { id: borrowRequestId, userId },
    });
    if (!request) {
      throw new NotFoundException(`Borrow request ${borrowRequestId} not found`);
    }
    if (request.status !== BorrowStatus.RETURNED || request.fineAmount <= 0) {
      throw new ConflictException('There is no fine to pay on this request');
    }
    if (request.finePaidAt) {
      throw new ConflictException('This fine has already been paid');
    }

    const inProgress = await this.prisma.finePayment.findFirst({
      where: {
        borrowRequestId,
        status: FinePaymentStatus.PENDING,
        createdAt: { gt: new Date(Date.now() - PUSH_TIMEOUT_MS) },
      },
    });
    if (inProgress) {
      throw new ConflictException(
        'A payment is already in progress. Check your phone, or wait a minute and try again.',
      );
    }

    // The amount comes from the database, never from the browser.
    const payment = await this.prisma.finePayment.create({
      data: {
        borrowRequestId,
        userId,
        amount: request.fineAmount,
        phone: toMsisdn(phone),
      },
    });

    try {
      const push = await this.mpesa.stkPush({
        phone: payment.phone,
        amount: payment.amount,
        accountReference: `FINE${payment.id}`,
        description: 'Library fine',
        callbackUrl: `${process.env.MPESA_CALLBACK_BASE_URL}/fine-payments/callback/${process.env.MPESA_CALLBACK_SECRET}`,
      });

      await this.prisma.finePayment.update({
        where: { id: payment.id },
        data: {
          checkoutRequestId: push.CheckoutRequestID,
          merchantRequestId: push.MerchantRequestID,
        },
      });

      return {
        id: payment.id,
        status: payment.status,
        message: push.CustomerMessage,
      };
    } catch (error) {
      await this.prisma.finePayment.update({
        where: { id: payment.id },
        data: {
          status: FinePaymentStatus.FAILED,
          resultDesc: 'Could not start the payment',
          completedAt: new Date(),
        },
      });
      throw error;
    }
  }

  async getStatus(userId: number, id: number) {
    let payment = await this.prisma.finePayment.findFirst({
      where: { id, userId },
    });
    if (!payment) {
      throw new NotFoundException(`Payment ${id} not found`);
    }

    // The callback can be slow or lost, so ask Safaricom directly as a backup.
    if (
      payment.status === FinePaymentStatus.PENDING &&
      payment.checkoutRequestId &&
      Date.now() - payment.createdAt.getTime() > QUERY_AFTER_MS
    ) {
      const result = await this.mpesa.stkQuery(payment.checkoutRequestId);
      if (result) {
        await this.applyResult(
          payment.checkoutRequestId,
          result.resultCode,
          result.resultDesc,
        );
        payment = await this.prisma.finePayment.findUniqueOrThrow({
          where: { id },
        });
      }
    }

    return {
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      resultDesc: payment.resultDesc,
    };
  }


    async findAll({ status, page, limit }: FindPaymentsParams) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.FinePaymentWhereInput = status ? { status } : {};

    const [rows, total, collected] = await this.prisma.$transaction([
      this.prisma.finePayment.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, email: true } },
          borrowRequest: {
            select: {
              id: true,
              book: { select: { id: true, title: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.finePayment.count({ where }),
      this.prisma.finePayment.aggregate({
        where: { status: FinePaymentStatus.SUCCESS },
        _sum: { amount: true },
      }),
    ]);

    return {
      data: rows.map((p) => ({
        id: p.id,
        status: p.status,
        amount: p.amount,
        phoneMasked: maskPhone(p.phone),
        mpesaReceipt: p.mpesaReceipt,
        resultDesc: p.resultDesc,
        createdAt: p.createdAt,
        completedAt: p.completedAt,
        borrowRequestId: p.borrowRequestId,
        user: p.user,
        book: p.borrowRequest.book,
      })),
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
        collected: collected._sum.amount ?? 0,
      },
    };
  }

  async handleCallback(body: StkCallbackBody) {
    const callback = body?.Body?.stkCallback;
    if (!callback?.CheckoutRequestID) {
      this.logger.warn('Callback without a CheckoutRequestID was ignored');
      return;
    }

    const items = callback.CallbackMetadata?.Item ?? [];
    const find = (name: string) => items.find((i) => i.Name === name)?.Value;
    // Safaricom can leave Amount out. Missing is not the same as zero or wrong.
    const rawAmount = find('Amount');

    await this.applyResult(
      callback.CheckoutRequestID,
      Number(callback.ResultCode),
      callback.ResultDesc ?? '',
      {
        receipt: find('MpesaReceiptNumber')?.toString(),
        amount: rawAmount === undefined ? undefined : Number(rawAmount),
      },
    );
  }

  /** Used by the callback and by the status check. Safe to run twice for the same payment. */
  private async applyResult(
    checkoutRequestId: string,
    resultCode: number,
    resultDesc: string,
    paid?: { receipt?: string; amount?: number },
  ) {
    const payment = await this.prisma.finePayment.findUnique({
      where: { checkoutRequestId },
    });
    if (!payment) {
      return; // unknown ID
    }

    // A success can arrive after the payment was marked FAILED (for example, a slow
    // callback after a status check gave up). The money was taken, so record it, unless
    // the payment was rejected for a wrong amount.
    const isLateSuccess =
      payment.status === FinePaymentStatus.FAILED &&
      resultCode === 0 &&
      Boolean(paid?.receipt) &&
      !payment.resultDesc?.startsWith(AMOUNT_MISMATCH);

    if (payment.status !== FinePaymentStatus.PENDING && !isLateSuccess) {
      return; // already handled
    }
    if (isLateSuccess) {
      this.logger.warn(`Late success for payment ${payment.id}, receipt ${paid?.receipt}`);
    }

    const now = new Date();

    if (resultCode !== 0) {
      await this.prisma.finePayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: {
          status: FinePaymentStatus.FAILED,
          resultCode,
          resultDesc,
          completedAt: now,
        },
      });
      return;
    }

    if (paid?.amount !== undefined && paid.amount !== payment.amount) {
      this.logger.error(
        `Amount mismatch on payment ${payment.id}: expected ${payment.amount}, got ${paid.amount}`,
      );
      await this.prisma.finePayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: {
          status: FinePaymentStatus.FAILED,
          resultCode,
          resultDesc: `${AMOUNT_MISMATCH}: received ${paid.amount}`,
          completedAt: now,
        },
      });
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.finePayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: {
          status: FinePaymentStatus.SUCCESS,
          resultCode,
          resultDesc,
          mpesaReceipt: paid?.receipt,
          completedAt: now,
        },
      });
      if (updated.count === 0) return;

      await tx.borrowRequest.updateMany({
        where: { id: payment.borrowRequestId, finePaidAt: null },
        data: { finePaidAt: now },
      });
    });
  }
}