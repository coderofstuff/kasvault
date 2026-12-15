import { DisconnectedDevice, TransportError } from '@ledgerhq/errors';
import TransportWebHID from '@ledgerhq/hw-transport-webhid';
import BluetoothTransport from '@ledgerhq/hw-transport-web-ble';
import Transport from '@ledgerhq/hw-transport';

/**
 * The HID framing error ids that mean another client is talking to the same
 * Ledger device (e.g. Ledger Live or another browser tab). Match on the id,
 * not the message: ids are stable, messages can change.
 */
const FRAMING_ERROR_IDS = new Set(['InvalidChannel', 'InvalidSequence', 'InvalidTag']);

const FRAMING_ERROR_MESSAGE =
    'Communication with your Ledger was interrupted. Another application may be connected to the device (e.g., Ledger Live or another browser tab). Close all other apps and tabs that could access it, then reconnect your device, refresh the tab and try again.';

/**
 * Returns actionable guidance for Ledger HID framing errors, or the caller's
 * fallback when nothing matches.
 *
 * @param e - the caught error
 * @param fallback - message to return when no known mapping matches (e.g. the
 * caller's own generic error text); omitted means undefined
 */
export function describeLedgerError(e: unknown, fallback?: string): string | undefined {
    if (e instanceof TransportError && FRAMING_ERROR_IDS.has(e.id)) {
        return FRAMING_ERROR_MESSAGE;
    }

    return fallback;
}

type TransportState = {
    transport: Transport | null;
    initPromise: Promise<Transport> | null;
    initType: string | null;
    type: string | null;
    initialized: boolean;
};

const emptyState = (): TransportState => ({
    transport: null,
    initPromise: null,
    initType: null,
    type: null,
    initialized: false,
});

let transportState: TransportState = emptyState();

// Bumped on every reset. An init in flight compares its captured generation
// against the current one before committing, so a superseded or disconnected
// init can never write stale state.
let generation = 0;

export function resetTransportState(): void {
    generation++;
    transportState = emptyState();
}

export function getActiveTransport(): Transport | null {
    return transportState.transport;
}

export function isLedgerTransportInitialized(): boolean {
    return transportState.initialized;
}

export async function initTransport(type: string = 'usb'): Promise<Transport> {
    if (type !== 'usb' && type !== 'bluetooth') {
        throw new Error('Unknown device type');
    }

    // Reuse a settled transport of the requested type.
    if (transportState.type === type && transportState.transport) {
        return transportState.transport;
    }

    // Reuse an in-flight init of the SAME type so two concurrent callers
    // don't open the device twice.
    if (transportState.initPromise && transportState.initType === type) {
        return transportState.initPromise;
    }

    // A different type is connected, or a stale/dead transport is cached:
    // discard it before starting fresh. resetTransportState() also bumps the
    // generation so any in-flight init knows not to commit its result.
    const stale = transportState.transport;
    resetTransportState();
    if (stale) {
        try {
            await stale.close();
        } catch {
            // The transport is already gone; nothing to clean up.
        }
    }

    const gen = generation;
    const initPromise = type === 'usb' ? TransportWebHID.create() : BluetoothTransport.create();
    transportState.initType = type;
    transportState.initPromise = initPromise;

    let transport: Transport;
    try {
        transport = await initPromise;
    } catch (e) {
        // Don't leave a rejected promise cached: the next call must retry.
        if (generation === gen) {
            resetTransportState();
        }
        throw e;
    }

    if (generation !== gen) {
        // Superseded by a newer initTransport call or a disconnect reset
        // while we were opening. Don't commit a transport nobody wants.
        try {
            await transport.close();
        } catch {
            // Best effort.
        }
        throw new DisconnectedDevice();
    }

    // Both WebHID and WebBLE transports emit 'disconnect' when the device
    // goes away. Clear cached state so the next call re-runs the connect
    // flow instead of handing back a dead transport.
    transport.on('disconnect', () => {
        if (transportState.transport === transport) {
            resetTransportState();
        }
    });

    transportState.transport = transport;
    transportState.type = type;
    transportState.initialized = true;
    transportState.initPromise = null;

    return transport;
}
