import type { ReactNode } from "react";
import { formatDateTime } from "../shared/formatDateTime";
import { SYSTEM_TONES, getSystemKind } from "../shared/systemKind";
import { Chip, SystemBadge } from "../shared/ui";

import "./CharacterHeader.css";

interface Props {
  name: string;
  systemName: string;
  systemId?: string;
  schemaName: string;
  updatedAt: string;
  // В снимке номер уже показан в баннере, поэтому повтор в метаданных не нужен.
  version?: number;
  // VIEW показывает владельца вместо номера версии; EDIT-копия помечается отдельным чипом.
  ownerName?: string;
  isCopy?: boolean;
  // На мобильной странице версии дата остаётся под именем, как в MVersion.
  showDateOnMobile?: boolean;
  action?: ReactNode;
}

// Шапка страницы персонажа: метка системы, имя, чип системы и строка подписей.
export default function CharacterHeader({
  name,
  systemName,
  systemId,
  schemaName,
  updatedAt,
  version,
  ownerName,
  isCopy = false,
  showDateOnMobile = false,
  action,
}: Props) {
  const systemKind = getSystemKind(undefined, systemId);

  return (
    <header
      className={`character-header${showDateOnMobile ? " character-header--with-mobile-date" : ""}`}
    >
      <SystemBadge
        name={systemName}
        system={systemKind}
        size="sheet"
        viewOnly={Boolean(ownerName)}
      />
      <div className="character-header__main">
        <div className="character-header__title">
          <h1 className="character-header__name">{name}</h1>
          <Chip tone={SYSTEM_TONES[systemKind]}>{systemName}</Chip>
          {isCopy && <Chip>копия</Chip>}
        </div>
        <p className="character-header__meta">
          <span>Лист: {schemaName}</span>
          <span className="character-header__date">
            Изменён{" "}
            <time dateTime={updatedAt}>{formatDateTime(updatedAt)}</time>
          </span>
          {ownerName ? (
            <span className="character-header__owner">
              Владелец: {ownerName}
            </span>
          ) : (
            version !== undefined && (
              <span className="character-header__version">
                Версия&nbsp;{version}
              </span>
            )
          )}
        </p>
      </div>
      {action && <div className="character-header__action">{action}</div>}
    </header>
  );
}
