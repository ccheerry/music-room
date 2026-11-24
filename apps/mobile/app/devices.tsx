import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { deviceKeys, getMyDevices } from '@/api/devices';
import { ListRow } from '@/components/list-row';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { ThemedText } from '@/components/themed-text';

export default function DevicesScreen() {
	const devices = useQuery({ queryKey: deviceKeys.mine, queryFn: getMyDevices });
	return (
		<Screen>
			<ThemedText themeColor="textSecondary">
				Choose which friends may control the music on each of your devices.
			</ThemedText>
			<QueryStatus
				query={devices}
				isEmpty={devices.data?.length === 0}
				emptyText="No devices yet"
			/>
			<Section grouped>
				{devices.data?.map((d) => (
					<ListRow
						key={d.id}
						icon="device"
						title={`${d.name}${d.current ? ' (this device)' : ''}`}
						subtitle={`${d.platform} · ${d.online ? 'online' : 'offline'} · ${d.grants.length} friend${d.grants.length === 1 ? '' : 's'} can control`}
						onPress={() =>
							router.push({ pathname: '/device/[id]', params: { id: d.id } })
						}
					/>
				))}
			</Section>
		</Screen>
	);
}
