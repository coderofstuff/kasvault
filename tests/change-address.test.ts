import { findUnusedChangeAddress } from '../src/lib/change-address';

describe('findUnusedChangeAddress', () => {
    const deriveChangeAddress = (index: number) => `kaspa:change${index}`;
    const allUnused = async () => 0;

    it('returns the first change address when none have been used yet', async () => {
        const result = await findUnusedChangeAddress(deriveChangeAddress, allUnused, 0);

        expect(result).toEqual({ address: 'kaspa:change0', index: 0 });
    });

    it('skips change addresses that already have a balance', async () => {
        const usedAddresses = new Set(['kaspa:change0', 'kaspa:change1', 'kaspa:change2']);
        const balanceOf = async (address: string) => (usedAddresses.has(address) ? 250000 : 0);

        const result = await findUnusedChangeAddress(deriveChangeAddress, balanceOf, 0);

        expect(result).toEqual({ address: 'kaspa:change3', index: 3 });
    });

    it('never returns an address below startIndex even when it still shows zero balance', async () => {
        // Regression test for the change reuse bug: a just-used change address
        // can still report zero balance while its transaction is unconfirmed,
        // so the scan must start after the last assigned index instead of
        // re-picking the same address.
        const result = await findUnusedChangeAddress(deriveChangeAddress, allUnused, 1);

        expect(result).toEqual({ address: 'kaspa:change1', index: 1 });
    });

    it('treats the smallest nonzero balance as used', async () => {
        const balanceOf = async (address: string) => (address === 'kaspa:change0' ? 1 : 0);

        const result = await findUnusedChangeAddress(deriveChangeAddress, balanceOf, 0);

        expect(result).toEqual({ address: 'kaspa:change1', index: 1 });
    });
});
