import SettingsStore, {
    pickRestoredAccount,
    readInitialAccount,
    readLastScannedAccount,
    readLastDisplayedAccount,
    readRememberedDevice,
    rememberDevice,
    writeLastScannedAccount,
    writeLastDisplayedAccount,
} from '../src/lib/settings-store';

// The tests run in a node environment, so provide the browser localStorage
// API the store relies on.
function createLocalStorageMock() {
    const entries = new Map<string, string>();
    return {
        getItem: (key: string) => (entries.has(key) ? entries.get(key) : null),
        setItem: (key: string, value: string) => {
            entries.set(key, String(value));
        },
    };
}

beforeEach(() => {
    (globalThis as any).localStorage = createLocalStorageMock();
});

describe('SettingsStore used-address tracking', () => {
    it('reports an address as unused before it has been marked', () => {
        const store = new SettingsStore('devicekey', 0);

        expect(store.isAddressUsed(0, 0)).toBe(false);
        expect(store.isAddressUsed(1, 0)).toBe(false);
    });

    it('marks a receive address as used', () => {
        const store = new SettingsStore('devicekey', 0);

        store.markAddressUsed(0, 3, 'kaspa:receive3');

        expect(store.isAddressUsed(0, 3)).toBe(true);
    });

    it('persists the used mark across store instances', () => {
        const store = new SettingsStore('devicekey', 0);
        store.markAddressUsed(0, 3, 'kaspa:receive3');

        const reloaded = new SettingsStore('devicekey', 0);

        expect(reloaded.isAddressUsed(0, 3)).toBe(true);
    });

    it('keeps change-address marks separate from receive-address marks', () => {
        const store = new SettingsStore('devicekey', 0);

        store.markAddressUsed(1, 2, 'kaspa:change2');

        expect(store.isAddressUsed(1, 2)).toBe(true);
        expect(store.isAddressUsed(0, 2)).toBe(false);
    });

    it('tracks used marks per index', () => {
        const store = new SettingsStore('devicekey', 0);

        store.markAddressUsed(0, 3, 'kaspa:receive3');

        expect(store.isAddressUsed(0, 3)).toBe(true);
        expect(store.isAddressUsed(0, 0)).toBe(false);
        expect(store.isAddressUsed(0, 4)).toBe(false);
    });

    it('keeps settings of different accounts separate', () => {
        const account0 = new SettingsStore('devicekey', 0);
        account0.markAddressUsed(0, 1, 'kaspa:receive1');

        const account1 = new SettingsStore('devicekey', 1);

        expect(account1.isAddressUsed(0, 1)).toBe(false);
    });
});

describe('last displayed account persistence', () => {
    it('returns null when no settings were stored', () => {
        expect(readLastDisplayedAccount('devicekey')).toBeNull();
    });

    it('round-trips the stored account inside the generic settings object', () => {
        writeLastDisplayedAccount('devicekey', 3);

        expect(readLastDisplayedAccount('devicekey')).toBe(3);
        expect(
            JSON.parse((globalThis as any).localStorage.getItem('kasvault:devicekey:settings')),
        ).toEqual({ lastDisplayedAccount: 3 });
    });

    it('preserves other device settings stored under the same key', () => {
        (globalThis as any).localStorage.setItem(
            'kasvault:devicekey:settings',
            JSON.stringify({ someSetting: 'keep me' }),
        );

        writeLastDisplayedAccount('devicekey', 3);

        expect(readLastDisplayedAccount('devicekey')).toBe(3);
        expect(
            JSON.parse((globalThis as any).localStorage.getItem('kasvault:devicekey:settings')),
        ).toEqual({ someSetting: 'keep me', lastDisplayedAccount: 3 });
    });

    it('returns null when the stored settings are corrupt', () => {
        (globalThis as any).localStorage.setItem('kasvault:devicekey:settings', 'abc');
        expect(readLastDisplayedAccount('devicekey')).toBeNull();

        (globalThis as any).localStorage.setItem(
            'kasvault:devicekey:settings',
            '{"lastDisplayedAccount": -1}',
        );
        expect(readLastDisplayedAccount('devicekey')).toBeNull();

        (globalThis as any).localStorage.setItem(
            'kasvault:devicekey:settings',
            '{"lastDisplayedAccount": 2.5}',
        );
        expect(readLastDisplayedAccount('devicekey')).toBeNull();

        (globalThis as any).localStorage.setItem(
            'kasvault:devicekey:settings',
            '{"lastDisplayedAccount": "3"}',
        );
        expect(readLastDisplayedAccount('devicekey')).toBeNull();

        (globalThis as any).localStorage.setItem('kasvault:devicekey:settings', '[1, 2]');
        expect(readLastDisplayedAccount('devicekey')).toBeNull();
    });

    it('does not share the last displayed account between devices', () => {
        writeLastDisplayedAccount('deviceA', 3);

        expect(readLastDisplayedAccount('deviceB')).toBeNull();
    });
});

