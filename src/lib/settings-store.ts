class SettingsStore {
    storageKey: string;
    settings: Object;
    constructor(storageKey: string, account: number = 0) {
        this.storageKey = `kasvault:${storageKey}:account${account}`;

        const storedSettings: string = localStorage.getItem(this.storageKey);

        if (storedSettings) {
            this.settings = JSON.parse(storedSettings);
        } else {
            this.settings = {
                receiveAddresses: {},
                lastReceiveIndex: -1,
                changeAddresses: {},
                lastChangeIndex: -1,
                version: 0,
            };
            localStorage.setItem(this.storageKey, JSON.stringify(this.settings));
        }
    }

    setSetting(property, value) {
        this.settings[property] = value;
        localStorage.setItem(this.storageKey, JSON.stringify(this.settings));
    }

    getSetting(property) {
        return this.settings[property];
    }

    /**
     * Returns whether an address is known to have been used in a transaction.
     *
     * @param addressType - 0 for receive addresses, 1 for change addresses
     * @param addressIndex - the derivation index of the address
     */
    isAddressUsed(addressType: number, addressIndex: number): boolean {
        const addresses = this.getAddressSettings(addressType);
        return !!addresses[addressIndex]?.hasTransactions;
    }

    /**
     * Records that an address has been used in a transaction, so the
     * transaction-count API does not need to be checked for it again.
     *
     * @param addressType - 0 for receive addresses, 1 for change addresses
     * @param addressIndex - the derivation index of the address
     * @param address - the address string, kept for readability of the store
     */
    markAddressUsed(addressType: number, addressIndex: number, address: string): void {
        const property = addressType === 0 ? 'receiveAddresses' : 'changeAddresses';
        const addresses = this.getAddressSettings(addressType);
        addresses[addressIndex] = { address, hasTransactions: true };
        this.setSetting(property, addresses);
    }

    private getAddressSettings(addressType: number) {
        const property = addressType === 0 ? 'receiveAddresses' : 'changeAddresses';
        return this.getSetting(property) ?? {};
    }
}

export default SettingsStore;
