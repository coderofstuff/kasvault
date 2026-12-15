import { TransportError } from '@ledgerhq/errors';

/**
 * The HID framing error ids that mean another client is talking to the same
 * Ledger device (e.g. Ledger Live or another browser tab). Match on the id,
 * not the message: ids are stable, messages can change.
 */
const FRAMING_ERROR_IDS = new Set(['InvalidChannel', 'InvalidSequence', 'InvalidTag']);

const FRAMING_ERROR_MESSAGE =
    'Communication with your Ledger was interrupted. Another application may be connected to the device (e.g., Ledger Live or another browser tab). Close all other apps and tabs that could access it, then reconnect your device, refresh the tab and try again.';

/**
 * Returns actionable guidance for Ledger HID framing errors, or undefined for
 * anything else so callers keep their existing fallbacks.
 *
 * @param e - the caught error
 */
export function describeLedgerError(e: unknown): string | undefined {
    if (e instanceof TransportError && FRAMING_ERROR_IDS.has(e.id)) {
        return FRAMING_ERROR_MESSAGE;
    }

    return undefined;
}
