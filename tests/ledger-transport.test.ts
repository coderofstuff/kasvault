const mockCreateWebHID = jest.fn();
const mockCreateBLE = jest.fn();

jest.mock('@ledgerhq/hw-transport-webhid', () => ({
    __esModule: true,
    default: {
        create: (...args: unknown[]) => mockCreateWebHID(...args),
    },
}));

jest.mock('@ledgerhq/hw-transport-web-ble', () => ({
    __esModule: true,
    default: {
        create: (...args: unknown[]) => mockCreateBLE(...args),
    },
}));

// Module-level state in ledger-transport.ts persists between tests; re-require
// it fresh after resetting the module registry.
let ledgerTransport: typeof import('../src/lib/ledger-transport');
// jest.resetModules() gives the re-required ledger-transport a fresh copy of
// @ledgerhq/errors, so an error built from a separately imported TransportError
// class would be a different class and fail the module's instanceof check.
// Build test errors from the same module generation the module under test sees.
let ledgerErrors: typeof import('@ledgerhq/errors');

beforeEach(() => {
    jest.resetModules();
    mockCreateWebHID.mockReset();
    mockCreateBLE.mockReset();
    ledgerTransport = require('../src/lib/ledger-transport');
    ledgerErrors = require('@ledgerhq/errors');
});

const FRAMING_ERROR_MESSAGE =
    'Communication with your Ledger was interrupted. Another application may be connected to the device (e.g., Ledger Live or another browser tab). Close all other apps and tabs that could access it, then reconnect your device, refresh the tab and try again.';

describe('describeLedgerError', () => {
    it('returns actionable guidance for InvalidChannel', () => {
        const message = ledgerTransport.describeLedgerError(
            new ledgerErrors.TransportError('Invalid channel', 'InvalidChannel'),
        );

        expect(message).toBe(FRAMING_ERROR_MESSAGE);
    });

    it('returns the same guidance for InvalidSequence and InvalidTag', () => {
        expect(
            ledgerTransport.describeLedgerError(
                new ledgerErrors.TransportError('Invalid sequence', 'InvalidSequence'),
            ),
        ).toBe(FRAMING_ERROR_MESSAGE);
        expect(
            ledgerTransport.describeLedgerError(
                new ledgerErrors.TransportError('Invalid tag', 'InvalidTag'),
            ),
        ).toBe(FRAMING_ERROR_MESSAGE);
    });

    it('returns undefined for unrelated errors', () => {
        expect(ledgerTransport.describeLedgerError(new Error('boom'))).toBeUndefined();
        expect(
            ledgerTransport.describeLedgerError(
                new ledgerErrors.TransportError('Device disconnected', 'DisconnectedDevice'),
            ),
        ).toBeUndefined();
        expect(ledgerTransport.describeLedgerError(null)).toBeUndefined();
        expect(ledgerTransport.describeLedgerError(undefined)).toBeUndefined();
        expect(ledgerTransport.describeLedgerError('Invalid channel')).toBeUndefined();
    });

    it('returns the fallback message when nothing matches', () => {
        expect(ledgerTransport.describeLedgerError(new Error('boom'), 'Something went wrong')).toBe(
            'Something went wrong',
        );
        expect(ledgerTransport.describeLedgerError(null, 'fallback text')).toBe('fallback text');
    });

    it('prefers the mapped guidance over the fallback', () => {
        expect(
            ledgerTransport.describeLedgerError(
                new ledgerErrors.TransportError('Invalid channel', 'InvalidChannel'),
                'fallback',
            ),
        ).toBe(FRAMING_ERROR_MESSAGE);
    });
});

