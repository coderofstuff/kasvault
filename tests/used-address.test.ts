import { markActiveAddressesAsUsed, resolveUsedFromStoreAndBalance } from '../src/lib/used-address';

// Specific double recording every mark; the real SettingsStore is covered by
// settings-store.test.ts. The fetcher double records each batch it receives.
function createFakeStore(seedUsed: Array<[number, number]> = []) {
    const used = new Set(
        seedUsed.map(([addressType, addressIndex]) => `${addressType}:${addressIndex}`),
    );
    const marks: Array<{ addressType: number; addressIndex: number; address: string }> = [];

    return {
        marks,
        isAddressUsed(addressType: number, addressIndex: number) {
            return used.has(`${addressType}:${addressIndex}`);
        },
        markAddressUsed(addressType: number, addressIndex: number, address: string) {
            marks.push({ addressType, addressIndex, address });
            used.add(`${addressType}:${addressIndex}`);
        },
    };
}

function createFakeFetcher(responses: Record<string, boolean>) {
    const calls: string[][] = [];

    const fetchActive = async (addresses: string[]) => {
        calls.push(addresses);
        return addresses.map((address) => ({ address, active: !!responses[address] }));
    };

    return { calls, fetchActive };
}

describe('resolveUsedFromStoreAndBalance', () => {
    it('returns true without marking again when the store already says used', () => {
        const store = createFakeStore([[0, 2]]);

        const used = resolveUsedFromStoreAndBalance('kaspa:receive2', 0, 2, store, 0);

        expect(used).toBe(true);
        expect(store.marks).toEqual([]);
    });

    it('marks the address and returns true when the balance is positive', () => {
        const store = createFakeStore();

        const used = resolveUsedFromStoreAndBalance('kaspa:receive2', 0, 2, store, 5000);

        expect(used).toBe(true);
        expect(store.marks).toEqual([
            { addressType: 0, addressIndex: 2, address: 'kaspa:receive2' },
        ]);
    });

    it('returns false without marking when the balance check came back empty', () => {
        const store = createFakeStore();

        const used = resolveUsedFromStoreAndBalance('kaspa:receive2', 0, 2, store, 0);

        expect(used).toBe(false);
        expect(store.marks).toEqual([]);
    });
});

describe('markActiveAddressesAsUsed', () => {
    it('makes no API calls when there are no candidates', async () => {
        const store = createFakeStore();
        const { calls, fetchActive } = createFakeFetcher({});

        const result = await markActiveAddressesAsUsed([], store, fetchActive);

        expect(result).toEqual({ activeAddresses: new Set(), confirmedUnused: new Set() });
        expect(calls).toEqual([]);
        expect(store.marks).toEqual([]);
    });

    it('splits candidates into API calls that never exceed 10 addresses and cover them all', async () => {
        const store = createFakeStore();
        const { calls, fetchActive } = createFakeFetcher({});
        const candidates = Array.from({ length: 25 }, (_, index) => ({
            address: `kaspa:receive${index}`,
            addressType: 0,
            addressIndex: index,
        }));

        await markActiveAddressesAsUsed(candidates, store, fetchActive);

        expect(calls.length).toBeGreaterThanOrEqual(3);
        for (const call of calls) {
            expect(call.length).toBeLessThanOrEqual(10);
        }
        expect(calls.flat()).toEqual(candidates.map((candidate) => candidate.address));
    });

    it('marks the addresses reported active and confirms the ones reported inactive', async () => {
        const store = createFakeStore();
        const { fetchActive } = createFakeFetcher({
            'kaspa:receive1': true,
            'kaspa:receive2': false,
            'kaspa:change3': true,
        });
        const candidates = [
            { address: 'kaspa:receive1', addressType: 0, addressIndex: 1 },
            { address: 'kaspa:receive2', addressType: 0, addressIndex: 2 },
            { address: 'kaspa:change3', addressType: 1, addressIndex: 3 },
        ];

        const result = await markActiveAddressesAsUsed(candidates, store, fetchActive);

        expect(result.activeAddresses).toEqual(new Set(['kaspa:receive1', 'kaspa:change3']));
        expect(result.confirmedUnused).toEqual(new Set(['kaspa:receive2']));
        expect(store.marks).toEqual([
            { addressType: 0, addressIndex: 1, address: 'kaspa:receive1' },
            { addressType: 1, addressIndex: 3, address: 'kaspa:change3' },
        ]);
    });

    it('does not mark or confirm addresses missing from the API response', async () => {
        const store = createFakeStore();
        const calls: string[][] = [];
        // Mirrors the real endpoint's entry shape, but drops one address entirely
        const fetchActive = async (addresses: string[]) => {
            calls.push(addresses);
            return addresses
                .filter((address) => address !== 'kaspa:receive2')
                .map((address) => ({ address, active: address === 'kaspa:receive1' }));
        };
        const candidates = [
            { address: 'kaspa:receive1', addressType: 0, addressIndex: 1 },
            { address: 'kaspa:receive2', addressType: 0, addressIndex: 2 },
        ];

        const result = await markActiveAddressesAsUsed(candidates, store, fetchActive);

        expect(result.activeAddresses).toEqual(new Set(['kaspa:receive1']));
        expect(result.confirmedUnused).toEqual(new Set());
        expect(store.marks).toEqual([
            { addressType: 0, addressIndex: 1, address: 'kaspa:receive1' },
        ]);
    });

    it('rejects and leaves nothing marked when the activity check fails', async () => {
        const store = createFakeStore();
        const fetchActive = async () => {
            throw new Error('network down');
        };
        const candidates = [
            { address: 'kaspa:receive1', addressType: 0, addressIndex: 1 },
            { address: 'kaspa:receive2', addressType: 0, addressIndex: 2 },
        ];

        await expect(markActiveAddressesAsUsed(candidates, store, fetchActive)).rejects.toThrow(
            'network down',
        );

        expect(store.marks).toEqual([]);
    });
});
