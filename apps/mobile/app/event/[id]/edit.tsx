import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { deleteEvent, eventKeys, getEvent, updateEvent } from '@/api/events';
import { Button } from '@/components/button';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { EventForm } from '@/features/events/event-form';

export default function EditEventScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const event = useQuery({ queryKey: eventKeys.detail(id), queryFn: () => getEvent(id) });
	if (!event.data) {
		return (
			<Screen>
				<QueryStatus query={event} />
			</Screen>
		);
	}
	return (
		<Screen>
			<EventForm
				initial={event.data}
				submitLabel="Save"
				onSubmit={async (values) => {
					await updateEvent(id, values);
					router.back();
				}}
			/>
			<Button
				label="Invite people"
				variant="secondary"
				onPress={() => router.push({ pathname: '/event/[id]/invite', params: { id } })}
			/>
			<Button
				label="Delete event"
				icon="trash"
				variant="danger"
				onPress={async () => {
					await deleteEvent(id);
					router.dismissTo('/');
				}}
			/>
		</Screen>
	);
}
