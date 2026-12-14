import SettingsStore from '../src/lib/settings-store';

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
