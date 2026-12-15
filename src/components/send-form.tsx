'use client';

import {
    Anchor,
    Button,
    Checkbox,
    Divider,
    Group,
    TextInput,
    Modal,
    Stack,
    Text,
    NumberInput,
    UnstyledButton,
    Tooltip,
    Loader,
} from '@mantine/core';
import { useTimeout, useDisclosure, useViewportSize } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';

import { useState, useEffect, useRef } from 'react';
import {
    createTransaction,
    sendAmount,
    selectUtxos,
    // fetchFeeRate,
    SendAmountResult,
    fetchAddressBalance,
    getAddress,
} from '../lib/ledger';
import { describeLedgerError } from '../lib/ledger-transport';
import { findUnusedChangeAddress } from '../lib/change-address';
import AddressText from '../components/address-text';
import { useForm } from '@mantine/form';
import KaspaBIP32 from '../lib/bip32';
import SettingsStore from '../lib/settings-store';
import { kasToSompi, sompiToKas, NETWORK_UTXO_LIMIT } from '../lib/kaspa-util';
import { IMempoolEntry } from '../lib/kaspa-rpc';
import { IconInfoCircle, IconShield, IconShieldCheckFilled } from '@tabler/icons-react';

interface SendFormProps {
    // TODO: set correct typing
    addressContext?: any;
    bip32?: KaspaBIP32;
    userSettings?: SettingsStore;
    mempoolEntryToReplace?: IMempoolEntry;
    onSuccess?: (result: SendAmountResult) => void;
}