function createFakeTransport() {
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
    return {
        on: jest.fn((event: string, cb: (...args: unknown[]) => void) => {
            const list = listeners.get(event) || [];
            list.push(cb);
            listeners.set(event, list);
        }),
        emitDisconnect: () => {
            for (const cb of listeners.get('disconnect') || []) {
                cb();
            }
        },
        close: jest.fn(() => Promise.resolve()),
    };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

describe('initTransport lifecycle', () => {
    it('creates a WebHID transport for usb and reuses the same instance', async () => {
        const fake = createFakeTransport();
        mockCreateWebHID.mockResolvedValue(fake);

        const first = await ledgerTransport.initTransport('usb');
        const second = await ledgerTransport.initTransport('usb');

        expect(first).toBe(fake);
        expect(second).toBe(fake);
        expect(mockCreateWebHID).toHaveBeenCalledTimes(1);
        expect(ledgerTransport.isLedgerTransportInitialized()).toBe(true);
    });

    it('closes the old transport and creates a new one when switching type', async () => {
        const usb = createFakeTransport();
        const ble = createFakeTransport();
        mockCreateWebHID.mockResolvedValue(usb);
        mockCreateBLE.mockResolvedValue(ble);

        await ledgerTransport.initTransport('usb');
        const switched = await ledgerTransport.initTransport('bluetooth');

        expect(switched).toBe(ble);
        expect(usb.close).toHaveBeenCalledTimes(1);
        expect(mockCreateBLE).toHaveBeenCalledTimes(1);
        expect(ledgerTransport.getActiveTransport()).toBe(ble);
    });

    it('resets cached state when the transport emits disconnect', async () => {
        const first = createFakeTransport();
        const second = createFakeTransport();
        mockCreateWebHID.mockResolvedValueOnce(first).mockResolvedValueOnce(second);

        await ledgerTransport.initTransport('usb');
        first.emitDisconnect();

        expect(ledgerTransport.isLedgerTransportInitialized()).toBe(false);
        expect(ledgerTransport.getActiveTransport()).toBeNull();

        const next = await ledgerTransport.initTransport('usb');

        expect(next).toBe(second);
        expect(mockCreateWebHID).toHaveBeenCalledTimes(2);
    });

    it('does not cache a failed init', async () => {
        const fake = createFakeTransport();
        mockCreateWebHID
            .mockRejectedValueOnce(new Error('open failed'))
            .mockResolvedValueOnce(fake);

        await expect(ledgerTransport.initTransport('usb')).rejects.toThrow('open failed');

        const retry = await ledgerTransport.initTransport('usb');

        expect(retry).toBe(fake);
        expect(mockCreateWebHID).toHaveBeenCalledTimes(2);
    });

    it('reuses an in-flight init of the same type', async () => {
        const fake = createFakeTransport();
        const pending = deferred<any>();
        mockCreateWebHID.mockReturnValue(pending.promise);

        const first = ledgerTransport.initTransport('usb');
        const second = ledgerTransport.initTransport('usb');
        pending.resolve(fake);

        expect(await first).toBe(fake);
        expect(await second).toBe(fake);
        expect(mockCreateWebHID).toHaveBeenCalledTimes(1);
    });

    it('does not commit a transport superseded by a type switch mid-init', async () => {
        const usb = createFakeTransport();
        const ble = createFakeTransport();
        const pending = deferred<any>();
        mockCreateWebHID.mockReturnValue(pending.promise);
        mockCreateBLE.mockResolvedValue(ble);

        const usbInit = ledgerTransport.initTransport('usb');
        const bleInit = ledgerTransport.initTransport('bluetooth');
        pending.resolve(usb);

        await expect(bleInit).resolves.toBe(ble);
        await expect(usbInit).rejects.toThrow();

        expect(usb.close).toHaveBeenCalledTimes(1);
        expect(ledgerTransport.getActiveTransport()).toBe(ble);
    });

    it('rejects unknown device types', async () => {
        await expect(ledgerTransport.initTransport('demo')).rejects.toThrow('Unknown device type');
    });
});

// Jest globals only (no imports): make this a module so tsc's isolatedModules
// accepts the file.
export {};
