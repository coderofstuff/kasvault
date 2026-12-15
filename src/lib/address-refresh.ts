import { IAddressData, ISelectedAddress } from '../app/wallet/types';
import { UtxoInfo } from './ledger';

export interface IFreshAddressDetails {
    balance: number;
    utxos: UtxoInfo[];
}

/**
 * Applies freshly fetched balance/utxo details to a selected address and the
 * matching row of the address list.
 *
 * The rows are mutated in place — they are the same objects the page holds in
 * its raw address list, and copying them here would let a later re-filter
 * resurrect stale balances. The returned array and selected address are new
 * references, because setState with an identical reference bails out and the
 * UI would keep showing the old balance.
 */
export function applyFreshAddressDetails(
    selectedAddress: ISelectedAddress,
    addresses: IAddressData[],
    details: IFreshAddressDetails,
): { selectedAddress: ISelectedAddress; addresses: IAddressData[] } {
    selectedAddress.balance = details.balance;
    selectedAddress.utxos = details.utxos;

    const nextAddresses = addresses.map((address) => {
        if (address.key === selectedAddress.key) {
            address.balance = details.balance;
            address.utxos = details.utxos;
        }
        return address;
    });

    return { selectedAddress: { ...selectedAddress }, addresses: nextAddresses };
}
