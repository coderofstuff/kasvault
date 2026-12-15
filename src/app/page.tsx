'use client';

import styles from './page.module.css';
import { initTransport, getAppAndVersion } from '../lib/ledger';
import { describeLedgerError } from '../lib/ledger-transport';
import { useNavigate } from 'react-router-dom';

import { notifications } from '@mantine/notifications';

import {
    Alert,
    Anchor,
    Button,
    Checkbox,
    Group,
    Image,
    List,
    ListItem,
    Modal,
    Paper,
    Stack,
    Text,
} from '@mantine/core';
import { TransportOpenUserCancelled } from '@ledgerhq/errors';
import { IconUsb, IconBluetooth, IconInfoCircle } from '@tabler/icons-react';

import Header from '../components/header';
import { useViewportSize } from '@mantine/hooks';
import { useEffect, useState } from 'react';

async function getAppData(navigate, deviceType = 'usb') {
    if (deviceType === 'demo') {
        return navigate(`/wallet?deviceType=${deviceType}`, { replace: true });
    }

    if (deviceType !== 'usb' && deviceType !== 'bluetooth') {
        throw new Error(`Invalid device type: ${deviceType} - must be "usb" or "bluetooth"`);
    }

    try {
        /**
         * @type {Transport}
         */
        const transport = await initTransport(deviceType);
        const { name } = await getAppAndVersion(transport);

        if (name == 'Kaspa') {
            return navigate(`/wallet?deviceType=${deviceType}`, { replace: true });
        } else {
            notifications.show({
                title: 'Action Required',
                message: 'Please open the Kaspa app on your device.',
            });
        }
    } catch (e) {
        if (e instanceof TransportOpenUserCancelled) {
            notifications.show({
                title: 'Action Required',
                message:
                    'WebUSB is not supported in this browser. Please use a compatible browser.',
            });
        } else {
            console.error(e);
            if (e.message) {
                notifications.show({
                    title: 'Action Required',
                    message: describeLedgerError(
                        e,
                        `Could not interact with the Ledger device: ${e.message}`,
                    ),
                });
            } else {
                notifications.show({
                    title: 'Action Required',
                    message: `Could not interact with the Ledger device.`,
                });
            }
        }
    }
}

const WHITELIST = [
    'kasvault.io',
    'preview.kasvault.io',
    'privatepreview.kasvault.io',
    'kasvault.vercel.app',
    'bluetooth.kasvault.io',
];

