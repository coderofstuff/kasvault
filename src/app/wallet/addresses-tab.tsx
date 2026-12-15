'use client';

import AddressText from '../../components/address-text';
import styles from './addresses-tab.module.css';
import {
    Badge,
    Box,
    Divider,
    Group,
    Loader,
    ScrollArea,
    Stack,
    Table,
    Text,
    Tooltip,
    UnstyledButton,
} from '@mantine/core';
import { IconCircleX, IconArrowLeftRight, IconInfoCircle } from '@tabler/icons-react';
import { useEffect } from 'react';
import { IAddressData, ISelectedAddress } from './types';

interface IAddressesTabProps {
    containerWidth: number;
    containerHeight: number;
    setActiveTab: (tabName: string) => void;
    setSelectedAddress: (selectedAddress: ISelectedAddress) => void;
    selectedAddress?: ISelectedAddress;
    // TODO: Set correct type
    addresses: IAddressData[];
}

export default function AddressesTab(props: IAddressesTabProps) {
    const width = props.containerWidth;

    const onRowClick = (row: ISelectedAddress) => {
        props.setSelectedAddress(row);
        props.setActiveTab('overview');
    };

    const rows = (props.addresses || []).map((row) => {
        if (row.address === props.selectedAddress?.address) {
            return null;
        }

        return (
            <Table.Tr
                key={row.key}
                maw={'100%'}
                onClick={() => {
                    onRowClick(row);
                }}
            >
                <Table.Td>
                    <Stack className={styles.small} justify='space-between'>
                        <Text component='div' className={styles.address} w={width - 40}>
                            <Group wrap='nowrap'>
                                <AddressText address={row.address} />
                                {row.hasTransactions && (
                                    <Tooltip label='This address has been used to receive or send KAS'>
                                        <Badge
                                            variant='outline'
                                            color='orange'
                                            leftSection={<IconInfoCircle size={12} />}
                                        >
                                            Used
                                        </Badge>
                                    </Tooltip>
                                )}
                                {row.isUnused && (
                                    <Tooltip label='This address has not been used to receive or send KAS'>
                                        <Badge variant='outline' color='green'>
                                            Unused
                                        </Badge>
                                    </Tooltip>
                                )}
                                {row.addressType === 1 && (
                                    <Badge
                                        variant='outline'
                                        color='gray'
                                        leftSection={<IconArrowLeftRight size={12} />}
                                    >
                                        Change
                                    </Badge>
                                )}
                            </Group>
                        </Text>
                        <Group justify='space-between'>
                            <Group>
                                <Text fw={700}>Balance:</Text>
                                {row.loading ? <Loader size={20} /> : <Text>{row.balance}</Text>}
                            </Group>
                        </Group>
                    </Stack>
                </Table.Td>
            </Table.Tr>
        );
    });

    useEffect(() => {
        if (props.addresses?.length === 1) {
            props.setSelectedAddress(props.addresses[0]);
        }
    }, [props.addresses]);

    return (
        <>
            <Box
                className={props.selectedAddress ? styles.selectedAddress : null}
                onClick={() => {
                    if (props.selectedAddress) {
                        props.setActiveTab('overview');
                    }
                }}
                style={{
                    padding: 'var(--mantine-spacing-xs)',
                }}
            >
                <Group>
                    {props.selectedAddress ? (
                        <Stack className={styles.small} justify='space-between'>
                            <Text component='div' className={styles.address} w={width - 40}>
                                <Group wrap='nowrap'>
                                    <AddressText address={props.selectedAddress.address} />
                                    {props.selectedAddress.hasTransactions && (
                                        <Tooltip label='This address has been used to receive or send KAS'>
                                            <Badge
                                                variant='outline'
                                                color='orange'
                                                leftSection={<IconInfoCircle size={12} />}
                                            >
                                                Used
                                            </Badge>
                                        </Tooltip>
                                    )}
                                    {props.selectedAddress.isUnused && (
                                        <Tooltip label='This address has not been used to receive or send KAS'>
                                            <Badge variant='outline' color='green'>
                                                Unused
                                            </Badge>
                                        </Tooltip>
                                    )}
                                    {props.selectedAddress.addressType === 1 && (
                                        <Badge
                                            variant='outline'
                                            color='gray'
                                            leftSection={<IconArrowLeftRight size={12} />}
                                        >
                                            Change
                                        </Badge>
                                    )}
                                    <Badge
                                        ml={'1rem'}
                                        rightSection={
                                            props.addresses?.length > 1 ? (
                                                <Tooltip label='Clear Address'>
                                                    <UnstyledButton
                                                        style={{
                                                            height: '1rem',
                                                            width: '1rem',
                                                        }}
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            props.setSelectedAddress(null);
                                                            return false;
                                                        }}
                                                    >
                                                        <IconCircleX
                                                            style={{
                                                                height: '1rem',
                                                                width: '1rem',
                                                            }}
                                                        />
                                                    </UnstyledButton>
                                                </Tooltip>
                                            ) : null
                                        }
                                    >
                                        Selected
                                    </Badge>
                                </Group>
                            </Text>
                            <Group justify='space-between'>
                                <Group>
                                    <Text fw={700}>Balance:</Text>
                                    <Text>{props.selectedAddress.balance}</Text>
                                </Group>
                            </Group>
                        </Stack>
                    ) : props.addresses?.length > 1 ? (
                        <Text fs='italic'>Click a row to select an address</Text>
                    ) : null}
                </Group>
            </Box>

            {props.addresses?.length > 1 ? (
                <>
                    <Divider />

                    <ScrollArea.Autosize mah={600} mx='auto'>
                        <Table className={styles.addressTable}>
                            <Table.Tbody>{rows}</Table.Tbody>
                        </Table>
                    </ScrollArea.Autosize>
                </>
            ) : null}
        </>
    );
}
