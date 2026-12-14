import { ConflictException, NotFoundException } from '@nestjs/common';
import { freezeClock, unfreezeClock } from '../../test/helpers/clock';
import {
  asPrisma,
  createPrismaMock,
  type PrismaMock,
} from '../../test/helpers/prisma-mock';
import { FinePaymentsService } from './fine-payments.service';
import type { MpesaService } from './mpesa.service';

const SECOND = 1000;
const NOW = new Date('2026-12-10T09:00:00.000Z');
const CHECKOUT_ID = 'ws_CO_123';

type Row = Record<string, unknown>;
// The real callback type is private to the service; this is the argument handleCallback takes.
type StkBody = Parameters<FinePaymentsService['handleCallback']>[0];

const returnedLoan = (overrides: Row = {}): Row => ({
  id: 1,
  userId: 3,
  status: 'RETURNED',
  fineAmount: 40,
  finePaidAt: null,
  ...overrides,
});

const payment = (overrides: Row = {}): Row => ({
  id: 9,
  borrowRequestId: 1,
  userId: 3,
  amount: 40,
  phone: '254712345678',
  status: 'PENDING',
  checkoutRequestId: CHECKOUT_ID,
  resultDesc: null,
  createdAt: new Date(NOW.getTime() - 5 * SECOND),
  ...overrides,
});

/** A success callback the way Safaricom sends it. Pass `items` to change the metadata. */
function stkCallback(
  overrides: { ResultCode?: number | string; ResultDesc?: string; items?: unknown[] } = {},
): StkBody {
  const {
    ResultCode = 0,
    ResultDesc = 'The service request is processed successfully.',
    items = [
      { Name: 'Amount', Value: 40 },
      { Name: 'MpesaReceiptNumber', Value: 'QGR7XYZ123' },
      { Name: 'PhoneNumber', Value: 254712345678 },
    ],
  } = overrides;

  return {
    Body: {
      stkCallback: {
        MerchantRequestID: 'mr_1',
        CheckoutRequestID: CHECKOUT_ID,
        ResultCode,
        ResultDesc,
        ...(ResultCode === 0 || ResultCode === '0'
          ? { CallbackMetadata: { Item: items } }
          : {}),
      },
    },
  } as StkBody;
}

