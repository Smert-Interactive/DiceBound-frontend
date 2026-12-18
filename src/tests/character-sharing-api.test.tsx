import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { routes } from "../app/router";
import AuthProvider from "../auth/AuthProvider";
import type { CharacterShare } from "../sharing/sharingTypes";

const characterId = "44444444-4444-4444-8444-444444444444";
const characterPath = `/api/v1/characters/${characterId}`;
const sharesPath = `${characterPath}/shares`;
const email = "friend@example.com";
const date = "2026-10-30T10:00:00.000Z";
const share = {
  id: "55555555-5555-4555-8555-555555555555",
  character_id: characterId,
  user_id: "recipient",
  recipient_email: email,
  permission: "VIEW",
  history_visible: true,
  created_at: date,
} satisfies CharacterShare;

// В jsdom окно открывается атрибутом; запросы и маршруты остаются рабочими.
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    },
    close: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
});

// Подменяет ответы HTTP для страницы, сохраняя настоящий клиент и проверку прав в UI.
function renderCharacter({
  isOwner = true,
  canViewHistory = isOwner,
}: { isOwner?: boolean; canViewHistory?: boolean } = {}) {
  const summary = {
    id: characterId,
    name: "Arin",
    game_system_id: "system",
    game_system_name: "Test System",
    access: isOwner ? "OWNER" : "VIEW",
    owner_username: "owner",
    copy_source_owner_name: null,
    updated_at: date,
  };
  const getShares = vi.fn<() => Response>(() => Response.json([]));
  const postShare = vi.fn<() => Response>(() =>
    Response.json({ share, copy_character_id: null }, { status: 201 }),
  );
  const deleteShare = vi.fn<() => Response>(
    () => new Response(null, { status: 204 }),
  );
  const fetchApi = vi.fn(async (path: string, options: RequestInit) => {
    if (path === characterPath)
      return Response.json({
        ...summary,
        sheet_schema_id: "schema",
        created_at: date,
        current_version_number: 1,
        data: {},
        can_edit: isOwner,
        can_view_history: canViewHistory,
      });
    if (path === "/api/v1/characters")
      return Response.json({
        owned: isOwner ? [summary] : [],
        shared_view: isOwner ? [] : [summary],
      });
    if (path === "/api/v1/schemas/schema")
      return Response.json({ name: "Sheet", schema: { sections: [] } });
    if (path === sharesPath && options.method === "GET") return getShares();
    if (path === sharesPath && options.method === "POST") return postShare();
    if (path === `${sharesPath}/${share.id}` && options.method === "DELETE")
      return deleteShare();
    throw new Error(`Unexpected request: ${options.method} ${path}`);
  });
  vi.stubGlobal("fetch", fetchApi);

  const router = createMemoryRouter(routes, {
    initialEntries: [
      {
        pathname: `/characters/${characterId}`,
        state: isOwner ? null : { activeTab: "access" },
      },
    ],
  });
  render(
    <AuthProvider
      initialUser={{
        id: "signed-in-user",
        email: "signed-in@example.com",
        username: "signed-in",
        created_at: date,
        owned_characters_count: 0,
        shared_characters_count: 0,
      }}
    >
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  return {
    user: userEvent.setup(),
    fetchApi,
    getShares,
    postShare,
    deleteShare,
  };
}

test("opens sharing from the sheet, grants VIEW with history and revokes it after a retry", async () => {
  const { user, fetchApi, getShares, deleteShare } = renderCharacter();
  deleteShare.mockReturnValueOnce(
    Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
  );
  const shortcut = await screen.findByRole("button", { name: "Поделиться" });
  expect(getShares).not.toHaveBeenCalled();
  await user.click(shortcut);
  const dialog = within(
    screen.getByRole("dialog", { name: "Поделиться персонажем" }),
  );
  expect(screen.getByRole("tab", { name: "Доступ" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await user.type(dialog.getByRole("textbox"), email);
  await user.click(
    dialog.getByRole("checkbox", { name: "Показывать историю версий" }),
  );
  await user.click(dialog.getByRole("button", { name: "Выдать доступ VIEW" }));
  expect(fetchApi).toHaveBeenCalledWith(
    sharesPath,
    expect.objectContaining({
      method: "POST",
      credentials: "include",
      body: JSON.stringify({
        recipient_email: email,
        permission: "VIEW",
        history_visible: true,
      }),
    }),
  );
  const row = await screen.findByRole("row", { name: new RegExp(email, "u") });
  expect(within(row).getByText("Открыта")).toBeInTheDocument();
  await waitFor(() => expect(shortcut).toHaveFocus());

  await user.click(
    within(row).getByRole("button", { name: /Отозвать доступ/u }),
  );
  const revoke = within(
    screen.getByRole("dialog", { name: "Отозвать доступ VIEW?" }),
  );
  const confirm = revoke.getByRole("button", { name: "Отозвать доступ" });
  await user.click(confirm);
  expect(await revoke.findByRole("alert")).toHaveTextContent(
    "Попробуйте ещё раз",
  );
  expect(row).toBeInTheDocument();
  await user.click(confirm);
  await screen.findByText(`Доступ ${email} отозван`);
  expect(fetchApi).toHaveBeenCalledWith(
    `${sharesPath}/${share.id}`,
    expect.objectContaining({ method: "DELETE" }),
  );
  expect(row).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Выдать доступ" })).toHaveFocus(),
  );
});

test("retries loading shares and submits an EDIT copy without a history flag", async () => {
  const { user, fetchApi, getShares, postShare } = renderCharacter();
  getShares.mockReturnValueOnce(
    Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
  );
  postShare.mockReturnValueOnce(
    Response.json(
      {
        share: { ...share, permission: "EDIT", history_visible: null },
        copy_character_id: "copy",
      },
      { status: 201 },
    ),
  );
  await user.click(await screen.findByRole("tab", { name: "Доступ" }));
  await user.click(await screen.findByRole("button", { name: "Повторить" }));
  await screen.findByText("Персонажем пока ни с кем не поделились.");
  await user.click(screen.getByRole("button", { name: "Выдать доступ" }));
  await user.type(screen.getByRole("textbox"), email);
  await user.click(
    screen.getByRole("radio", { name: /Редактирование · EDIT/u }),
  );
  await user.click(
    screen.getByRole("button", { name: "Создать копию и выдать EDIT" }),
  );
  expect(fetchApi).toHaveBeenCalledWith(
    sharesPath,
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ recipient_email: email, permission: "EDIT" }),
    }),
  );
  const row = await screen.findByRole("row", { name: new RegExp(email, "u") });
  expect(row).toHaveTextContent("Копия передана окончательно");
  expect(within(row).queryByRole("button")).not.toBeInTheDocument();
});

test.each([false, true])(
  "shows a VIEW recipient only the tabs allowed by the server (history=%s)",
  async (canViewHistory) => {
    const { getShares } = renderCharacter({ isOwner: false, canViewHistory });
    await screen.findByRole("heading", { name: "Arin" });
    expect(screen.getByRole("tab", { name: "Лист" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(Boolean(screen.queryByRole("tab", { name: "История" }))).toBe(
      canViewHistory,
    );
    expect(
      screen.queryByRole("tab", { name: "Доступ" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Поделиться" }),
    ).not.toBeInTheDocument();
    expect(getShares).not.toHaveBeenCalled();
  },
);
