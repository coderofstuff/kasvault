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
 * Checks transaction activity for candidate addresses with the batched
 * activity API (at most ACTIVE_BATCH_SIZE addresses per request) and marks
 * every address reported active as used in the store.
 *
 * Addresses missing from the response are treated as not active, so a partial
 * or malformed response never marks an address used by mistake.
 *
 * @param candidates - addresses whose balance check came back empty and that
 * are not already marked used
 * @param store - the account's settings store
 * @param fetchActive - the transaction-activity API call
 * @returns the set of addresses confirmed active
 */
export async function markActiveAddressesAsUsed(
    candidates: IAddressCandidate[],
    store: IUsedAddressStore,
    fetchActive: (addresses: string[]) => Promise<IAddressesActiveEntry[]>,
): Promise<Set<string>> {
    const marked = new Set<string>();

    if (candidates.length === 0) {
        return marked;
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
        if (activeByAddress.get(candidate.address)) {
            store.markAddressUsed(candidate.addressType, candidate.addressIndex, candidate.address);
            marked.add(candidate.address);
        }
    }

    return marked;
}