describe('FinePaymentsService', () => {
  let prisma: PrismaMock;
  let mpesa: { stkPush: jest.Mock; stkQuery: jest.Mock };
  let service: FinePaymentsService;
  const savedEnv = { ...process.env };

  beforeEach(() => {
    freezeClock(NOW);
    process.env.MPESA_CALLBACK_BASE_URL = 'https://api.example.com';
    process.env.MPESA_CALLBACK_SECRET = 's3cret';
    prisma = createPrismaMock();
    mpesa = { stkPush: jest.fn(), stkQuery: jest.fn() };
    service = new FinePaymentsService(
      asPrisma(prisma),
      mpesa as unknown as MpesaService,
    );
    // The service logs warnings and errors on purpose; keep the test output clean.
    jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    unfreezeClock();
    process.env = { ...savedEnv };
  });

  describe('start', () => {
    beforeEach(() => {
      prisma.borrowRequest.findFirst.mockResolvedValue(returnedLoan());
      prisma.finePayment.findFirst.mockResolvedValue(null);
      prisma.finePayment.create.mockImplementation(async ({ data }: { data: Row }) =>
        payment({ ...data, status: 'PENDING', checkoutRequestId: null }),
      );
      prisma.finePayment.update.mockResolvedValue({});
      mpesa.stkPush.mockResolvedValue({
        CheckoutRequestID: CHECKOUT_ID,
        MerchantRequestID: 'mr_1',
        CustomerMessage: 'Success. Request accepted for processing',
      });
    });

    it("only finds the caller's own loan, so someone else's id looks like it does not exist", async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(null);

      await expect(service.start(3, 1, '0712345678')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.borrowRequest.findFirst).toHaveBeenCalledWith({
        where: { id: 1, userId: 3 },
      });
      expect(mpesa.stkPush).not.toHaveBeenCalled();
    });

    it.each([
      ['a loan that is still out', { status: 'APPROVED', fineAmount: 40 }],
      ['a loan that is still pending', { status: 'PENDING', fineAmount: 0 }],
      ['a returned loan with no fine', { status: 'RETURNED', fineAmount: 0 }],
    ])('refuses to charge for %s', async (_label, overrides) => {
      prisma.borrowRequest.findFirst.mockResolvedValue(returnedLoan(overrides));

      await expect(service.start(3, 1, '0712345678')).rejects.toThrow(
        'There is no fine to pay on this request',
      );
      expect(prisma.finePayment.create).not.toHaveBeenCalled();
      expect(mpesa.stkPush).not.toHaveBeenCalled();
    });

    it('refuses a fine that has already been paid', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(
        returnedLoan({ finePaidAt: new Date('2026-12-09T10:00:00.000Z') }),
      );

      await expect(service.start(3, 1, '0712345678')).rejects.toThrow(
        'This fine has already been paid',
      );
      expect(mpesa.stkPush).not.toHaveBeenCalled();
    });

    it('refuses a second attempt while one is in progress, looking back two minutes', async () => {
      prisma.finePayment.findFirst.mockResolvedValue(payment());

      await expect(service.start(3, 1, '0712345678')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.finePayment.findFirst).toHaveBeenCalledWith({
        where: {
          borrowRequestId: 1,
          status: 'PENDING',
          createdAt: { gt: new Date(NOW.getTime() - 120 * SECOND) },
        },
      });
      expect(prisma.finePayment.create).not.toHaveBeenCalled();
      expect(mpesa.stkPush).not.toHaveBeenCalled();
    });

    it('charges the fine stored in the database, for the caller', async () => {
      await service.start(3, 1, '0712345678');

      expect(prisma.finePayment.create).toHaveBeenCalledWith({
        data: { borrowRequestId: 1, userId: 3, amount: 40, phone: '254712345678' },
      });
      expect(mpesa.stkPush).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 40, phone: '254712345678' }),
      );
    });

    it.each([
      ['0712345678', '254712345678'],
      ['0112345678', '254112345678'],
      ['+254712345678', '254712345678'],
      ['254712345678', '254712345678'],
      ['+254 712 345 678', '254712345678'],
    ])('normalises the phone number %s to %s', async (given, stored) => {
      await service.start(3, 1, given);

      expect(prisma.finePayment.create.mock.calls[0][0].data.phone).toBe(stored);
    });

    it('sends the push with a reference to the payment and a secret callback URL', async () => {
      await service.start(3, 1, '0712345678');

      expect(mpesa.stkPush).toHaveBeenCalledWith({
        phone: '254712345678',
        amount: 40,
        accountReference: 'FINE9',
        description: 'Library fine',
        callbackUrl: 'https://api.example.com/fine-payments/callback/s3cret',
      });
    });

    it('saves the checkout ids from Safaricom and returns the customer message', async () => {
      const result = await service.start(3, 1, '0712345678');

      expect(prisma.finePayment.update).toHaveBeenCalledWith({
        where: { id: 9 },
        data: { checkoutRequestId: CHECKOUT_ID, merchantRequestId: 'mr_1' },
      });
      expect(result).toEqual({
        id: 9,
        status: 'PENDING',
        message: 'Success. Request accepted for processing',
      });
    });

    it('marks the payment failed, and passes the error on, if the push is refused', async () => {
      mpesa.stkPush.mockRejectedValue(new Error('M-Pesa did not accept the payment request.'));

      await expect(service.start(3, 1, '0712345678')).rejects.toThrow(
        'M-Pesa did not accept',
      );
      expect(prisma.finePayment.update).toHaveBeenCalledWith({
        where: { id: 9 },
        data: {
          status: 'FAILED',
          resultDesc: 'Could not start the payment',
          completedAt: NOW,
        },
      });
    });
  });

  describe('getStatus', () => {
    it("only finds the caller's own payment", async () => {
      prisma.finePayment.findFirst.mockResolvedValue(null);

      await expect(service.getStatus(3, 9)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.finePayment.findFirst).toHaveBeenCalledWith({
        where: { id: 9, userId: 3 },
      });
    });

    it('returns only the status fields, not the phone number or receipt', async () => {
      prisma.finePayment.findFirst.mockResolvedValue(payment({ status: 'SUCCESS' }));

      expect(await service.getStatus(3, 9)).toEqual({
        id: 9,
        status: 'SUCCESS',
        amount: 40,
        resultDesc: null,
      });
    });

    it('does not ask Safaricom during the first 20 seconds', async () => {
      prisma.finePayment.findFirst.mockResolvedValue(
        payment({ createdAt: new Date(NOW.getTime() - 20 * SECOND) }),
      );

      await service.getStatus(3, 9);

      expect(mpesa.stkQuery).not.toHaveBeenCalled();
    });

    it.each([
      ['a payment that is already finished', { status: 'SUCCESS' }],
      ['a payment with no checkout id yet', { checkoutRequestId: null }],
    ])('does not ask Safaricom for %s', async (_label, overrides) => {
      prisma.finePayment.findFirst.mockResolvedValue(
        payment({ createdAt: new Date(NOW.getTime() - 60 * SECOND), ...overrides }),
      );

      await service.getStatus(3, 9);

      expect(mpesa.stkQuery).not.toHaveBeenCalled();
    });

    describe('after 20 seconds with no callback', () => {
      beforeEach(() => {
        prisma.finePayment.findFirst.mockResolvedValue(
          payment({ createdAt: new Date(NOW.getTime() - 21 * SECOND) }),
        );
        prisma.finePayment.findUnique.mockResolvedValue(
          payment({ createdAt: new Date(NOW.getTime() - 21 * SECOND) }),
        );
        prisma.finePayment.updateMany.mockResolvedValue({ count: 1 });
        prisma.finePayment.findUniqueOrThrow.mockResolvedValue(
          payment({ status: 'FAILED', resultDesc: 'Request cancelled by user' }),
        );
      });

      it('asks Safaricom, applies a failure, and returns the new status', async () => {
        mpesa.stkQuery.mockResolvedValue({
          resultCode: 1032,
          resultDesc: 'Request cancelled by user',
        });

        const result = await service.getStatus(3, 9);

        expect(mpesa.stkQuery).toHaveBeenCalledWith(CHECKOUT_ID);
        expect(prisma.finePayment.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: 'FAILED', resultCode: 1032 }),
          }),
        );
        expect(result.status).toBe('FAILED');
      });

      it('changes nothing while Safaricom is still processing', async () => {
        mpesa.stkQuery.mockResolvedValue(null);

        const result = await service.getStatus(3, 9);

        expect(prisma.finePayment.updateMany).not.toHaveBeenCalled();
        expect(prisma.finePayment.findUniqueOrThrow).not.toHaveBeenCalled();
        expect(result.status).toBe('PENDING');
      });
    });
  });

  describe('findAll (librarian list)', () => {
    beforeEach(() => {
      prisma.finePayment.findMany.mockResolvedValue([]);
      prisma.finePayment.count.mockResolvedValue(0);
      prisma.finePayment.aggregate.mockResolvedValue({ _sum: { amount: null } });
    });

    const firstQuery = () => prisma.finePayment.findMany.mock.calls[0][0];

    it('masks phone numbers so librarians never see a full one', async () => {
      prisma.finePayment.findMany.mockResolvedValue([
        {
          ...payment({ status: 'SUCCESS', mpesaReceipt: 'QGR7XYZ123' }),
          user: { id: 3, name: 'Ann', email: 'ann@example.com' },
          borrowRequest: { id: 1, book: { id: 18, title: 'Neuromancer' } },
        },
      ]);

      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result.data[0].phoneMasked).toBe('2547***678');
      expect(result.data[0]).not.toHaveProperty('phone');
      expect(JSON.stringify(result)).not.toContain('254712345678');
      expect(result.data[0].book).toEqual({ id: 18, title: 'Neuromancer' });
    });

    it('filters the list by status', async () => {
      await service.findAll({ status: 'FAILED', page: 1, limit: 10 });

      expect(firstQuery().where).toEqual({ status: 'FAILED' });
    });

    it('totals only successful payments, whatever the list is filtered by', async () => {
      prisma.finePayment.aggregate.mockResolvedValue({ _sum: { amount: 320 } });

      const result = await service.findAll({ status: 'FAILED', page: 1, limit: 10 });

      expect(prisma.finePayment.aggregate).toHaveBeenCalledWith({
        where: { status: 'SUCCESS' },
        _sum: { amount: true },
      });
      expect(result.meta.collected).toBe(320);
    });

    it('reports a total of 0 when nothing has been collected', async () => {
      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result.meta.collected).toBe(0);
    });

    it('keeps the page and page size inside safe limits', async () => {
      prisma.finePayment.count.mockResolvedValue(250);

      const result = await service.findAll({ page: 0, limit: 1000 });

      expect(firstQuery()).toMatchObject({ skip: 0, take: 100 });
      expect(result.meta).toMatchObject({ total: 250, page: 1, limit: 100, totalPages: 3 });
    });
  });

  describe('handleCallback', () => {
    /** Sets up one stored payment and the database answers for the update. */
    function arrange(stored: Row | null = payment(), updatedCount = 1) {
      prisma.finePayment.findUnique.mockResolvedValue(stored);
      prisma.finePayment.updateMany.mockResolvedValue({ count: updatedCount });
      prisma.borrowRequest.updateMany.mockResolvedValue({ count: 1 });
    }

    const nothingWritten = () => {
      expect(prisma.finePayment.updateMany).not.toHaveBeenCalled();
      expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
    };

    describe('messages that are ignored', () => {
      it.each([
        ['null', null],
        ['an empty object', {}],
        ['a body with no stkCallback', { Body: {} }],
        ['a callback with no CheckoutRequestID', { Body: { stkCallback: { ResultCode: 0 } } }],
      ])('ignores %s without touching the database', async (_label, body) => {
        await service.handleCallback(body as never);

        expect(prisma.finePayment.findUnique).not.toHaveBeenCalled();
        nothingWritten();
      });

      it('ignores a checkout id that matches no payment', async () => {
        arrange(null);

        await service.handleCallback(stkCallback());

        nothingWritten();
      });

      it.each(['SUCCESS', 'FAILED'])(
        'ignores a repeated result for a payment that is already %s',
        async (status) => {
          arrange(payment({ status }));

          await service.handleCallback(stkCallback({ ResultCode: 1032, ResultDesc: 'Cancelled' }));

          nothingWritten();
        },
      );

      it('does not pay a fine twice when Safaricom sends the same success again', async () => {
        arrange(payment({ status: 'SUCCESS' }));

        await service.handleCallback(stkCallback());

        nothingWritten();
        expect(prisma.$transaction).not.toHaveBeenCalled();
      });
    });

    describe('a failed payment', () => {
      it('records the failure, with the code and reason, and leaves the fine unpaid', async () => {
        arrange();

        await service.handleCallback(
          stkCallback({ ResultCode: 1032, ResultDesc: 'Request cancelled by user' }),
        );

        expect(prisma.finePayment.updateMany).toHaveBeenCalledWith({
          where: { id: 9, status: 'PENDING' },
          data: {
            status: 'FAILED',
            resultCode: 1032,
            resultDesc: 'Request cancelled by user',
            completedAt: NOW,
          },
        });
        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });

      it('never treats a missing result code as a success', async () => {
        arrange();
        const body = stkCallback();
        delete (body.Body?.stkCallback as Row).ResultCode;

        await service.handleCallback(body);

        expect(prisma.finePayment.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: 'FAILED' }),
          }),
        );
        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });
    });

    describe('a successful payment', () => {
      it('marks the payment successful and stores the M-Pesa receipt', async () => {
        arrange();

        await service.handleCallback(stkCallback());

        expect(prisma.finePayment.updateMany).toHaveBeenCalledWith({
          where: { id: 9, status: 'PENDING' },
          data: {
            status: 'SUCCESS',
            resultCode: 0,
            resultDesc: 'The service request is processed successfully.',
            mpesaReceipt: 'QGR7XYZ123',
            completedAt: NOW,
          },
        });
      });

      it('marks the fine as paid on the loan, but only if it is not already paid', async () => {
        arrange();

        await service.handleCallback(stkCallback());

        expect(prisma.borrowRequest.updateMany).toHaveBeenCalledWith({
          where: { id: 1, finePaidAt: null },
          data: { finePaidAt: NOW },
        });
      });

      it('saves the payment and the fine together, in one transaction', async () => {
        arrange();

        await service.handleCallback(stkCallback());

        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      });

      it('accepts a result code sent as the text "0"', async () => {
        arrange();

        await service.handleCallback(stkCallback({ ResultCode: '0' }));

        expect(prisma.borrowRequest.updateMany).toHaveBeenCalled();
      });

      it('does not mark the fine as paid when another request already finished this payment', async () => {
        arrange(payment(), 0);

        await service.handleCallback(stkCallback());

        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });

      it('still succeeds when Safaricom leaves the Amount out of the metadata', async () => {
        arrange();

        await service.handleCallback(
          stkCallback({ items: [{ Name: 'MpesaReceiptNumber', Value: 'QGR7XYZ123' }] }),
        );

        expect(prisma.finePayment.updateMany).toHaveBeenCalledTimes(1);
        expect(prisma.finePayment.updateMany.mock.calls[0][0].data.status).toBe('SUCCESS');
        expect(prisma.borrowRequest.updateMany).toHaveBeenCalled();
      });
    });

    describe('the amount check', () => {
      it.each([
        ['less than', 10],
        ['more than', 400],
      ])('fails the payment, and leaves the fine unpaid, when the amount is %s the fine', async (_label, paidAmount) => {
        arrange();

        await service.handleCallback(
          stkCallback({
            items: [
              { Name: 'Amount', Value: paidAmount },
              { Name: 'MpesaReceiptNumber', Value: 'QGR7XYZ123' },
            ],
          }),
        );

        expect(prisma.finePayment.updateMany).toHaveBeenCalledWith({
          where: { id: 9, status: 'PENDING' },
          data: {
            status: 'FAILED',
            resultCode: 0,
            resultDesc: `Amount mismatch: received ${paidAmount}`,
            completedAt: NOW,
          },
        });
        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
        expect(prisma.$transaction).not.toHaveBeenCalled();
      });
    });

    describe('a success that arrives after the payment was marked failed', () => {
      it('records the late payment and marks the fine paid, so a patron who paid is not charged twice', async () => {
        arrange(payment({ status: 'FAILED', resultDesc: 'Request cancelled by user' }));

        await service.handleCallback(stkCallback());

        expect(prisma.finePayment.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              status: 'SUCCESS',
              mpesaReceipt: 'QGR7XYZ123',
            }),
          }),
        );
        expect(prisma.borrowRequest.updateMany).toHaveBeenCalledWith({
          where: { id: 1, finePaidAt: null },
          data: { finePaidAt: NOW },
        });
      });

      it('does not overturn a payment that was rejected for a wrong amount', async () => {
        arrange(payment({ status: 'FAILED', resultDesc: 'Amount mismatch: received 10' }));

        await service.handleCallback(stkCallback());

        expect(prisma.borrowRequest.updateMany).not.toHaveBeenCalled();
      });

      it('does not treat a late failure as anything new', async () => {
        arrange(payment({ status: 'FAILED' }));

        await service.handleCallback(stkCallback({ ResultCode: 1032, ResultDesc: 'Cancelled' }));

        nothingWritten();
      });
    });
  });
});