describe('last scanned account (frontier) persistence', () => {
    it('returns null when no frontier was stored', () => {
        expect(readLastScannedAccount('devicekey')).toBeNull();
    });

    it('round-trips the scanned account', () => {
        writeLastScannedAccount('devicekey', 5);

        expect(readLastScannedAccount('devicekey')).toBe(5);
    });

    it('returns null when the stored frontier is corrupt', () => {
        (globalThis as any).localStorage.setItem(
            'kasvault:devicekey:settings',
            '{"lastAccount": "x"}',
        );
        expect(readLastScannedAccount('devicekey')).toBeNull();
    });

    it('keeps the frontier separate from the last displayed account', () => {
        writeLastDisplayedAccount('devicekey', 3);
        writeLastScannedAccount('devicekey', 5);

        expect(readLastDisplayedAccount('devicekey')).toBe(3);
        expect(readLastScannedAccount('devicekey')).toBe(5);

        writeLastScannedAccount('devicekey', 6);

        expect(readLastDisplayedAccount('devicekey')).toBe(3);
        expect(readLastScannedAccount('devicekey')).toBe(6);
    });
});

describe('remembered device', () => {
    it('returns null when no device was remembered', () => {
        expect(readRememberedDevice()).toBeNull();
    });

    it('round-trips the remembered device storage key', () => {
        rememberDevice('devicekey');

        expect(readRememberedDevice()).toBe('devicekey');
    });
});

describe('pickRestoredAccount', () => {
    it('restores the stored account when it was discovered', () => {
        const discovered = new Set([0, 1, 2, 3]);

        expect(pickRestoredAccount((candidate) => discovered.has(candidate), 3)).toBe(3);
    });

    it('does not restore an account that was not discovered', () => {
        const discovered = new Set([0, 1, 2]);

        expect(pickRestoredAccount((candidate) => discovered.has(candidate), 5)).toBeNull();
    });

    it('restores nothing when no account was stored', () => {
        const discovered = new Set([0, 1]);

        expect(pickRestoredAccount((candidate) => discovered.has(candidate), null)).toBeNull();
    });
});

describe('initial account preview', () => {
    it('returns 0 when no device was remembered', () => {
        expect(readInitialAccount()).toBe(0);
    });

    it('returns the last account of the remembered device', () => {
        rememberDevice('devicekey');
        writeLastDisplayedAccount('devicekey', 3);

        expect(readInitialAccount()).toBe(3);
    });

    it('returns 0 when the remembered device has no last account', () => {
        rememberDevice('devicekey');

        expect(readInitialAccount()).toBe(0);
    });

    it('returns 0 when the remembered device has a corrupt stored account', () => {
        rememberDevice('devicekey');
        (globalThis as any).localStorage.setItem(
            'kasvault:devicekey:settings',
            '{"lastDisplayedAccount": -2}',
        );

        expect(readInitialAccount()).toBe(0);
    });

    it('previews the account of the device that was used last', () => {
        rememberDevice('deviceA');
        writeLastDisplayedAccount('deviceA', 3);
        writeLastDisplayedAccount('deviceB', 7);

        expect(readInitialAccount()).toBe(3);

        rememberDevice('deviceB');

        expect(readInitialAccount()).toBe(7);
    });
});
