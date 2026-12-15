/**
 * The transaction-activity API accepts a batch of addresses per request, but
 * large batches are rejected. Stay well within the safe range.
 */
const ACTIVE_BATCH_SIZE = 10;

/**
 * The store interface used-address logic needs. SettingsStore satisfies it.
 */
export interface IUsedAddressStore {
    isAddressUsed(addressType: number, addressIndex: number): boolean;
    markAddressUsed(addressType: number, addressIndex: number, address: string): void;
}

/**
 * An address whose transaction activity still needs to be checked.
 */
export interface IAddressCandidate {
    address: string;
    addressType: number;
    addressIndex: number;
}

/**
 * One entry of the POST /addresses/active response.
 */
export interface IAddressesActiveEntry {
    address: string;
    active: boolean;
    lastTxBlockTime?: number | null;
}

/**
 * Resolves whether an address is used from the store and its balance alone,
 * without any API calls:
 *
 * - the store already says used: used
 * - a positive balance proves transaction history: mark it used and return used
 * - the balance check came back empty: not resolved here; the caller should
 *   fall back to the batched transaction-activity API
 *
 * @param address - the address string
 * @param addressType - 0 for receive addresses, 1 for change addresses
 * @param addressIndex - the derivation index of the address
 * @param store - the account's settings store
 * @param balanceSompi - the address balance in sompi
 * @returns whether the address is known to be used
 */
export function resolveUsedFromStoreAndBalance(
    address: string,
    addressType: number,
    addressIndex: number,
    store: IUsedAddressStore,
    balanceSompi: number,
): boolean {
    if (store.isAddressUsed(addressType, addressIndex)) {
        return true;
    }

    if (balanceSompi > 0) {
        store.markAddressUsed(addressType, addressIndex, address);
        return true;
    }

    return false;
}

/**
 * The outcome of one activity-check sweep:
 *
 * - activeAddresses: the API reported these as active; they were marked used
 *   in the store as a side effect (permanent fact)
 * - confirmedUnused: the API explicitly reported active === false for these;
 *   callers may show the "Unused" label, but must not persist it — an address
 *   confirmed unused today could receive funds tomorrow.
 *
 * An address lands in neither set when the response did not carry an explicit
 * entry for it. A failed request rejects the whole call, so a partial failure
 * can never produce a false "Unused".
 */
export interface IAddressActivityResult {
    activeAddresses: Set<string>;
    confirmedUnused: Set<string>;
}

/**
 * Checks transaction activity for candidate addresses with the batched
 * activity API (at most ACTIVE_BATCH_SIZE addresses per request) and marks
 * every address reported active as used in the store.
 *
 * Only addresses whose response entry is explicitly active get marked used,
 * and only those explicitly inactive land in confirmedUnused — a missing or
 * malformed entry confirms nothing.
 *
 * @param candidates - addresses whose balance check came back empty and that
 * are not already marked used
 * @param store - the account's settings store
 * @param fetchActive - the transaction-activity API call
 * @returns the active and explicitly-inactive addresses
 */
export async function markActiveAddressesAsUsed(
    candidates: IAddressCandidate[],
    store: IUsedAddressStore,
    fetchActive: (addresses: string[]) => Promise<IAddressesActiveEntry[]>,
): Promise<IAddressActivityResult> {
    const activeAddresses = new Set<string>();
    const confirmedUnused = new Set<string>();

    if (candidates.length === 0) {
        return { activeAddresses, confirmedUnused };
    }

    const activeByAddress = new Map<string, boolean>();

    for (let start = 0; start < candidates.length; start += ACTIVE_BATCH_SIZE) {
        const batch = candidates.slice(start, start + ACTIVE_BATCH_SIZE);
        const entries = await fetchActive(batch.map((candidate) => candidate.address));

        for (const entry of entries) {
            activeByAddress.set(entry.address, entry.active);
        }
    }

    for (const candidate of candidates) {
        const reported = activeByAddress.get(candidate.address);
        if (reported === true) {
            store.markAddressUsed(candidate.addressType, candidate.addressIndex, candidate.address);
            activeAddresses.add(candidate.address);
        } else if (reported === false) {
            confirmedUnused.add(candidate.address);
        }
    }

    return { activeAddresses, confirmedUnused };
}
