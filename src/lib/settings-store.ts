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

/**
 * Device-level settings live in a single generic object per device, so new
 * device settings can be added without introducing more storage keys.
 */
function deviceSettingsKey(storageKey: string): string {
    return `kasvault:${storageKey}:settings`;
}

function readDeviceSettings(storageKey: string): Record<string, unknown> {
    const stored = localStorage.getItem(deviceSettingsKey(storageKey));

    if (stored === null) {
        return {};
    }

    try {
        const parsed = JSON.parse(stored);

        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed;
        }
    } catch (e) {
        // Corrupt settings: start fresh instead of failing
    }

    return {};
}

function writeDeviceSettings(storageKey: string, settings: Record<string, unknown>): void {
    localStorage.setItem(deviceSettingsKey(storageKey), JSON.stringify(settings));
}

function readAccountSetting(storageKey: string, property: string): number | null {
    const account = readDeviceSettings(storageKey)[property];

    if (typeof account !== 'number' || !Number.isInteger(account) || account < 0) {
        return null;
    }

    return account;
}

function writeAccountSetting(storageKey: string, property: string, account: number): void {
    const settings = readDeviceSettings(storageKey);
    settings[property] = account;
    writeDeviceSettings(storageKey, settings);
}

/**
 * Reads the account the selector last displayed on this device, or null when
 * nothing valid was stored. This is what a page reload restores (and previews
 * while discovery runs).
 *
 * @param storageKey - the device's storage key (sha256 of account 0's xpub)
 */
export function readLastDisplayedAccount(storageKey: string): number | null {
    return readAccountSetting(storageKey, 'lastDisplayedAccount');
}

/**
 * Persists the account the selector last displayed on this device, keeping
 * any other device settings stored under the same key.
 *
 * @param storageKey - the device's storage key (sha256 of account 0's xpub)
 * @param account - the account index to remember
 */
export function writeLastDisplayedAccount(storageKey: string, account: number): void {
    writeAccountSetting(storageKey, 'lastDisplayedAccount', account);
}

/**
 * Reads the last account the discovery scan covered (the scan frontier), or
 * null when no scan has been stored yet. A new scan resumes after this
 * account instead of re-checking everything.
 *
 * @param storageKey - the device's storage key (sha256 of account 0's xpub)
 */
export function readLastScannedAccount(storageKey: string): number | null {
    return readAccountSetting(storageKey, 'lastAccount');
}

/**
 * Persists the last account the discovery scan covered, keeping any other
 * device settings stored under the same key.
 *
 * @param storageKey - the device's storage key (sha256 of account 0's xpub)
 * @param account - the highest account index the scan reached
 */
export function writeLastScannedAccount(storageKey: string, account: number): void {
    writeAccountSetting(storageKey, 'lastAccount', account);
}

const REMEMBERED_DEVICE_KEY = 'kasvault:lastDevice';

/**
 * Remembers which device was used last, so the next page load can preview
 * its last account before account discovery finishes.
 *
 * @param storageKey - the device's storage key (sha256 of account 0's xpub)
 */
export function rememberDevice(storageKey: string): void {
    localStorage.setItem(REMEMBERED_DEVICE_KEY, storageKey);
}

/**
 * The storage key of the device used last, or null when no device was
 * remembered yet.
 */
export function readRememberedDevice(): string | null {
    return localStorage.getItem(REMEMBERED_DEVICE_KEY);
}

/**
 * The account the selector should show immediately on load: the last
 * account of the remembered device, or 0 when there is nothing to restore.
 * This is only a preview until discovery confirms the account exists on
 * the current device.
 */
export function readInitialAccount(): number {
    const rememberedDevice = readRememberedDevice();

    if (rememberedDevice === null) {
        return 0;
    }

    return readLastDisplayedAccount(rememberedDevice) ?? 0;
}

/**
 * Decides which account to restore after a page reload: the stored account,
 * but only when it was actually discovered on the device.
 *
 * @param isDiscovered - checks whether an account index exists on the device
 * @param storedAccount - the last account read from storage (or null)
 * @returns the account to load, or null to keep the current one
 */
export function pickRestoredAccount(
    isDiscovered: (account: number) => boolean,
    storedAccount: number | null,
): number | null {
    if (storedAccount === null || !isDiscovered(storedAccount)) {
        return null;
    }

    return storedAccount;
}

export default SettingsStore;