export default function Home() {
    const navigate = useNavigate();
    const { width } = useViewportSize();
    const [siteHostname, setSiteHostname] = useState('INVALID SITE');
    const [isShowDemo, setIsShowDemo] = useState(false);
    const [announcementOpen, setAnnouncementOpen] = useState(
        () => !localStorage.getItem('kasvault:advisory-dismissed'),
    );
    const [dontShowAgain, setDontShowAgain] = useState(false);

    const closeAnnouncement = () => {
        if (dontShowAgain) {
            localStorage.setItem('kasvault:advisory-dismissed', 'true');
        }
        setAnnouncementOpen(false);
    };

    useEffect(() => {
        if (window.location.hostname === 'localhost') {
            setSiteHostname('http://localhost:3000');
        } else {
            for (const currentWhitelist of WHITELIST) {
                if (window.location.hostname === currentWhitelist) {
                    setSiteHostname(`https://${window.location.hostname}`);
                    break;
                }
            }
        }

        setIsShowDemo(
            window.location.hostname === 'preview.kasvault.io' ||
                window.location.search.includes('demo'),
        );
    }, []);

    const smallStyles = width <= 48 * 16 ? { fontSize: '1rem' } : {};

    const demoButton = isShowDemo ? (
        <Stack
            className={styles.card}
            onClick={() => {
                getAppData(navigate, 'demo');
            }}
            align='center'
        >
            <h2>
                <Group style={smallStyles}>
                    <IconBluetooth style={smallStyles} /> Go to Demo Mode <span>-&gt;</span>
                </Group>
            </h2>
            <Text>(Replaced with bluetooth in the future)</Text>
        </Stack>
    ) : (
        <Stack
            className={styles.card}
            onClick={() => {
                getAppData(navigate, 'bluetooth');
            }}
            align='center'
        >
            <h3>
                <Group style={smallStyles}>
                    <IconBluetooth style={smallStyles} /> Connect with Bluetooth
                    <span>-&gt;</span>
                </Group>
            </h3>
            <Text>Nano X, Stax and Flex</Text>
        </Stack>
    );

    return (
        <Stack className={styles.main}>
            <Header>
                <div>
                    Verify URL is{width <= 465 ? <br /> : <>&nbsp;</>}
                    <code>{siteHostname}</code>
                </div>
            </Header>

            <Group className={styles.center}>
                <Image
                    className={styles.logo}
                    src='/kasvault-full-stk.svg'
                    alt='KasVault'
                    width={180}
                    height={180}
                />
            </Group>

            <Group>
                {demoButton}

                <Stack
                    className={styles.card}
                    onClick={() => {
                        getAppData(navigate, 'usb');
                    }}
                    align='center'
                >
                    <h3>
                        <Group style={smallStyles}>
                            <IconUsb /> Connect with USB <span>-&gt;</span>
                        </Group>
                    </h3>

                    <Text>All Ledger devices</Text>
                </Stack>
            </Group>

            <Alert color='gray' w='100%' mt='auto' p='xs' style={{ borderRadius: 0 }}>
                <Group justify='center' gap='xs' wrap='nowrap'>
                    <IconInfoCircle size={16} />
                    <Text>
                        Kaspa is also officially supported in{' '}
                        <Anchor
                            href='https://support.ledger.com/article/12665738333853-zd'
                            target='_blank'
                            rel='noopener'
                        >
                            Ledger Wallet
                        </Anchor>
                    </Text>
                </Group>
            </Alert>

            <Modal
                centered
                opened={announcementOpen}
                onClose={closeAnnouncement}
                title='Advisory'
                size='lg'
            >
                <Stack gap='sm'>
                    <Text>
                        Please be aware of Ledger's Security update affecting the Kaspa app at{' '}
                        <Anchor
                            href='https://x.com/Ledger/status/2131432810787283039'
                            target='_blank'
                            rel='noopener'
                            style={{ overflowWrap: 'break-word' }}
                        >
                            https://x.com/Ledger/status/2131432810787283039
                        </Anchor>{' '}
                        and take action if necessary.
                    </Text>
                    <Text>
                        It affects you if you have reused the same address multiple times whether
                        you used Ledger Wallet or KasVault.
                    </Text>
                    <Text>Accounts that have only received are not at risk.</Text>
                    <Text>Here's what to do from Ledger's post:</Text>
                    <Paper
                        p='md'
                        radius='sm'
                        style={{
                            borderLeft: '3px solid #49EACB',
                            background: 'rgba(73, 234, 203, 0.06)',
                        }}
                    >
                        <List type='ordered'>
                            <ListItem>
                                Open Ledger Wallet, connect your device and go to My Ledger.
                            </ListItem>
                            <ListItem>
                                Install the Ledger OS update when prompted and check on your device
                                screen that it is genuine.
                            </ListItem>
                            <ListItem>
                                After updating, reinstall your device apps from My Ledger and verify
                                that each is running the latest version.
                            </ListItem>
                            <ListItem>
                                If you have signed many transactions from the same address using an
                                affected device app, move those funds to a new account after
                                updating, as described in our earlier guidance:{' '}
                                <Anchor
                                    href='https://x.com/Ledger/status/2131323321278943706'
                                    target='_blank'
                                    rel='noopener'
                                    style={{ overflowWrap: 'break-word' }}
                                >
                                    https://x.com/Ledger/status/2131323321278943706
                                </Anchor>
                            </ListItem>
                        </List>
                    </Paper>
                    <Checkbox
                        label="Don't show this again"
                        checked={dontShowAgain}
                        onChange={(e) => setDontShowAgain(e.currentTarget.checked)}
                    />
                    <Group justify='flex-end'>
                        <Button onClick={closeAnnouncement}>Close</Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