export default function SendForm(props: SendFormProps) {
    const [confirming, setConfirming] = useState(false);
    const [minimumFee, setMinimumFee] = useState<number>(0);
    const [amountDescription, setAmountDescription] = useState<string>();
    const [selectedUtxos, setSelectedUtxos] = useState([]);

    const [canSendAmount, setCanSendAmount] = useState(false);
    const [changeAddress, setChangeAddress] = useState<string>();
    const [changeAddressLoading, setChangeAddressLoading] = useState(false);
    const [verifyingChangeAddress, setVerifyingChangeAddress] = useState(false);
    const [changeAddressVerified, setChangeAddressVerified] = useState(false);
    const [changeRequired, setChangeRequired] = useState(false);
    const [changeAmountSompi, setChangeAmountSompi] = useState(0);
    const compoundRef = useRef(false);

    const [changeAddressIndex, setChangeAddressIndex] = useState(0);
    // const [currFeeRate, setCurrFeeRate] = useState<IFeeEstimate | null>(null);

    const [isSuccessModalOpen, { open: openSuccessModal, close: closeSuccessModal }] =
        useDisclosure();

    const deviceType = new URLSearchParams(window.location.search).get('deviceType');
    const { width: viewportWidth } = useViewportSize();

    const form = useForm({
        initialValues: {
            amount: undefined,
            sendTo: '',
            includeFeeInAmount: false,
            manualFee: false,
            fee: 0,
            useChangeAddress: true,
            sentAmount: '',
            sentTo: '',
            sentTxId: '',
            sentChangeAddress: '',
            sentChangeAmount: 0,
            replacedTxId: '',
        },
        validate: {
            amount: (value) => (!(Number(value) > 0) ? 'Amount must be greater than 0' : null),
            fee: (value) =>
                form.values.manualFee && value < minimumFee
                    ? 'Fee must be at least ' + minimumFee
                    : null,
            sendTo: (value) => (!/^kaspa\:[a-z0-9]{61,63}$/.test(value) ? 'Invalid address' : null),
        },
        validateInputOnBlur: true,
    });

    const resetState = (resetAllValues = false) => {
        // Reset setup
        setConfirming(false);
        setMinimumFee(0);
        let baseValues = { amount: '', sendTo: '', includeFeeInAmount: false };

        if (resetAllValues) {
            form.setValues({
                sentTo: '',
                sentTxId: '',
                sentAmount: '',
                sentChangeAddress: '',
                sentChangeAmount: 0,
                ...baseValues,
            });
        } else {
            form.setValues(baseValues);
        }
    };

    const cleanupOnSuccess = (result: SendAmountResult) => {
        const targetAmount = form.values.includeFeeInAmount
            ? (Number(form.values.amount) - Number(form.values.fee)).toFixed(8)
            : form.values.amount;

        // The change address counts as used only when the transaction actually
        // created a change output: checkbox on, change required, address found
        const usedChangeAddress = form.values.useChangeAddress && changeRequired && !!changeAddress;
        const lastIndex = changeAddressIndex;

        form.setValues({
            sentTo: form.values.sendTo,
            sentTxId: result.transactionId,
            replacedTxId: result.replacedTransactionId || '',
            sentAmount: targetAmount,
            // Capture the change details for the success modal before the
            // change-address state advances to the next index below
            sentChangeAddress: usedChangeAddress ? changeAddress : '',
            sentChangeAmount: usedChangeAddress ? sompiToKas(changeAmountSompi) : 0,
            fee: 0,
            manualFee: false,
        });

        openSuccessModal();

        resetState();

        if (usedChangeAddress && lastIndex >= 0) {
            // The change address received change in the transaction we just
            // sent: it is used, whether or not a balance check would show it
            // (the change output can be spent again before the next load).
            props.userSettings?.markAddressUsed(1, lastIndex, changeAddress);
            props.userSettings?.setSetting('lastChangeIndex', lastIndex);

            // Advance to the next change address so subsequent sends don't
            // reuse the one that just received change
            const nextIndex = lastIndex + 1;
            const nextAddress = props.bip32?.getAddress(1, nextIndex);
            if (nextAddress) {
                setChangeAddress(nextAddress);
                setChangeAddressIndex(nextIndex);
                setChangeAddressVerified(false);
            }
        }

        props.onSuccess?.(result);
    };

    useEffect(() => {
        if (compoundRef.current && canSendAmount) {
            compoundRef.current = false;
            signAndSend();
        }
    }, [canSendAmount]);

    useEffect(() => {
        // Reset the per-source-address form fields, but keep the change
        // address: it is derived from the account-level bip32, so switching
        // receive addresses within the same account does not change it.
        // Switching accounts unmounts this form (setSelectedAddress(null)),
        // so there is no stale cross-account state to clear.
        resetState();
    }, [props.addressContext]);

    useEffect(() => {
        if (!form.values.useChangeAddress) {
            setChangeAddress(undefined);
            setChangeAddressVerified(false);
            return;
        }

        // Only look for a change address when the transaction actually needs
        // one. Before details are entered changeRequired is false, so no scan
        // runs and no "Finding unused change address" loader shows.
        if (!changeRequired) {
            return;
        }

        (async () => {
            const bip32 = props.bip32;
            if (!bip32) return;
            setChangeAddressLoading(true);

            // Floor the scan past every change address already assigned as
            // change: a just-used change address can still report zero balance
            // while its transaction is unconfirmed, so scanning from 0 could
            // re-pick it.
            const lastChangeIndex = props.userSettings?.getSetting('lastChangeIndex') ?? -1;
            const startIndex = Math.max(0, lastChangeIndex + 1);

            const { address, index } = await findUnusedChangeAddress(
                (i) => bip32.getAddress(1, i),
                async (addr) => Number((await fetchAddressBalance(addr)).balance),
                startIndex,
            );

            setChangeAddress(address);
            setChangeAddressIndex(index);
            // Only clear the verified badge when the change address actually
            // changed: re-discovering the same unused address (e.g. after
            // switching receive addresses within the same account, or re-running
            // when changeRequired toggles) keeps its on-device verification.
            if (address !== changeAddress) {
                setChangeAddressVerified(false);
            }
            setChangeAddressLoading(false);
        })();
    }, [form.values.useChangeAddress, changeRequired]);

    useEffect(() => {
        if (props.mempoolEntryToReplace) {
            // Prefill the transactions when the mempool entry changes
            form.setValues({
                sendTo: props.mempoolEntryToReplace.transaction.outputs[0].verboseData
                    .scriptPublicKeyAddress,
                amount: sompiToKas(
                    Number(props.mempoolEntryToReplace.transaction.outputs[0].value),
                ),
                manualFee: true,
                fee: sompiToKas(Number(props.mempoolEntryToReplace.fee)),
            });
        }
    }, [props.mempoolEntryToReplace]);

    useEffect(() => {
        // Whenever any of fields change, we calculate the fees
        calcFee(
            form.values.sendTo,
            form.values.amount,
            form.values.includeFeeInAmount,
            form.values.manualFee,
        );
    }, [
        form.values.sendTo,
        form.values.amount,
        form.values.includeFeeInAmount,
        form.values.manualFee,
        form.values.fee,
    ]);

    // TODO: handle fee rate estimation
    // useEffect(() => {
    //     // Fee Rate interval
    //     fetchFeeRate().then((rate) => setCurrFeeRate(rate.estimate));
    //     const feeRateInterval = setInterval(async () => {
    //         const rate = await fetchFeeRate();
    //         console.info('rate', rate);
    //         setCurrFeeRate(rate.estimate);
    //     }, 5000);

    //     return () => {
    //         clearInterval(feeRateInterval);
    //     };
    // }, []);

    const { start: simulateConfirmation } = useTimeout((args) => {
        // Hide when ledger confirms
        const notifId = args[0];

        notifications.hide(notifId);

        cleanupOnSuccess({
            transactionId: 'c130ca7a3edeeeb2dc0130a8bac188c040415dc3ef2265d541336334c3c75f00',
        });
    }, 3000);

    const verifyChangeAddress = async (): Promise<boolean> => {
        const notifId = notifications.show({
            title: 'Action Required',
            message: 'Please verify the change address on your device',
            loading: true,
            autoClose: false,
        });

        try {
            const accountPath = props.addressContext.derivationPath.split('/')[2];
            const derivationPath = `44'/111111'/${accountPath}/1/${changeAddressIndex}`;
            const { address } = await getAddress(derivationPath, true);

            if (address === changeAddress) {
                notifications.hide(notifId);
                notifications.show({
                    title: 'Success',
                    message: 'Change address verified!',
                });
                return true;
            } else {
                notifications.hide(notifId);
                notifications.show({
                    title: 'Address not verified',
                    message: 'Address does not match',
                });
                return false;
            }
        } catch (e) {
            notifications.hide(notifId);
            if (e.statusText === 'CONDITIONS_OF_USE_NOT_SATISFIED' && e.message) {
                notifications.show({
                    title: 'Address not verified',
                    message: e.message,
                });
            } else {
                console.error(e);
                notifications.show({
                    title: 'Address not verified',
                    message: describeLedgerError(e) ?? 'Failed to verify address on the device',
                    color: 'red',
                });
            }

            return false;
        }
    };

    const verifyChangeAddressOnDemand = async () => {
        setVerifyingChangeAddress(true);
        try {
            const verified = await verifyChangeAddress();
            setChangeAddressVerified(verified);
        } finally {
            setVerifyingChangeAddress(false);
        }
    };

    const signAndSend = async () => {
        setConfirming(true);
        const notifId = notifications.show({
            title: 'Confirming',
            message: `Review and Confirm the transaction in your Ledger`,
            loading: true,
            autoClose: false,
        });

        if (deviceType == 'demo') {
            simulateConfirmation(notifId);
        } else if (deviceType == 'usb' || deviceType == 'bluetooth') {
            try {
                const { tx } = createTransaction(
                    kasToSompi(Number(form.values.amount)),
                    form.values.sendTo,
                    selectedUtxos,
                    props.addressContext.derivationPath,
                    form.values.useChangeAddress ? changeAddress : props.addressContext.address,
                    form.values.useChangeAddress
                        ? `44'/111111'/${
                              props.addressContext.derivationPath.split('/')[2]
                          }/1/${changeAddressIndex}`
                        : props.addressContext.derivationPath,
                    form.values.includeFeeInAmount,
                    kasToSompi(form.values.fee),
                );

                const result: SendAmountResult = await sendAmount(
                    tx,
                    deviceType,
                    props.mempoolEntryToReplace?.transaction.verboseData?.transactionId,
                );

                cleanupOnSuccess(result);
            } catch (e) {
                console.error(e);

                if (e.statusCode == 0xb005 && props.addressContext.utxos.length > 15) {
                    // This is probably a Nano S
                    const maxCompoundableAmount = sompiToKas(
                        props.addressContext.utxos.slice(0, 15).reduce((acc, utxo) => {
                            return acc + utxo.amount;
                        }, 0),
                    );
                    notifications.show({
                        title: 'Error',
                        color: 'red',
                        message: `You have too many UTXOs to send this amount. Please compound first by sending KAS to your address. Maximum sendable without compounding (including fee): ${maxCompoundableAmount}`,
                        autoClose: false,
                        loading: false,
                    });
                } else {
                    notifications.show({
                        title: 'Error',
                        color: 'red',
                        message: describeLedgerError(e) ?? e.message,
                        loading: false,
                    });
                }

                setConfirming(false);
            } finally {
                notifications.hide(notifId);
            }
        }
    };

    const calcFee = (sendTo, amount, includeFeeInAmount, manualFee) => {
        setAmountDescription('');

        if (amount && sendTo) {
            let calculatedFee = 0;
            const requiredFee = manualFee ? form.values.fee : 0;

            const {
                hasEnough,
                utxos,
                fee: feeCalcResult,
                total: utxoTotalAmount,
            } = selectUtxos(
                kasToSompi(amount),
                props.addressContext.utxos,
                includeFeeInAmount,
                kasToSompi(requiredFee),
            );

            if (utxos.length > NETWORK_UTXO_LIMIT) {
                const maxCompoundableAmount = sompiToKas(
                    utxos.slice(0, NETWORK_UTXO_LIMIT).reduce((acc, utxo) => {
                        return acc + utxo.amount;
                    }, 0),
                );
                notifications.show({
                    title: 'Error',
                    color: 'red',
                    message: `You have too many UTXOs to send this amount. Please compound first by sending KAS to your address. Maximum sendable without compounding (including fee): ${maxCompoundableAmount}`,
                    autoClose: false,
                    loading: false,
                });
                setChangeRequired(false);
                setChangeAmountSompi(0);
                setCanSendAmount(false);
            } else if (hasEnough) {
                let changeAmount = utxoTotalAmount - kasToSompi(amount);
                if (!includeFeeInAmount) {
                    changeAmount -= feeCalcResult;
                }

                let expectedFee = feeCalcResult;
                // The change is added to the fee if it's less than 0.0001 KAS
                console.info('changeAmount', changeAmount);
                if (changeAmount < 10000) {
                    console.info(`Adding dust change ${changeAmount} sompi to fee`);
                    expectedFee += changeAmount;
                }

                // A change output is only created when the remainder is at least
                // 0.0001 KAS (same rule as createTransaction); below that the dust
                // is added to the fee and the transaction has a single output
                setChangeRequired(changeAmount >= 10000);
                setChangeAmountSompi(changeAmount);

                calculatedFee = sompiToKas(expectedFee);
                const afterFeeDisplay = sompiToKas(kasToSompi(amount) - expectedFee);
                setCanSendAmount(true);
                setSelectedUtxos(utxos);
                if (includeFeeInAmount) {
                    setAmountDescription(`Amount after fee: ${afterFeeDisplay}`);
                }
            } else {
                setChangeRequired(false);
                setChangeAmountSompi(0);
                setCanSendAmount(false);
                setSelectedUtxos([]);
            }

            if (minimumFee !== calculatedFee) {
                setMinimumFee(calculatedFee);
            }

            if (!form.values.manualFee) {
                form.setValues({ fee: calculatedFee });
            }
        } else {
            setMinimumFee(0);
            setChangeRequired(false);
            setChangeAmountSompi(0);
            setCanSendAmount(false);
            setAmountDescription('');
        }
    };

    const setMaxAmount = () => {
        const total = props.addressContext.utxos.reduce((acc, utxo) => {
            return acc + utxo.amount;
        }, 0);

        form.setValues({
            amount: sompiToKas(total),
            includeFeeInAmount: true,
        });
    };

    return (
        <>
            <Stack {...props}>
                <TextInput
                    label='Send to Address'
                    placeholder='Address'
                    {...form.getInputProps('sendTo')}
                    disabled={confirming}
                    required
                />

                <NumberInput
                    label='Amount in KAS'
                    placeholder='0'
                    min={0}
                    decimalScale={8}
                    step={0.00000001}
                    disabled={confirming}
                    required
                    {...form.getInputProps('amount')}
                    rightSectionWidth={'3rem'}
                    rightSection={
                        <UnstyledButton aria-label='Set Max Amount' onClick={setMaxAmount}>
                            <Text size='0.8rem' c={'brand'}>
                                MAX
                            </Text>
                        </UnstyledButton>
                    }
                    inputWrapperOrder={['label', 'input', 'description', 'error']}
                    description={amountDescription}
                />

                <Group justify='space-between'>
                    <Checkbox
                        {...form.getInputProps('includeFeeInAmount', { type: 'checkbox' })}
                        label='Include fee in amount'
                        disabled={confirming}
                    />

                    <Group>
                        {/* {canSendAmount && currFeeRate?.normalBucket?.[0]?.feerate > 1 ? (
                            <Tooltip label='Higher network fee rate detected. Consider raising transaction fee.'>
                                <IconAlertCircle color='red' />
                            </Tooltip>
                        ) : null} */}

                        <Checkbox
                            {...form.getInputProps('manualFee', { type: 'checkbox' })}
                            label='Set fee manually'
                            disabled={confirming}
                        />
                    </Group>
                </Group>

                <Group justify='space-between'>
                    <Text fw={700}>Fee:</Text>
                    {form.values.manualFee ? (
                        <NumberInput
                            placeholder='0'
                            min={0}
                            decimalScale={8}
                            disabled={confirming}
                            required
                            {...form.getInputProps('fee')}
                            inputWrapperOrder={['label', 'input', 'description', 'error']}
                        />
                    ) : (
                        <Text>{minimumFee > 0 ? minimumFee : '-'}</Text>
                    )}
                </Group>

                <Divider />

                <Group justify='space-between' align='center'>
                    <Checkbox
                        {...form.getInputProps('useChangeAddress', { type: 'checkbox' })}
                        label='Use change address'
                        disabled={confirming || changeAddressLoading}
                    />

                    {form.values.useChangeAddress && changeAddress && changeRequired && (
                        <Button
                            size='xs'
                            variant='default'
                            onClick={verifyChangeAddressOnDemand}
                            disabled={confirming || changeAddressLoading || verifyingChangeAddress}
                            rightSection={
                                changeAddressVerified ? (
                                    <IconShieldCheckFilled style={{ color: 'green' }} size={16} />
                                ) : (
                                    <IconShield size={16} />
                                )
                            }
                        >
                            Verify on Device
                        </Button>
                    )}
                </Group>

                {form.values.useChangeAddress && changeAddress && changeRequired && (
                    <Text size='sm' style={{ overflowWrap: 'break-word' }}>
                        Change will be sent to: <AddressText address={changeAddress} />
                    </Text>
                )}

                {form.values.useChangeAddress && canSendAmount && !changeRequired && (
                    <Text size='sm'>No change address for this transaction</Text>
                )}

                {changeAddressLoading && (
                    <Group>
                        <Loader size='xs' />
                        <Text size='sm'>Finding unused change address...</Text>
                    </Group>
                )}

                <Button
                    fullWidth
                    onClick={signAndSend}
                    disabled={
                        confirming ||
                        !canSendAmount ||
                        !form.isValid() ||
                        (form.values.useChangeAddress && changeAddressLoading)
                    }
                >
                    Sign with Ledger and Send {form.isValid()}
                </Button>

                {/* Compound button temporarily hidden; kept for future re-enable */}
                {false && (
                    <Button
                        fullWidth
                        variant='default'
                        onClick={() => {
                            const compoundableUtxos = props.addressContext.utxos.slice(
                                0,
                                NETWORK_UTXO_LIMIT,
                            );
                            const compoundAmount = sompiToKas(
                                compoundableUtxos.reduce((acc, utxo) => acc + utxo.amount, 0),
                            );

                            compoundRef.current = true;
                            form.setValues({
                                sendTo: props.addressContext.address,
                                amount: compoundAmount,
                                includeFeeInAmount: true,
                            });
                        }}
                        disabled={confirming}
                    >
                        <Group justify='center'>
                            Compound
                            <Tooltip label='Consolidate UTXOs by sending the max amount allowed back to the same address'>
                                <IconInfoCircle style={{ cursor: 'help' }} />
                            </Tooltip>
                        </Group>
                    </Button>
                )}
            </Stack>
            <Modal
                centered
                withCloseButton={false}
                opened={isSuccessModalOpen}
                onClose={closeSuccessModal}
                size={viewportWidth > 700 ? 'auto' : 'md'}
            >
                <Stack align='center'>
                    <Text size='lg' c='brand'>
                        Sent!
                    </Text>

                    <Text fw={600}>Transaction ID</Text>

                    <Anchor
                        href={`https://kaspa.stream/transactions/${form.values.sentTxId}`}
                        target='_blank'
                        c='brand'
                        w={'calc(var(--modal-size) - 6rem)'}
                        style={{ overflowWrap: 'break-word' }}
                    >
                        {form.values.sentTxId}
                    </Anchor>

                    <Text component='h2' fw={600}>
                        Sent {form.values.sentAmount} KAS to
                    </Text>

                    <Text
                        w={'calc(var(--modal-size) - 6rem)'}
                        style={{ overflowWrap: 'break-word' }}
                    >
                        <AddressText address={form.values.sentTo} />
                    </Text>

                    {form.values.sentChangeAddress && (
                        <>
                            <Text fw={600}>Change {form.values.sentChangeAmount} KAS sent to</Text>
                            <Text
                                w={'calc(var(--modal-size) - 6rem)'}
                                style={{ overflowWrap: 'break-word' }}
                            >
                                <AddressText address={form.values.sentChangeAddress} />
                            </Text>
                        </>
                    )}

                    <Button onClick={closeSuccessModal}>Close</Button>
                </Stack>
            </Modal>
        </>
    );
}
