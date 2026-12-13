/**
 * Finds the first unused change address by scanning change address indices
 * upward from `startIndex`.
 *
 * An address is considered used when its balance is greater than zero.
 * `startIndex` should be set past every change address that has already been
 * assigned as change (e.g. `lastChangeIndex + 1`), because a just-used change
 * address can still report zero balance while its transaction is unconfirmed.
 *
 * @param getAddressAt - derives the change address for a given index
 * @param getBalanceSompi - returns the balance of an address in sompi
 * @param startIndex - first index to scan
 * @returns the first unused change address and its index
 */
export async function findUnusedChangeAddress(
    getAddressAt: (index: number) => string,
    getBalanceSompi: (address: string) => Promise<number>,
    startIndex: number,
): Promise<{ address: string; index: number }> {
    let index = startIndex;

    while (true) {
        const address = getAddressAt(index);
        const balance = await getBalanceSompi(address);

        if (balance === 0) {
            return { address, index };
        }

        index++;
    }
}
