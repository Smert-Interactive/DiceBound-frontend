import type {
  CharacterShare,
  CreateShareRequest,
  ShareResult,
} from "../sharing/sharingTypes";
import { apiRequest } from "./client";

// Собирает адрес выдач конкретного персонажа для чтения и изменений.
function sharesPath(characterId: string) {
  return `/characters/${encodeURIComponent(characterId)}/shares`;
}

// Загружает выданные доступы и завершённые EDIT-передачи владельца.
export function getCharacterShares(characterId: string, signal?: AbortSignal) {
  return apiRequest<CharacterShare[]>(sharesPath(characterId), { signal });
}

// Выдаёт VIEW к оригиналу или поручает серверу создать независимую EDIT-копию.
export function createCharacterShare(
  characterId: string,
  body: CreateShareRequest,
  signal?: AbortSignal,
) {
  return apiRequest<ShareResult>(sharesPath(characterId), {
    method: "POST",
    body,
    signal,
  });
}

// Отзывает VIEW по идентификатору выдачи; сервер возвращает 204 без тела.
export function revokeCharacterShare(
  characterId: string,
  shareId: string,
  signal?: AbortSignal,
) {
  return apiRequest<void>(
    `${sharesPath(characterId)}/${encodeURIComponent(shareId)}`,
    {
      method: "DELETE",
      signal,
    },
  );
}
