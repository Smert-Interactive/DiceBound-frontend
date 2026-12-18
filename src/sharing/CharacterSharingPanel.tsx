import { useCallback, useEffect, useRef, useState } from "react";
import {
  createCharacterShare,
  getCharacterShares,
  revokeCharacterShare,
} from "../api/characterShares";
import { ApiError } from "../api/client";
import { useApiQuery } from "../api/useApiQuery";
import { useAuth } from "../auth/authContext";
import CharacterAccess from "../components/CharacterAccess";
import RevokeAccessModal from "../components/RevokeAccessModal";
import ShareAddModal from "../components/ShareAddModal";
import {
  LoadingSkeleton,
  LoadErrorState,
  NotFoundOrForbidden,
} from "../shared/states";
import { Banner } from "../shared/ui";
import type { CreateShareRequest, ViewShare } from "./sharingTypes";

interface Props {
  characterId: string;
  characterName: string;
  systemName: string;
  addDialog: { open: boolean; session: number };
  onOpenAdd: () => void;
  onCloseAdd: () => void;
}

// Подключает вкладку владельца к API, сохраняя черновик листа при сбоях шеринга.
export default function CharacterSharingPanel({
  characterId,
  characterName,
  systemName,
  addDialog,
  onOpenAdd,
  onCloseAdd,
}: Props) {
  const { handleUnauthorized } = useAuth();
  const request = useCallback(
    (signal: AbortSignal) => getCharacterShares(characterId, signal),
    [characterId],
  );
  const query = useApiQuery(request, characterId);
  const [notice, setNotice] = useState("");
  const [revokeDialog, setRevokeDialog] = useState<{
    share: ViewShare;
    open: boolean;
    session: number;
  }>();
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const mutation = useRef<AbortController | null>(null);
  useEffect(() => () => mutation.current?.abort(), []);

  // Держит цель до конца анимации и сбрасывает ошибки при новом открытии.
  function openRevoke(share: ViewShare) {
    setRevokeDialog((previous) => ({
      share,
      open: true,
      session: (previous?.session ?? 0) + 1,
    }));
  }

  // Закрывает подтверждение, сохраняя данные строки на время анимации.
  function closeRevoke() {
    setRevokeDialog((previous) => previous && { ...previous, open: false });
  }

  // Обновляет вкладку только по успешному ответу; ошибки операции остаются в её окне.
  async function mutate<T>(
    send: (signal: AbortSignal) => Promise<T>,
    onSuccess: (result: T) => void,
  ) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    try {
      const result = await send(controller.signal);
      if (!controller.signal.aborted) onSuccess(result);
    } catch (error) {
      if (!controller.signal.aborted && !handleUnauthorized(error)) throw error;
    } finally {
      mutation.current = null;
    }
  }

  // Добавляет запись из ответа; если список ещё не загрузился, перечитывает его с сервера.
  function submitShare(body: CreateShareRequest) {
    return mutate(
      (signal) => createCharacterShare(characterId, body, signal),
      ({ share }) => {
        if (query.data) {
          query.update((shares) => [...shares, share]);
        } else {
          query.retry();
        }
        setNotice(
          share.permission === "VIEW"
            ? `Доступ VIEW выдан ${share.recipient_email}`
            : `Копия передана ${share.recipient_email}`,
        );
        onCloseAdd();
      },
    );
  }

  // После отзыва удаляет только подтверждённую сервером VIEW-выдачу.
  function confirmRevoke(share: ViewShare) {
    return mutate(
      (signal) => revokeCharacterShare(characterId, share.id, signal),
      () => {
        query.update((shares) => shares.filter((item) => item.id !== share.id));
        setNotice(`Доступ ${share.recipient_email} отозван`);
        closeRevoke();
      },
    );
  }

  return (
    <>
      {notice && (
        <Banner
          variant="success"
          notification
          className="character-page__sharing-notice"
          title={notice}
          onClose={() => setNotice("")}
        />
      )}
      {query.loading && (
        <LoadingSkeleton variant="list" label="Список доступов загружается" />
      )}
      {query.error &&
        (query.error instanceof ApiError &&
        [403, 404].includes(query.error.status) ? (
          <NotFoundOrForbidden />
        ) : (
          <LoadErrorState onRetry={query.retry} />
        ))}
      {query.data && (
        <CharacterAccess
          shares={query.data}
          addButtonRef={addButtonRef}
          onAdd={onOpenAdd}
          onRevoke={openRevoke}
        />
      )}
      {addDialog.session > 0 && (
        <ShareAddModal
          key={`add:${addDialog.session}`}
          open={addDialog.open}
          characterName={characterName}
          systemName={systemName}
          shares={query.data}
          onCancel={onCloseAdd}
          onSubmit={submitShare}
        />
      )}
      {revokeDialog && (
        <RevokeAccessModal
          key={`revoke:${revokeDialog.session}`}
          open={revokeDialog.open}
          characterName={characterName}
          recipientEmail={revokeDialog.share.recipient_email}
          onCancel={closeRevoke}
          onConfirm={() => confirmRevoke(revokeDialog.share)}
          fallbackFocusRef={addButtonRef}
        />
      )}
    </>
  );
}
