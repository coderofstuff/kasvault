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
});

// Jest globals only (no imports): make this a module so tsc's isolatedModules
// accepts the file.
export { };
