import { NotFoundException } from '@nestjs/common';
import { FinePaymentsController } from './fine-payments.controller';
import type { FinePaymentsService } from './fine-payments.service';

describe('FinePaymentsController callback', () => {
  const savedEnv = { ...process.env };
  let service: { handleCallback: jest.Mock };
  let controller: FinePaymentsController;
  const body = { Body: { stkCallback: { CheckoutRequestID: 'ws_CO_123', ResultCode: 0 } } };

  beforeEach(() => {
    process.env.MPESA_CALLBACK_SECRET = 's3cret';
    service = { handleCallback: jest.fn().mockResolvedValue(undefined) };
    controller = new FinePaymentsController(service as unknown as FinePaymentsService);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    jest.restoreAllMocks();
  });

  it('processes a callback sent to the correct secret URL and acknowledges it', async () => {
    await expect(controller.callback('s3cret', body)).resolves.toEqual({
      ResultCode: 0,
      ResultDesc: 'Accepted',
    });
    expect(service.handleCallback).toHaveBeenCalledWith(body);
  });

  it.each([
    ['a wrong secret', 'wrong!'],
    ['a secret of a different length', 's3cret-and-more'],
    ['a prefix of the secret', 's3c'],
  ])('answers "not found" and processes nothing for %s', async (_label, given) => {
    await expect(controller.callback(given, body)).rejects.toBeInstanceOf(NotFoundException);
    expect(service.handleCallback).not.toHaveBeenCalled();
  });

  it('rejects every callback when the secret is not configured', async () => {
    delete process.env.MPESA_CALLBACK_SECRET;

    await expect(controller.callback('anything', body)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(service.handleCallback).not.toHaveBeenCalled();
  });

  it('still acknowledges Safaricom when processing fails, so it does not keep retrying', async () => {
    service.handleCallback.mockRejectedValue(new Error('database down'));

    await expect(controller.callback('s3cret', body)).resolves.toEqual({
      ResultCode: 0,
      ResultDesc: 'Accepted',
    });
  });
});