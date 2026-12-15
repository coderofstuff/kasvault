import { applyFreshAddressDetails } from '../src/lib/address-refresh';
import { IAddressData, ISelectedAddress } from '../src/app/wallet/types';

function makeRow(key: string, balance: number): IAddressData {
    return {
        key,
        address: key,
        derivationPath: `44'/111111'/0'/0/0`,
        loading: false,
        balance,
        addressIndex: 0,
        addressType: 0,
        utxos: [],
    };
}

function makeSelected(key: string, balance: number): ISelectedAddress {
    return {
        key,
        address: key,
        derivationPath: `44'/111111'/0'/0/0`,
        balance,
        addressType: 0,
        utxos: [],
    };
}

const FRESH = { balance: 42, utxos: [{ prevTxId: 'a'.repeat(64), outpointIndex: 0, amount: 1 }] };

describe('applyFreshAddressDetails', () => {
    it('updates the matching row in place and returns a new array reference', () => {
        const target = makeRow('kaspa:target', 10);
        const other = makeRow('kaspa:other', 5);
        const addresses = [target, other];

        const result = applyFreshAddressDetails(makeSelected('kaspa:target', 10), addresses, FRESH);

        // In-place mutation keeps the row identical to the object the page
        // holds in rawAddresses, so later re-filters do not resurrect stale data
        expect(target.balance).toBe(42);
        expect(target.utxos).toEqual(FRESH.utxos);
        // A new array reference is what makes React re-render
        expect(result.addresses).not.toBe(addresses);
        expect(result.addresses[0]).toBe(target);
        expect(result.addresses[1]).toBe(other);
    });

    it('returns a new selected address object with the fresh balance and utxos', () => {
        const selected = makeSelected('kaspa:target', 10);

        const result = applyFreshAddressDetails(selected, [], FRESH);

        expect(result.selectedAddress).not.toBe(selected);
        expect(result.selectedAddress.balance).toBe(42);
        expect(result.selectedAddress.utxos).toEqual(FRESH.utxos);
        expect(result.selectedAddress.key).toBe('kaspa:target');
    });

    it('leaves non-matching rows untouched', () => {
        const other = makeRow('kaspa:other', 5);

        const result = applyFreshAddressDetails(makeSelected('kaspa:target', 10), [other], FRESH);

        expect(other.balance).toBe(5);
        expect(other.utxos).toEqual([]);
        expect(result.addresses[0]).toBe(other);
    });
});
