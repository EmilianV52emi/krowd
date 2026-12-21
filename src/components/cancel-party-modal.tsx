import { useState } from 'react';

import { ConfirmSheet } from '@/components/sheet';
import { TextField } from '@/components/ui';
import { useCancelEvent, useDeleteEvent } from '@/features/events';
import { useInFlight } from '@/hooks/use-in-flight';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n';

type Props = { eventId: string; visible: boolean; onClose: () => void; onCanceled: () => void };

/** "Cancel party?" with an optional reason; guests are notified. */
export function CancelPartyModal({ eventId, visible, onClose, onCanceled }: Props) {
  const t = useT();
  const cancel = useCancelEvent(eventId);
  const once = useInFlight();
  const [reason, setReason] = useState('');

  const close = () => {
    cancel.reset();
    onClose();
  };

  return (
    <ConfirmSheet
      visible={visible}
      onClose={close}
      title={t('cancel.title')}
      body={t('cancel.body')}
      cancelLabel={t('cancel.keep')}
      confirmLabel={t('cancel.confirm')}
      busy={cancel.isPending}
      error={cancel.error ? errorMessage(cancel.error) : null}
      onConfirm={() => once('cancel', (done) => cancel.mutate(reason, { onSuccess: onCanceled, onSettled: done }))}>
      <TextField
        label={t('cancel.reasonLabel')}
        placeholder={t('cancel.reasonPlaceholder')}
        value={reason}
        onChangeText={setReason}
        maxLength={300}
        multiline
        editable={!cancel.isPending}
      />
    </ConfirmSheet>
  );
}

/** Host only, on a cancelled party: delete it for good. Guests keep the cancellation notice. */
export function DeletePartySheet({ eventId, visible, onClose, onDeleted }: { eventId: string; visible: boolean; onClose: () => void; onDeleted: () => void }) {
  const t = useT();
  const del = useDeleteEvent();
  const once = useInFlight();
  const close = () => {
    del.reset();
    onClose();
  };
  return (
    <ConfirmSheet
      visible={visible}
      onClose={close}
      title={t('delete.title')}
      body={t('delete.body')}
      cancelLabel={t('delete.keep')}
      confirmLabel={t('delete.confirm')}
      busy={del.isPending}
      error={del.error ? errorMessage(del.error) : null}
      onConfirm={() => once('delete', (done) => del.mutate(eventId, { onSuccess: onDeleted, onSettled: done }))}
    />
  );
}
